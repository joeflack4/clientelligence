import type { Request, RequestHandler } from 'express';
import type { Config } from '../config';
import type { Db } from '../db';
import { forbidden, unauthorized } from '../http/errors';
import { sha256, validSession } from './sessions';

export interface Auth {
  /** Recorded on every write: the admin username or the token's name. */
  actor: string;
  kind: 'admin' | 'token';
  canWrite: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      who?: Auth;
    }
  }
}

export function bearer(req: Request): string | null {
  return /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(req.headers.authorization ?? '')?.[1] ?? null;
}

async function fromToken(db: Db, config: Config, token: string): Promise<Auth | null> {
  const hash = sha256(token);
  const [row] = await db.query<{ name: string; scopes: string[]; revoked_at: Date | null }>(
    'SELECT name, scopes, revoked_at FROM api_tokens WHERE token_hash = $1',
    [hash],
  );
  if (row) {
    // A revoked row also shuts out the same hash given in the deploy config.
    if (row.revoked_at) return null;
    await db.query(
      `UPDATE api_tokens SET last_used_at = now() WHERE token_hash = $1
       AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`,
      [hash],
    );
    return { actor: row.name, kind: 'token', canWrite: row.scopes.includes('write') };
  }
  const name = config.bootstrapTokens.get(hash);
  return name ? { actor: name, kind: 'token', canWrite: true } : null;
}

/**
 * Sets req.who, or answers 401. A request with a bearer token is judged by the token alone.
 * With `tokenOnly`, cookies are not looked at (the MCP endpoint).
 */
export function authenticate(db: Db, config: Config, { tokenOnly = false } = {}): RequestHandler {
  return async (req, _res, next) => {
    if (req.who) return next();
    const token = bearer(req);
    let auth: Auth | null = null;
    if (token) auth = await fromToken(db, config, token);
    else if (!tokenOnly && (await validSession(db, config, req))) {
      auth = { actor: config.adminUsername, kind: 'admin', canWrite: true };
    }
    if (!auth) throw unauthorized();
    req.who = auth;
    next();
  };
}

export const requireWrite: RequestHandler = (req, _res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.who?.canWrite) throw forbidden('This token can only read.');
  next();
};
