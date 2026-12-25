import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { bearer } from '../auth/require';
import type { Config } from '../config';
import { forbidden, HttpError } from './errors';

export const headers = (config: Config) =>
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.production && { upgradeInsecureRequests: [] }),
      },
    },
    strictTransportSecurity: config.production,
    referrerPolicy: { policy: 'no-referrer' },
  });

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * A change made with a cookie must come from the app's own pages. A bearer token is never sent
 * by a browser on its own, so requests that carry one are not checked.
 */
export const sameOrigin = (config: Config): RequestHandler => (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || bearer(req)) return next();
  const origin = req.headers.origin;
  const allowed = origin !== undefined && (origin === config.appUrl || (!config.production && LOCAL_ORIGIN.test(origin)));
  if (!allowed) throw forbidden('This request came from somewhere unexpected.');
  next();
};

export function limiter(limit: number, windowMs: number, key?: (req: Parameters<RequestHandler>[0]) => string) {
  return rateLimit({
    limit,
    windowMs,
    ...(key && { keyGenerator: key }),
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw new HttpError(429, 'Too many attempts. Please wait and try again.');
    },
  });
}
