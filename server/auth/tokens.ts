import { randomBytes } from 'node:crypto';
import type { Queryable } from '../db';
import { sha256 } from './sessions';

export type Scope = 'read' | 'write';

export function newToken() {
  const token = `ci_${randomBytes(32).toString('base64url')}`;
  return { token, hash: sha256(token) };
}

export async function saveToken(q: Queryable, name: string, hash: string, scopes: Scope[]): Promise<void> {
  await q.query('INSERT INTO api_tokens (name, token_hash, scopes) VALUES ($1, $2, $3)', [name, hash, scopes]);
}
