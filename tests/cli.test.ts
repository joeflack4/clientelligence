import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, WRITE_TOKEN } from './helpers';

const run = promisify(execFile);
let server: Server;
let url: string;
const dir = mkdtempSync(path.join(tmpdir(), 'ci-cli-'));

beforeAll(async () => {
  const { app } = await setup();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

const ci = async (...args: string[]) =>
  (await run(process.execPath, ['bin/ci.mjs', ...args], { env: { ...process.env, HOME: dir, CI_URL: url, CI_TOKEN: WRITE_TOKEN } })).stdout;

describe('cli', () => {
  it('reads, ingests and adds with evidence', async () => {
    expect(await ci('clients')).toContain('demo-bakery');
    expect(await ci('overview', 'demo-bakery')).toContain('## Top problems');
    const file = path.join(dir, 'note.md');
    writeFileSync(file, 'Orders pile up on Friday.\n');
    const added = JSON.parse(await ci('add-source', 'demo-bakery', '--kind', 'note', '--title', 'Friday', '--file', file, '--json'));
    expect(added.source).toMatchObject({ has_blob: false, mime: 'text/markdown' });
    const binary = path.join(dir, 'x.pdf');
    writeFileSync(binary, Buffer.from([37, 80, 68, 70, 0, 1]));
    const pdf = JSON.parse(await ci('add-source', 'demo-bakery', '--kind', 'document', '--title', 'PDF', '--file', binary, '--json'));
    expect(pdf.source).toMatchObject({ has_blob: true, mime: 'application/pdf', size: 6 });
    const item = JSON.parse(await ci('add-item', 'demo-bakery', '--type', 'fact', '--title', 'Fridays are busy',
      '--evidence', `${added.source.id}:"Orders pile up: Friday"`, '--json'));
    expect(item.links_out[0]).toMatchObject({ rel: 'evidence', quote: '"Orders pile up: Friday"' });
    expect(await ci('item', item.id)).toContain('Fridays are busy');
    expect(await ci('source', added.source.id, '--raw')).toBe('Orders pile up on Friday.\n');
    expect(await ci('tasks', '--assignee', 'demo-agent')).toContain('demo-bakery');
    expect(await ci('search', 'demo-bakery', 'Friday', 'orders')).toContain(added.source.id);
  });

  it('fails without printing the token, and will not send it over plain http', async () => {
    const bad = await ci('item', 'nope').catch((e) => e);
    expect(bad.stderr).toContain('404');
    expect(bad.stderr + bad.stdout).not.toContain(WRITE_TOKEN);
    const plain = await run(process.execPath, ['bin/ci.mjs', 'clients'], {
      env: { ...process.env, HOME: dir, CI_URL: 'http://example.com', CI_TOKEN: WRITE_TOKEN },
    }).catch((e) => e);
    expect(plain.stderr).toContain('https');
  });
});
