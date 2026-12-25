import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { authenticate } from './auth/require';
import { loadConfig, type Config } from './config';
import type { Db } from './db';
import { errorHandler, notFound } from './http/errors';
import { headers, sameOrigin } from './http/security';
import { mcpRoutes } from './mcp';
import { apiRoutes } from './routes/api';
import { authRoutes } from './routes/auth';

export interface AppOptions {
  /** Already migrated. */
  db: Db;
  config?: Config;
  /** The built web app, served with a single-page fallback. */
  webDir?: string;
}

export function createApp({ db, config = loadConfig(), webDir }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(headers(config));

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send('User-agent: *\nDisallow: /\n');
  });

  app.use(['/api', '/mcp'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', sameOrigin(config));

  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ ok: true, storage: db.kind });
  });

  // A second lock: nothing under these paths is reachable unknown, even a route that forgets its own check.
  app.use('/api/v1', authenticate(db, config));
  app.use('/mcp', authenticate(db, config, { tokenOnly: true }));

  // Routers carry full paths and are mounted at the root, so tests can list every route.
  app.use(authRoutes(db, config));
  app.use(apiRoutes(db, config));
  app.use(mcpRoutes(db, config));

  app.use(['/api', '/mcp'], () => {
    throw notFound();
  });

  if (webDir && existsSync(path.join(webDir, 'index.html'))) {
    app.use(express.static(webDir, { index: 'index.html' }));
    app.use((req, res, next) => {
      // A missing asset stays a 404; any other page is the app's to route.
      if (!['GET', 'HEAD'].includes(req.method) || path.extname(req.path)) return next();
      res.sendFile('index.html', { root: webDir });
    });
  }

  app.use(errorHandler);
  return app;
}
