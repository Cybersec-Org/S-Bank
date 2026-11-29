import { parsePaymentLink } from './payment-link';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const HOSTS = ['pay.s-bank.example'];

describe('payment links and QR codes (TL-25)', () => {
  it.each([
    [`sbank://pay/${ID}`],
    [`SBANK://pay/${ID}/`],
    [`https://pay.s-bank.example/pay/${ID}`],
    [`https://PAY.S-BANK.EXAMPLE/pay/${ID}`],
    [ID],
    [`  ${ID.toUpperCase()}  `],
  ])('accepts %s and keeps only the id', (input) => {
    expect(parsePaymentLink(input, HOSTS)).toEqual({ kind: 'payment', requestId: ID });
  });

  it.each([
    `sbank://pay/${ID}?amount=1&iban=PL61109010140000071219812874`,
    `sbank://pay/${ID}#recipient=attacker`,
    `https://pay.s-bank.example/pay/${ID}?amount=999999`,
  ])('ignores everything but the id in %s', (input) => {
    expect(parsePaymentLink(input, HOSTS)).toEqual({ kind: 'payment', requestId: ID });
  });

  it.each([
    ['another host', `https://evil.example/pay/${ID}`],
    ['a look-alike host', `https://pay.s-bank.example.evil.example/pay/${ID}`],
    ['a user part before the host', `https://pay.s-bank.example@evil.example/pay/${ID}`],
    ['a port', `https://pay.s-bank.example:8443/pay/${ID}`],
    ['plain http', `http://pay.s-bank.example/pay/${ID}`],
    ['path traversal', 'sbank://pay/../admin'],
    ['an extra segment', `sbank://pay/${ID}/approve`],
    ['an encoded traversal', 'sbank://pay/%2e%2e%2fadmin'],
    ['another route', `sbank://admin/${ID}`],
    ['javascript', 'javascript:alert(document.cookie)'],
    ['a data URL', 'data:text/html,<script>alert(1)</script>'],
    ['not a UUID', 'sbank://pay/12345'],
    ['a payment request in the query', 'pay?amount=100&to=PL42'],
    ['empty input', '   '],
    ['an oversized input', `sbank://pay/${ID}?${'a'.repeat(3000)}`],
  ])('rejects %s', (_case, input) => {
    expect(parsePaymentLink(input, HOSTS)).toEqual({ kind: 'rejected' });
  });

  it('rejects https links when no app link domain is configured', () => {
    expect(parsePaymentLink(`https://pay.s-bank.example/pay/${ID}`, [])).toEqual({
      kind: 'rejected',
    });
  });
});
