import express, { Router, type Request } from 'express';
import { z } from 'zod';
import { authenticate, requireWrite } from '../auth/require';
import type { Config } from '../config';
import type { Db } from '../db';
import * as v from '../http/validate';
import { importInto } from '../store/bundle';
import * as clients from '../store/clients';
import { listEvents, type Ctx } from '../store/common';
import { exportClient, overview, search } from '../store/digest';
import * as items from '../store/items';
import { addLink, deleteLink } from '../store/links';
import { getRaw, getSource, ingest, listSources } from '../store/sources';

const optional = z.string().max(500).transform((s) => s.replaceAll('\0', '')).optional();
const listQuery = z.object({ ...v.paging, kind: optional, parent: optional, type: optional, status: optional, assignee: optional, client: optional });

/** An ASCII file name for old clients and the real one for the rest. */
function attachment(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f/\\]+/g, ' ').trim().slice(0, 200) || 'file';
  const ascii = clean.replace(/[^\x20-\x7e]|["%]/g, '_');
  const utf8 = encodeURIComponent(Buffer.from(clean, 'utf8').toString('utf8')).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

export function apiRoutes(db: Db, config: Config) {
  const router = Router();
  const auth = authenticate(db, config);
  // Bodies are read only after the caller is known. Ingest and import carry files, so they may be larger.
  const body = express.json({ limit: '1mb' });
  const bigBody = express.json({ limit: '15mb' });

  /** Runs a write and its event in one transaction. */
  const write = <T>(req: Request, fn: (ctx: Ctx) => Promise<T>) => db.transaction((q) => fn({ q, actor: req.who!.actor }));
  const param = (req: Request, name: string) => String(req.params[name]);
  const clientId = async (req: Request) => (await clients.findClient(db, param(req, 'slug'))).id;

  router.get('/api/v1/clients', auth, requireWrite, async (_req, res) => {
    res.json({ clients: await clients.listClients(db) });
  });
  router.post('/api/v1/clients', auth, requireWrite, body, async (req, res) => {
    const input = v.newClient.parse(req.body);
    res.status(201).json(await write(req, (ctx) => clients.createClient(ctx, input)));
  });
  router.get('/api/v1/clients/:slug', auth, requireWrite, async (req, res) => {
    res.json(await clients.getClient(db, param(req, 'slug')));
  });
  router.patch('/api/v1/clients/:slug', auth, requireWrite, body, async (req, res) => {
    const patch = v.clientPatch.parse(req.body);
    res.json(await write(req, (ctx) => clients.updateClient(ctx, param(req, 'slug'), patch)));
  });
  router.get('/api/v1/clients/:slug/overview', auth, requireWrite, async (req, res) => {
    res.json(await overview(db, param(req, 'slug')));
  });

  router.get('/api/v1/clients/:slug/sources', auth, requireWrite, async (req, res) => {
    res.json(await listSources(db, await clientId(req), listQuery.parse(req.query)));
  });
  router.post('/api/v1/clients/:slug/sources', auth, requireWrite, bigBody, async (req, res) => {
    const input = v.newSource.parse(req.body);
    const id = await clientId(req);
    const result = await write(req, (ctx) => ingest(ctx, id, input));
    res.status(result.duplicate ? 200 : 201).json(result);
  });
  router.get('/api/v1/sources/:id', auth, requireWrite, async (req, res) => {
    res.json(await getSource(db, param(req, 'id')));
  });
  router.get('/api/v1/sources/:id/raw', auth, requireWrite, async (req, res) => {
    const file = await getRaw(db, param(req, 'id'));
    // Stored files are untrusted: always a download, never a page of ours.
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Disposition', attachment(file.name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
    res.end(file.data);
  });

  router.get('/api/v1/clients/:slug/items', auth, requireWrite, async (req, res) => {
    res.json(await items.listItems(db, await clientId(req), listQuery.parse(req.query)));
  });
  router.post('/api/v1/clients/:slug/items', auth, requireWrite, body, async (req, res) => {
    const input = v.newItem.parse(req.body);
    const id = await clientId(req);
    res.status(201).json(await write(req, (ctx) => items.createItem(ctx, id, input)));
  });
  router.get('/api/v1/items/:id', auth, requireWrite, async (req, res) => {
    res.json(await items.getItem(db, param(req, 'id')));
  });
  router.patch('/api/v1/items/:id', auth, requireWrite, body, async (req, res) => {
    const patch = v.itemPatch.parse(req.body);
    res.json(await write(req, (ctx) => items.updateItem(ctx, param(req, 'id'), patch)));
  });
  router.delete('/api/v1/items/:id', auth, requireWrite, async (req, res) => {
    await write(req, (ctx) => items.deleteItem(ctx, param(req, 'id')));
    res.status(204).end();
  });
  router.post('/api/v1/items/:id/links', auth, requireWrite, body, async (req, res) => {
    const input = v.newLink.parse(req.body);
    res.status(201).json(await write(req, (ctx) => addLink(ctx, param(req, 'id'), input)));
  });
  router.delete('/api/v1/links/:id', auth, requireWrite, async (req, res) => {
    await write(req, (ctx) => deleteLink(ctx, param(req, 'id')));
    res.status(204).end();
  });

  router.get('/api/v1/clients/:slug/search', auth, requireWrite, async (req, res) => {
    const { q = '', limit } = listQuery.parse(req.query);
    res.json({ hits: await search(db, await clientId(req), q, Math.min(limit, 200)) });
  });
  router.get('/api/v1/clients/:slug/export', auth, requireWrite, async (req, res) => {
    res.json(await exportClient(db, param(req, 'slug')));
  });
  router.post('/api/v1/clients/:slug/import', auth, requireWrite, bigBody, async (req, res) => {
    const bundle = v.importBundle.parse(req.body);
    const id = await clientId(req);
    res.status(201).json(await write(req, (ctx) => importInto(ctx, id, bundle)));
  });

  router.get('/api/v1/tasks', auth, requireWrite, async (req, res) => {
    const { assignee, status, q, limit, offset } = listQuery.parse(req.query);
    res.json(await items.listTasks(db, { assignee, status, q, limit, offset }));
  });
  router.get('/api/v1/events', auth, requireWrite, async (req, res) => {
    const { client, limit } = listQuery.parse(req.query);
    const id = client ? (await clients.findClient(db, client)).id : null;
    res.json({ events: await listEvents(db, id, limit) });
  });

  return router;
}
