import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { AccountsService } from './accounts.service.js';
import { CaslAbilityFactory } from '../auth/casl-ability.factory.js';
import { SignatureService, buildConfirmationPayload } from '../auth/signature.service.js';
import { Role, type AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

/**
 * GET /transfers/:id/confirmation: the signed confirmation rebuilt from the stored transfer and verified
 * again on read. Real SignatureService (software key outside the container) and real CASL rules.
 */
describe('AccountsService.getTransferConfirmation', () => {
  const owner: AuthenticatedUser = { id: 'customer-1', role: Role.CLIENT, ipAddress: '127.0.0.1' };
  const stranger: AuthenticatedUser = {
    id: 'customer-2',
    role: Role.CLIENT,
    ipAddress: '127.0.0.1',
  };
  const employee: AuthenticatedUser = {
    id: 'employee-1',
    role: Role.EMPLOYEE,
    ipAddress: '127.0.0.1',
  };

  let signatureService: SignatureService;
  let prisma: any;
  let service: AccountsService;
  let stored: any;

  beforeEach(async () => {
    delete process.env['PKCS11_MODULE_PATH'];
    signatureService = new SignatureService();
    await signatureService.onModuleInit();

    const executedAt = new Date('2026-11-29T12:00:00.123Z');
    const senderAccount = {
      id: 'acc-1',
      ownerId: owner.id,
      status: 'ACTIVE',
      iban: 'PL11102010260000140202736451',
    };
    const fields = {
      operationNumber: 'OP-1795725463000-1234',
      senderIban: senderAccount.iban,
      receiverIban: 'PL99102010260000140202736451',
      amount: 150.5,
      currency: 'PLN',
      executedAt,
    };
    // Signed at execution time exactly as confirmTransfer does it.
    const signed = signatureService.signTransferConfirmation(buildConfirmationPayload(fields));

    stored = {
      id: 'transfer-1',
      status: 'COMPLETED',
      senderAccountId: senderAccount.id,
      senderAccount,
      receiverIban: fields.receiverIban,
      amount: { toString: () => '150.50' }, // Prisma Decimal
      currency: 'PLN',
      operationNumber: fields.operationNumber,
      executedAt,
      signature: signed.signature,
      signatureKeyId: signed.keyId,
    };

    prisma = {
      transaction: { findUnique: jest.fn(async () => stored) },
      auditLog: { create: jest.fn(async () => ({})) },
    };
    service = new AccountsService(prisma, new CaslAbilityFactory(), signatureService);
  });

  it('returns the stored confirmation to its owner and verifies it as valid', async () => {
    const result = await service.getTransferConfirmation('transfer-1', owner);

    expect(result).toEqual({
      transferId: 'transfer-1',
      confirmationPayload: {
        operationNumber: 'OP-1795725463000-1234',
        senderIban: 'PL11102010260000140202736451',
        receiverIban: 'PL99102010260000140202736451',
        amount: 150.5,
        currency: 'PLN',
        executedAt: '2026-11-29T12:00:00.123Z',
      },
      signature: stored.signature,
      signatureKeyId: signatureService.currentKeyId(),
      algorithm: 'ECDSA-P256-SHA256',
      signatureEncoding: 'ASN.1 DER, base64',
      verification: {
        valid: true,
        checkedWithKeyId: signatureService.currentKeyId(),
        reason: null,
      },
    });
    // The confirmation also verifies independently through the public verification path.
    expect(
      signatureService.verifyTransferConfirmation(result.confirmationPayload, result.signature),
    ).toBe(true);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('reports SIGNATURE_MISMATCH and logs an incident when the stored row was changed after signing', async () => {
    stored.amount = { toString: () => '15050.00' }; // changed directly in the database

    const result = await service.getTransferConfirmation('transfer-1', owner);

    expect(result.verification).toEqual({
      valid: false,
      checkedWithKeyId: signatureService.currentKeyId(),
      reason: 'SIGNATURE_MISMATCH',
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'CONFIRMATION_INTEGRITY_FAILURE',
        resourceId: 'transfer-1',
      }),
    });
  });

  it('reports SIGNED_WITH_OTHER_KEY for a confirmation made with a key that is no longer published', async () => {
    stored.signatureKeyId = 'old-key-id';

    const result = await service.getTransferConfirmation('transfer-1', owner);

    expect(result.verification).toMatchObject({ valid: false, reason: 'SIGNED_WITH_OTHER_KEY' });
  });

  it('returns 404 to another customer and logs the attempt (BOLA)', async () => {
    await expect(service.getTransferConfirmation('transfer-1', stranger)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'BOLA_CONFIRMATION_READ_ATTEMPT',
        userId: 'customer-2',
      }),
    });
  });

  it('lets staff read it (read-only role) and logs the view', async () => {
    const result = await service.getTransferConfirmation('transfer-1', employee);

    expect(result.verification.valid).toBe(true);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'EMPLOYEE_CONFIRMATION_VIEW' }),
    });
  });

  it('returns the same 404 for an unknown transfer and for one that was not executed', async () => {
    prisma.transaction.findUnique.mockResolvedValueOnce(null);
    await expect(service.getTransferConfirmation('missing', owner)).rejects.toMatchObject({
      response: { code: 'TRANSFER_NOT_FOUND' },
    });

    stored = {
      ...stored,
      status: 'DRAFT',
      signature: null,
      operationNumber: null,
      executedAt: null,
    };
    await expect(service.getTransferConfirmation('transfer-1', owner)).rejects.toMatchObject({
      response: { code: 'TRANSFER_NOT_FOUND' },
    });
  });
});
