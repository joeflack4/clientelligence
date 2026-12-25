export interface Config {
  production: boolean;
  /** Origin of the web app. Cookie-authenticated changes from any other origin are refused. */
  appUrl: string | null;
  adminUsername: string;
  adminPasswordHash: string | null;
  /** sha256 hex of a token, to its name. Accepted as write tokens without a database row. */
  bootstrapTokens: ReadonlyMap<string, string>;
  /** scrypt cost (N) for new password hashes. */
  scryptCost: number;
  loginLimits: { perAddress: number; perLogin: number; windowMs: number };
}

/** `{"name":"sha256hex"}`. A bad entry is left out with a warning; values are never logged. */
export function parseTokenHashes(json: string | undefined): Map<string, string> {
  const tokens = new Map<string, string>();
  if (!json?.trim()) return tokens;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    console.warn('BOOTSTRAP_TOKEN_HASHES is not valid JSON: ignored.');
    return tokens;
  }
  for (const [name, hash] of Object.entries(parsed && typeof parsed === 'object' ? parsed : {})) {
    if (typeof hash === 'string' && /^[0-9a-f]{64}$/i.test(hash)) tokens.set(hash.toLowerCase(), name);
    else console.warn(`BOOTSTRAP_TOKEN_HASHES: "${name}" is not a sha256 hex string: ignored.`);
  }
  return tokens;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  return {
    // K_SERVICE is set by Cloud Run, so a deploy without NODE_ENV still gets Secure cookies.
    production: env.NODE_ENV === 'production' || Boolean(env.K_SERVICE),
    appUrl: env.APP_URL ? new URL(env.APP_URL).origin : null,
    adminUsername: env.ADMIN_USERNAME || 'joe',
    adminPasswordHash: env.ADMIN_PASSWORD_HASH || null,
    bootstrapTokens: parseTokenHashes(env.BOOTSTRAP_TOKEN_HASHES),
    scryptCost: 2 ** 15,
    loginLimits: { perAddress: 30, perLogin: 8, windowMs: 15 * 60_000 },
    ...overrides,
  };
}
