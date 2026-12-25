// Masks secrets before anything is stored. It errs towards masking; it cannot read inside binary files.
// Every pattern has bounded repeats, so that large inputs stay quick.

export interface Redacted { text: string; count: number }

const mark = (kind: string) => `[REDACTED:${kind}]`;
const isMarked = (value: string) => value.includes('[REDACTED:');

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

// Card networks start with 2 to 6, which also keeps timestamps and phone numbers out.
const isCard = (d: string) => d.length >= 13 && d.length <= 19 && /^[2-6]/.test(d) && !/^(\d)\1+$/.test(d) && luhn(d);

/** Looks in one run of digits and separators for groups that make a card number. */
function maskCards(run: string, hit: () => void): string {
  const parts = run.split(/((?: ?- ?)|[ \u00a0])/); // digits, separator, digits, ...
  let out = '';
  for (let i = 0; i < parts.length; i += 2) {
    let end = -1;
    let digits = '';
    for (let j = i; j < parts.length; j += 2) {
      const group = parts[j]!;
      // Written in groups, a card has at least three digits in each.
      if (j > i && (group.length < 3 || parts[i]!.length < 3)) break;
      digits += group;
      if (digits.length > 19) break;
      if (isCard(digits)) end = j;
    }
    if (end >= 0) {
      hit();
      out += mark('card');
      i = end;
    } else out += parts[i];
    out += parts[i + 1] ?? '';
  }
  return out;
}

export function redact(input: string): Redacted {
  let count = 0;
  let text = input;
  /** Replaces the last capture group of each match (the secret), keeping the label before it. */
  const mask = (pattern: RegExp, kind: string, when: (secret: string) => boolean = () => true) => {
    text = text.replace(pattern, (match: string, ...args: unknown[]) => {
      const groups = args.slice(0, args.findIndex((a) => typeof a === 'number')) as (string | undefined)[];
      const secret = groups.length ? groups[groups.length - 1] : match;
      if (!secret || isMarked(secret) || !when(secret)) return match;
      count++;
      return match.slice(0, match.length - secret.length) + mark(kind);
    });
  };

  mask(/-----BEGIN [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----[\s\S]{0,20000}?-----END [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----/g, 'private_key');
  // The password inside a connection address.
  text = text.replace(/\b([a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@"']{0,100}:)([^\s/@"']{1,200})(?=@)/gi, (match, before: string, secret: string) => {
    if (isMarked(secret)) return match;
    count++;
    return before + mark('password');
  });

  // Keys that are recognisable on their own.
  mask(/(?<![A-Za-z0-9])(?:sk|rk|pk)-[A-Za-z0-9_-]{16,400}/g, 'api_key', (s) => /\d/.test(s) || s.length >= 32);
  mask(/(?<![A-Za-z0-9])(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,400}/g, 'api_key');
  mask(/(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{20,400}|github_pat_[A-Za-z0-9_]{20,400}|glpat-[A-Za-z0-9_-]{20,100}|xox[abeoprs]-[A-Za-z0-9-]{10,400}|AIza[A-Za-z0-9_-]{30,60}|hf_[A-Za-z0-9]{30,100}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|ci_[A-Za-z0-9_-]{40,60})/g, 'api_key');
  mask(/(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,2000}\.eyJ[A-Za-z0-9_-]{4,4000}\.[A-Za-z0-9_-]{8,2000}/g, 'token');
  mask(/\bBearer[ \t]{1,5}([A-Za-z0-9._~+/=-]{16,2000})/gi, 'token', (s) => /[0-9+/=_]/.test(s) || s.length >= 32);

  // "something_token = <long hex or base64>". A digit is required, so that prose stays.
  mask(
    /(?:token|secret|key|apikey)s?["'`]?(?:\*\*)?[ \t]{0,5}(?::|=|=>)(?:\*\*)?[ \t]{0,5}["'`]?([A-Za-z0-9+/_.=-]{20,2000})/gi,
    'secret',
    (s) => /\d/.test(s) && /[A-Za-z]/.test(s),
  );

  // "Password: x", "pwd=x", "\"password\": \"x\"", also with the value alone on the next line.
  const label = String.raw`(?<![A-Za-z])(?:password|passwd|passcode|pass ?phrase|pwd|pw|pin(?: ?code)?)`;
  const gap = String.raw`["'\u0060]?(?:\*\*)?[ \t]{0,5}(?::|=)(?:\*\*)?[ \t]{0,10}["'\u0060]?`;
  mask(new RegExp(`${label}${gap}([^\\s"'\\u0060]{1,200})`, 'gi'), 'password');
  mask(new RegExp(`${label}${gap}\\r?\\n[ \\t]{0,10}([^\\s:]{4,200})(?=[ \\t]*(?:\\r?\\n|$))`, 'gi'), 'password');
  // "the password is Xy7!", only when the word looks like a password.
  mask(/(?<![A-Za-z])(?:password|passcode)[ \t]{1,5}is[ \t]{1,5}["'`]?([^\s"'`]{4,200})/gi, 'password', (s) =>
    /[0-9!@#$%^&*]/.test(s.replace(/[.,;!?]+$/, '')));

  text = text.replace(/(?<![A-Za-z0-9_.-])\d+(?:(?: ?- ?|[ \u00a0])\d+)*(?![A-Za-z0-9_])/g, (run) =>
    run.length < 13 ? run : maskCards(run, () => count++));

  mask(/(?<![A-Za-z])(?:cvv2?|cvc2?|csc|cid|security code)["']?[ \t]{0,5}(?:is|:|=|#)?[ \t]{0,5}["']?(\d{3,4})(?!\d)/gi, 'cvv');

  if (text.includes(mark('card'))) {
    // Expiry dates and short codes, only close to a card number.
    text = text.replace(/\[REDACTED:card\][\s\S]{0,160}/g, (near) => {
      const before = count;
      let out = near.replace(
        /((?<![A-Za-z])(?:exp(?:iry|ires|iration)?\.?(?: date)?|valid (?:thru|through|until))[ \t]{0,5}[:=]?[ \t]{0,5})(\d{1,2}[ \t]?[/-][ \t]?\d{2,4})/gi,
        (_m, l: string) => (count++, l + mark('expiry')),
      );
      // Written straight after the number: "4111... 12/27 123".
      out = out.replace(
        /^(\[REDACTED:card\][ \t,;|]{1,5})((?:0?[1-9]|1[0-2])\/(?:\d{4}|\d{2}))(?![\d/])(?:([ \t,;|]{1,5})(\d{3,4})(?![\d/]))?/,
        (_m, card: string, _exp, sep?: string, cvv?: string) => {
          count += cvv ? 2 : 1;
          return card + mark('expiry') + (cvv ? sep + mark('cvv') : '');
        },
      );
      return count === before ? near : out;
    });
  }

  return { text, count };
}

const SECRET_KEY = /(password|passwd|passcode|pwd|secret|token|api[_-]?key|cvv|cvc)$/i;

/** Redacts every string inside a JSON value, and whole values filed under a secret-sounding key. */
export function redactValue<T>(value: T, tally: { count: number }, key = ''): T {
  if (typeof value === 'string') {
    if (SECRET_KEY.test(key) && value && !isMarked(value)) {
      tally.count++;
      return mark('secret') as T;
    }
    const result = redact(value);
    tally.count += result.count;
    return result.text as T;
  }
  if (Array.isArray(value)) return value.map((v) => redactValue(v, tally, key)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactValue(v, tally, k)])) as T;
  }
  return value;
}
