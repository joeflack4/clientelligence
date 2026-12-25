import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { agent, BOOT_TOKEN, READ_TOKEN, setup, signIn, visitor, type Method } from './helpers';

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});

const PUBLIC = ['get /robots.txt', 'get /api/health', 'post /api/auth/login', 'post /api/auth/logout'];
const ID = '00000000-0000-4000-8000-000000000000';

/** Every route the app declares, as "method /path". */
function routes(stack: any[] = (ctx.app as any).router.stack): string[] {
  return stack.flatMap((layer) => {
    if (layer.route) return Object.keys(layer.route.methods).map((m) => `${m} ${layer.route.path}`);
    return layer.handle?.stack ? routes(layer.handle.stack) : [];
  });
}
const fill = (path: string) => path.replace(':slug', 'demo-bakery').replace(':id', ID);
const parts = (route: string) => route.split(' ') as [Method, string];

describe('access', () => {
  it('requires auth on every route but the public ones', async () => {
    const all = routes();
    expect(all.length).toBeGreaterThan(25);
    expect(all).toEqual(expect.arrayContaining(['get /api/v1/clients', 'post /mcp', 'get /api/v1/sources/:id/raw']));
    for (const route of all.filter((r) => !PUBLIC.includes(r))) {
      const [method, path] = parts(route);
      const res = await visitor(ctx.app).send(method, fill(path), method === 'get' ? undefined : {});
      expect(res.status, route).toBe(401);
      const bad = await request(ctx.app)[method](fill(path)).set('Authorization', 'Bearer nope');
      expect(bad.status, `${route} with a bad token`).toBe(401);
    }
  });

  it('keeps unknown paths under /api/v1 and /mcp closed', async () => {
    expect((await request(ctx.app).get('/api/v1/nothing')).status).toBe(401);
    expect((await request(ctx.app).get('/API/V1/clients')).status).toBe(401);
    expect((await request(ctx.app).get('/mcp/anything')).status).toBe(401);
    expect((await agent(ctx.app).get('/api/v1/nothing')).status).toBe(404);
  });

  it('refuses every change from a read-only token', async () => {
    const reader = agent(ctx.app, READ_TOKEN);
    expect((await reader.get('/api/v1/clients')).status).toBe(200);
    const writes = routes().filter((r) => r.includes(' /api/v1/') && !r.startsWith('get '));
    expect(writes.length).toBeGreaterThan(8);
    for (const route of writes) {
      const [method, path] = parts(route);
      const res = await reader.send(method, fill(path), {});
      expect(res.status, route).toBe(403);
    }
  });

  it('accepts a bootstrap token and names its actor', async () => {
    const boot = agent(ctx.app, BOOT_TOKEN);
    expect((await boot.get('/api/auth/me')).body).toEqual({ user: 'boot-agent', kind: 'token' });
    const made = await boot.post('/api/v1/clients', { name: 'Boot Co' });
    expect(made.status).toBe(201);
    expect((await boot.get('/api/v1/events?client=boot-co')).body.events[0].actor).toBe('boot-agent');
  });

  it('shuts out a revoked token, even if it is also a bootstrap token', async () => {
    const own = await setup({ demo: false });
    await own.db.query(`UPDATE api_tokens SET revoked_at = now() WHERE name = 'writer-agent'`);
    expect((await agent(own.app).get('/api/v1/clients')).status).toBe(401);
  });

  it('signs in, sets a locked-down cookie, and signs out', async () => {
    for (const body of [{ username: 'joe', password: 'wrong' }, { username: 'eve', password: 'admin-test-password' }]) {
      const res = await visitor(ctx.app).post('/api/auth/login', body);
      expect([res.status, res.body]).toEqual([401, { error: 'Wrong username or password.' }]);
    }
    const res = await visitor(ctx.app).post('/api/auth/login', { username: 'joe', password: 'admin-test-password' });
    expect(res.headers['set-cookie']![0]).toMatch(/^ci_session=.+HttpOnly.*Secure.*SameSite=Lax/);
    const cookie = await signIn(ctx.app);
    const me = visitor(ctx.app, cookie);
    expect((await me.get('/api/auth/me')).body).toEqual({ user: 'joe', kind: 'admin' });
    expect((await me.get('/api/v1/clients')).status).toBe(200);
    expect((await me.post('/api/auth/logout')).status).toBe(204);
    expect((await me.get('/api/auth/me')).status).toBe(401);
  });

  it('refuses cookie changes from elsewhere, and cookies on /mcp', async () => {
    const cookie = await signIn(ctx.app);
    const evil = await visitor(ctx.app, cookie, 'https://evil.test').post('/api/v1/clients', { name: 'x' });
    expect(evil.status).toBe(403);
    expect((await visitor(ctx.app, cookie).post('/mcp')).status).toBe(401);
  });

  it('limits wrong passwords', async () => {
    const own = await setup({ demo: false, loginLimits: { perAddress: 100, perLogin: 2, windowMs: 60_000 } });
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await visitor(own.app).post('/api/auth/login', { username: 'joe', password: 'no' })).status);
    expect(statuses).toEqual([401, 401, 429, 429]);
  });

  it('sends security headers and no stack traces', async () => {
    const res = await request(ctx.app).get('/api/health');
    expect(res.body).toEqual({ ok: true, storage: 'memory' });
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
    const bad = await agent(ctx.app).get('/api/v1/clients').set('Content-Type', 'application/json');
    expect(bad.status).toBe(200);
    const broken = await request(ctx.app).post('/api/v1/clients').set('Authorization', 'Bearer test-write-token')
      .set('Content-Type', 'application/json').send('{oops');
    expect(broken.status).toBe(400);
    expect(typeof broken.body.error).toBe('string');
    expect(JSON.stringify(broken.body)).not.toContain('at ');
  });
});
