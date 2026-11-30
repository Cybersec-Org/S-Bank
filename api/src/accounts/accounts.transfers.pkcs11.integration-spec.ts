import { createVerify, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountsService } from './accounts.service.js';
import { CaslAbilityFactory } from '../auth/casl-ability.factory.js';
import { SignatureService, type TransferConfirmationPayload } from '../auth/signature.service.js';
import { Role, type AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

/**
 * Transfer confirmations signed through a real PKCS#11 session (SoftHSM2) and a real PostgreSQL database
 * (B-28, FR-11). Runs inside the API container, where SoftHSM2 and the native binding exist:
 *
 *   docker compose --env-file .env exec api sh -c \
 *     'DATABASE_URL="${DATABASE_URL%/*}/sbank_test" pnpm exec jest --config jest.integration.config.cjs \
 *        --runInBand src/accounts/accounts.transfers.pkcs11.integration-spec.ts'
 *
 * Skipped when PKCS11_MODULE_PATH is not set (a host without SoftHSM).
 */

const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl || new URL(databaseUrl).pathname !== '/sbank_test') {
  throw new Error('Integration tests require DATABASE_URL pointing to the sbank_test database.');
}

const describeWithHsm = process.env['PKCS11_MODULE_PATH'] ? describe : describe.skip;

describeWithHsm(
  'Transfer confirmation signed through a PKCS#11 session (SoftHSM2 + PostgreSQL)',
  () => {
    const prisma = new PrismaService();
    const signatureService = new SignatureService();
    const accountsService = new AccountsService(prisma, new CaslAbilityFactory(), signatureService);

    const customerIds: string[] = [];
    const accountIds: string[] = [];

    beforeAll(async () => {
      await prisma.$connect();
      await signatureService.onModuleInit();
    });

    afterAll(async () => {
      const transfers = await prisma.transaction.findMany({
        where: { senderAccountId: { in: accountIds } },
        select: { id: true },
      });
      await prisma.auditLog.deleteMany({
        where: { resourceId: { in: transfers.map((t) => t.id) } },
      });
      await prisma.transaction.deleteMany({
        where: {
          OR: [{ senderAccountId: { in: accountIds } }, { receiverAccountId: { in: accountIds } }],
        },
      });
      await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
      signatureService.onModuleDestroy();
      await prisma.$disconnect();
    });

    async function createFixture() {
      const suffix = randomUUID();
      const customer = await prisma.customer.create({
        data: {
          id: `it-hsm-${suffix}`,
          firstName: 'HSM',
          lastName: 'Test',
          email: `${suffix}@integration.sbank.local`,
          customerNumber: `IT-HSM-${suffix}`,
        },
      });
      customerIds.push(customer.id);

      const sender = await prisma.account.create({
        data: { ownerId: customer.id, iban: `PLIT-S-${suffix}`, balance: 500, dailyLimit: 10000 },
      });
      const receiver = await prisma.account.create({
        data: { ownerId: customer.id, iban: `PLIT-R-${suffix}`, balance: 0, dailyLimit: 10000 },
      });
      accountIds.push(sender.id, receiver.id);

      const draft = await prisma.transaction.create({
        data: {
          senderAccountId: sender.id,
          receiverAccountId: receiver.id,
          receiverIban: receiver.iban,
          receiverName: 'HSM Receiver',
          amount: 100,
          currency: 'PLN',
          title: 'PKCS#11 signing test',
          status: 'DRAFT',
        },
      });

      const user: AuthenticatedUser = {
        id: customer.id,
        role: Role.CLIENT,
        ipAddress: '127.0.0.1',
        acr: '1',
      };
      return { sender, receiver, draft, user };
    }

    /** Rebuilds the signed confirmation only from what is stored in the database. */
    async function storedConfirmation(transferId: string) {
      const stored = await prisma.transaction.findUniqueOrThrow({
        where: { id: transferId },
        include: { senderAccount: true },
      });
      const payload: TransferConfirmationPayload = {
        operationNumber: stored.operationNumber!,
        senderIban: stored.senderAccount.iban,
        receiverIban: stored.receiverIban,
        amount: Number(stored.amount),
        currency: stored.currency,
        executedAt: stored.executedAt!.toISOString(),
      };
      return { stored, payload };
    }

    /** Independent check with plain Node.js crypto and the public key the API publishes. */
    function verifiesWithPublishedKey(payload: TransferConfirmationPayload, signature: string) {
      const verifier = createVerify('SHA256');
      verifier.update(
        JSON.stringify({
          operationNumber: payload.operationNumber,
          senderIban: payload.senderIban,
          receiverIban: payload.receiverIban,
          amount: payload.amount,
          currency: payload.currency,
          executedAt: payload.executedAt,
        }),
      );
      return verifier.verify(signatureService.getPublicKeyInfo().publicKeyPem, signature, 'base64');
    }

    it('signs the confirmation in the HSM and stores a signature that verifies with /public/keys', async () => {
      const { draft, user } = await createFixture();

      const result = await accountsService.confirmTransfer(draft.id, user);
      const { stored, payload } = await storedConfirmation(draft.id);

      expect(signatureService.getPublicKeyInfo().provider).toBe('SoftHSM2-PKCS11');
      expect(stored.status).toBe('COMPLETED');
      expect(stored.signature).toBe(result.signature);
      expect(result.confirmationPayload).toEqual(payload);
      expect(verifiesWithPublishedKey(payload, stored.signature!)).toBe(true);
      expect(signatureService.verifyTransferConfirmation(payload, stored.signature!)).toBe(true);
    });

    it('the stored signature does not match a changed confirmation', async () => {
      const { draft, user } = await createFixture();
      await accountsService.confirmTransfer(draft.id, user);
      const { stored, payload } = await storedConfirmation(draft.id);

      expect(verifiesWithPublishedKey({ ...payload, amount: 1000 }, stored.signature!)).toBe(false);
      expect(
        verifiesWithPublishedKey(
          { ...payload, receiverIban: 'PL00000000000000000000000000' },
          stored.signature!,
        ),
      ).toBe(false);
      expect(
        verifiesWithPublishedKey(
          { ...payload, executedAt: new Date(0).toISOString() },
          stored.signature!,
        ),
      ).toBe(false);
    });

    it('reopens a lost PKCS#11 session and still signs the transfer', async () => {
      // Simulate the token dropping every session (C_CloseAllSessions), e.g. after a token reset.
      const hsmKey = (signatureService as any).hsmKey;
      hsmKey.session.slot.closeAll();
      const reopensBefore = hsmKey.sessionReopens;

      const { draft, user } = await createFixture();
      await accountsService.confirmTransfer(draft.id, user);
      const { stored, payload } = await storedConfirmation(draft.id);

      expect(hsmKey.sessionReopens).toBe(reopensBefore + 1);
      expect(stored.status).toBe('COMPLETED');
      expect(verifiesWithPublishedKey(payload, stored.signature!)).toBe(true);
    });

    it('stores the signature together with the keyId of the HSM key published at /public/keys', async () => {
      const { draft, user } = await createFixture();
      const result = await accountsService.confirmTransfer(draft.id, user);
      const { stored } = await storedConfirmation(draft.id);

      expect(stored.signatureKeyId).toBe(signatureService.getPublicKeyInfo().keyId);
      expect(result.signatureKeyId).toBe(stored.signatureKeyId);
    });

    it('the owner downloads the confirmation later and it verifies as valid', async () => {
      const { draft, user } = await createFixture();
      const executed = await accountsService.confirmTransfer(draft.id, user);

      const confirmation = await accountsService.getTransferConfirmation(draft.id, user);

      expect(confirmation.confirmationPayload).toEqual(executed.confirmationPayload);
      expect(confirmation.signature).toBe(executed.signature);
      expect(confirmation.verification).toEqual({
        valid: true,
        checkedWithKeyId: signatureService.getPublicKeyInfo().keyId,
        reason: null,
      });
      expect(
        verifiesWithPublishedKey(confirmation.confirmationPayload, confirmation.signature),
      ).toBe(true);
    });

    it('detects a transfer changed directly in the database after signing and logs it', async () => {
      const { draft, user } = await createFixture();
      await accountsService.confirmTransfer(draft.id, user);

      // Attacker or faulty script with database access changes the executed transfer.
      await prisma.transaction.update({ where: { id: draft.id }, data: { amount: 9999 } });

      const confirmation = await accountsService.getTransferConfirmation(draft.id, user);
      expect(confirmation.confirmationPayload.amount).toBe(9999);
      expect(confirmation.verification).toMatchObject({
        valid: false,
        reason: 'SIGNATURE_MISMATCH',
      });

      const incident = await prisma.auditLog.findFirst({
        where: { resourceId: draft.id, action: 'CONFIRMATION_INTEGRITY_FAILURE' },
      });
      expect(incident).not.toBeNull();
    });

    it('another customer cannot download the confirmation (404, attempt logged)', async () => {
      const { draft, user } = await createFixture();
      await accountsService.confirmTransfer(draft.id, user);
      const other = await createFixture();

      await expect(
        accountsService.getTransferConfirmation(draft.id, other.user),
      ).rejects.toMatchObject({ status: 404, response: { code: 'TRANSFER_NOT_FOUND' } });
      const incident = await prisma.auditLog.findFirst({
        where: { resourceId: draft.id, action: 'BOLA_CONFIRMATION_READ_ATTEMPT' },
      });
      expect(incident?.userId).toBe(other.user.id);
    });

    it('does not execute the transfer when the HSM cannot sign (503, draft and balances unchanged)', async () => {
      const { sender, receiver, draft, user } = await createFixture();
      signatureService.onModuleDestroy(); // HSM session closed: signing is impossible

      try {
        await expect(accountsService.confirmTransfer(draft.id, user)).rejects.toMatchObject({
          status: 503,
          response: { code: 'SIGNING_UNAVAILABLE' },
        });

        const [storedDraft, storedSender, storedReceiver] = await Promise.all([
          prisma.transaction.findUniqueOrThrow({ where: { id: draft.id } }),
          prisma.account.findUniqueOrThrow({ where: { id: sender.id } }),
          prisma.account.findUniqueOrThrow({ where: { id: receiver.id } }),
        ]);
        expect(storedDraft.status).toBe('DRAFT');
        expect(storedDraft.signature).toBeNull();
        expect(storedDraft.operationNumber).toBeNull();
        expect(Number(storedSender.balance)).toBe(500);
        expect(Number(storedReceiver.balance)).toBe(0);
      } finally {
        await signatureService.onModuleInit();
      }

      // Once the HSM is back, the same draft can be confirmed.
      await accountsService.confirmTransfer(draft.id, user);
      const { stored, payload } = await storedConfirmation(draft.id);
      expect(stored.status).toBe('COMPLETED');
      expect(verifiesWithPublishedKey(payload, stored.signature!)).toBe(true);
    });
  },
);
