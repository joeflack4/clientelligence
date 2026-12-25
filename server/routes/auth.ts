import express, { Router } from 'express';
import { z } from 'zod';
import type { Me } from '../../shared/types';
import { passwordChecker } from '../auth/passwords';
import { authenticate } from '../auth/require';
import { endSession, startSession } from '../auth/sessions';
import type { Config } from '../config';
import type { Db } from '../db';
import { unauthorized } from '../http/errors';
import { limiter } from '../http/security';

export function authRoutes(db: Db, config: Config) {
  const router = Router();
  const check = passwordChecker(config.scryptCost);
  const { perAddress, perLogin, windowMs } = config.loginLimits;
  const byAddress = limiter(perAddress, windowMs);
  const byName = limiter(perLogin, windowMs, (req) => `login:${String(req.body?.username ?? '').trim().toLowerCase().slice(0, 200)}`);

  router.post('/api/auth/login', byAddress, express.json({ limit: '10kb' }), byName, async (req, res) => {
    const body = z.object({ username: z.string().min(1).max(200), password: z.string().min(1).max(200) }).parse(req.body);
    // The password is checked even for a wrong name, so that both answers take as long.
    const ok = await check(body.password, config.adminPasswordHash);
    if (!ok || body.username.trim().toLowerCase() !== config.adminUsername.toLowerCase()) {
      throw unauthorized('Wrong username or password.');
    }
    await startSession(db, config, res);
    res.json({ user: config.adminUsername, kind: 'admin' } satisfies Me);
  });

  router.post('/api/auth/logout', async (req, res) => {
    await endSession(db, config, req, res);
    res.status(204).end();
  });

  router.get('/api/auth/me', authenticate(db, config), (req, res) => {
    res.json({ user: req.who!.actor, kind: req.who!.kind } satisfies Me);
  });

  return router;
}
