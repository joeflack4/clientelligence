import request from 'supertest';
import { createApp } from '../server/app';
import { hashPassword } from '../server/auth/passwords';
import { sha256 } from '../server/auth/sessions';
import { saveToken } from '../server/auth/tokens';
import { loadConfig, type Config } from '../server/config';
import { createDb, type Db } from '../server/db';
import { migrate } from '../server/db/migrate';
import { seedDemo } from '../server/seed/demo';

export const ORIGIN = 'https://app.test';
export const ADMIN_PASSWORD = 'admin-test-password';
export const WRITE_TOKEN = 'test-write-token';
export const READ_TOKEN = 'test-read-token';
export const BOOT_TOKEN = 'test-bootstrap-token';
const COST = 2 ** 10;

export async function setup({ demo = true, ...overrides }: Partial<Config> & { demo?: boolean } = {}) {
  const db: Db = await createDb();
  await migrate(db, demo ? seedDemo : undefined);
  await saveToken(db, 'writer-agent', sha256(WRITE_TOKEN), ['read', 'write']);
  await saveToken(db, 'reader-agent', sha256(READ_TOKEN), ['read']);
  const config = loadConfig({}, {
    appUrl: ORIGIN,
    production: true,
    adminPasswordHash: await hashPassword(ADMIN_PASSWORD, COST),
    bootstrapTokens: new Map([[sha256(BOOT_TOKEN), 'boot-agent']]),
    scryptCost: COST,
    loginLimits: { perAddress: 1000, perLogin: 1000, windowMs: 60_000 },
    ...overrides,
  });
  return { db, config, app: createApp({ db, config }) };
}

export type App = Awaited<ReturnType<typeof setup>>['app'];
export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** An agent with a bearer token. */
export function agent(app: App, token = WRITE_TOKEN) {
  const send = (method: Method, url: string, body?: object) => {
    const req = request(app)[method](url).set('Authorization', `Bearer ${token}`);
    return body === undefined ? req : req.send(body);
  };
  return {
    send,
    get: (url: string) => send('get', url),
    post: (url: string, body: object) => send('post', url, body),
    patch: (url: string, body: object) => send('patch', url, body),
    delete: (url: string) => send('delete', url),
  };
}

/** A browser. Cookies are passed by hand: they are Secure, and tests use HTTP. */
export function visitor(app: App, cookie = '', origin = ORIGIN) {
  const send = (method: Method, url: string, body?: object) => {
    const req = request(app)[method](url).set('Origin', origin).set('Cookie', cookie);
    return body === undefined ? req : req.send(body);
  };
  return {
    send,
    get: (url: string) => send('get', url),
    post: (url: string, body: object = {}) => send('post', url, body),
  };
}

export async function signIn(app: App) {
  const res = await visitor(app).post('/api/auth/login', { username: 'joe', password: ADMIN_PASSWORD });
  if (res.status !== 200) throw new Error(`sign in failed: ${res.status}`);
  return String(res.headers['set-cookie']![0]).split(';')[0]!;
}
