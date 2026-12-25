import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import type { Config } from '../config';
import type { Queryable } from '../db';

export const COOKIE = 'ci_session';
const TTL_MS = 12 * 60 * 60_000;

export const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

const cookieOptions = (config: Config): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: config.production,
  path: '/',
});

/** Ties a session to the name and password it was made with, so changing either ends it. */
const credential = (config: Config) => sha256(`${config.adminUsername}\n${config.adminPasswordHash ?? ''}`);

export async function startSession(q: Queryable, config: Config, res: Response): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await q.query('DELETE FROM sessions WHERE expires_at < now()');
  await q.query('INSERT INTO sessions (token_hash, credential, expires_at) VALUES ($1,$2,$3)', [
    sha256(token), credential(config), new Date(Date.now() + TTL_MS),
  ]);
  res.cookie(COOKIE, token, { ...cookieOptions(config), maxAge: TTL_MS });
}

export async function endSession(q: Queryable, config: Config, req: Request, res: Response): Promise<void> {
  const token = readCookie(req, COOKIE);
  res.clearCookie(COOKIE, cookieOptions(config));
  if (token) await q.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

export async function validSession(q: Queryable, config: Config, req: Request): Promise<boolean> {
  const token = readCookie(req, COOKIE);
  if (!token || !config.adminPasswordHash) return false;
  const rows = await q.query('SELECT 1 FROM sessions WHERE token_hash = $1 AND expires_at > now() AND credential = $2', [
    sha256(token), credential(config),
  ]);
  return rows.length > 0;
}
