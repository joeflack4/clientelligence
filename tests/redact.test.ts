import { describe, expect, it } from 'vitest';
import { redact, redactValue } from '../server/ingest/redact';

// Fake secrets are put together here, so that secret scanners do not flag this file.
const fake = {
  openai: 'sk-' + 'proj-Ab12Cd34Ef56Gh78Ij90Kl12',
  github: 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8',
  aws: 'AKIA' + 'ABCDEFGHIJKLMNOP',
  jwt: ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NSJ9', 'dBjftJeZ4CVPmB92K27uhbUJU1p1r'].join('.'),
  hex: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b',
  card: '4111 1111 1111 1111',
};
const gone = (input: string, secret: string, kind: string) => {
  const { text, count } = redact(input);
  expect(text, input).not.toContain(secret);
  expect(text, input).toContain(`[REDACTED:${kind}]`);
  expect(count).toBeGreaterThan(0);
};
const kept = (input: string) => expect(redact(input)).toEqual({ text: input, count: 0 });

describe('redact', () => {
  it('masks passwords after a label', () => {
    for (const input of [
      'Password: Hunter2!x', 'password=Hunter2!x', 'PWD : Hunter2!x', '**Password:** Hunter2!x', '"password": "Hunter2!x"',
      'DB_PASSWORD=Hunter2!x', 'Passcode: Hunter2!x', 'Password:\nHunter2!x\n', 'the password is Hunter2!x.', 'pw: Hunter2!x',
    ]) gone(input, 'Hunter2!x', 'password');
    gone('PIN: 4821', '4821', 'password');
    expect(redact('Username: rosa\nPassword: abc123\nDone').text).toBe('Username: rosa\nPassword: [REDACTED:password]\nDone');
    gone('postgres://admin:s3cretpw@db.example.com/x', 's3cretpw', 'password');
  });

  it('masks card numbers that pass the Luhn check', () => {
    for (const card of [fake.card, '4111-1111-1111-1111', '4111111111111111', '378282246310005', '5555 5555 5555 4444', '6011 1111 1111 1117', '4222222222222']) {
      gone(`Paid with ${card} yesterday`, card, 'card');
    }
    gone(`Order 2024 ${fake.card} 12 units`, fake.card, 'card');
  });

  it('masks the expiry and code next to a card', () => {
    const a = redact(`Card ${fake.card}\nExpiry: 12/27\nCVV: 123`);
    expect(a.text).toBe('Card [REDACTED:card]\nExpiry: [REDACTED:expiry]\nCVV: [REDACTED:cvv]');
    expect(a.count).toBe(3);
    expect(redact(`${fake.card} 09/28 4321`).text).toBe('[REDACTED:card] [REDACTED:expiry] [REDACTED:cvv]');
    expect(redact(`${fake.card}, exp 9/2028`).text).toBe('[REDACTED:card], exp [REDACTED:expiry]');
    gone('CVC 999', '999', 'cvv');
  });

  it('masks keys and tokens', () => {
    gone(`key is ${fake.openai}.`, fake.openai, 'api_key');
    gone(fake.github, fake.github, 'api_key');
    gone(`aws ${fake.aws}`, fake.aws, 'api_key');
    gone(`session ${fake.jwt}`, fake.jwt, 'token');
    gone(`Authorization: Bearer abc123def456ghi789jkl`, 'abc123def456ghi789jkl', 'token');
    for (const input of [`token: ${fake.hex}`, `API_KEY="${fake.hex}"`, `client secret = ${fake.hex}`, `?access_token=${fake.hex}`]) {
      gone(input, fake.hex, 'secret');
    }
    const pem = '-----BEGIN RSA PRIVATE ' + 'KEY-----\nMIIabc\n-----END RSA PRIVATE ' + 'KEY-----';
    gone(`here:\n${pem}\nbye`, 'MIIabc', 'private_key');
  });

  it('leaves ordinary text alone', () => {
    for (const input of [
      'Orders are due by 2 pm. Call 555-0100 or +1 (415) 555-0199.',
      'Invoice 1234567890123456 is overdue', '4111 1111 1111 1112', 'timestamp 1700000000000',
      'id 3f2504e0-4f89-11d3-9a0c-0305e82c3301', `commit ${fake.hex}`, 'The contract expires 12/27.',
      'Reset your password from the settings page.', 'The password is sent separately.', 'token: see the other email',
      'The key: understanding-the-customer-journey-better', 'https://example.com/a/very/long/path?page=2',
      'qty 12, 40, 6, 24, 1000, 2000, 3000, 4000', 'the task-ordering-system-for-everyone works',
    ]) kept(input);
  });

  it('does not count what is already masked, and runs quickly on large input', () => {
    const once = redact(`Password: abc123 card ${fake.card}`).text;
    expect(redact(once)).toEqual({ text: once, count: 0 });
    const large = 'a-'.repeat(100_000) + '1 '.repeat(100_000) + '-----BEGIN PRIVATE KEY-----'.repeat(200) + 'x'.repeat(200_000);
    const started = Date.now();
    redact(large);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('walks JSON values', () => {
    const tally = { count: 0 };
    expect(redactValue({ headers: ['Password: abc123'], api_key: 'x1', n: 4, ok: true, none: null }, tally))
      .toEqual({ headers: ['Password: [REDACTED:password]'], api_key: '[REDACTED:secret]', n: 4, ok: true, none: null });
    expect(tally.count).toBe(2);
  });
});
