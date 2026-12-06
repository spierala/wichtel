import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from './config';
import type { DB } from './db';
import { errorHandler } from './http';
import { createApiRouter } from './routes';
import { WichtelService } from './service';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  // Admin-Token & Slugs stehen im Pfad -> niemals als Referrer weitergeben.
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
}

export function createApp(db: DB): { app: express.Express; service: WichtelService } {
  const service = new WichtelService(db);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(securityHeaders);

  app.use(
    '/api',
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    },
    express.json({ limit: '20kb' }),
    createApiRouter(service),
  );

  // ---------------------------------------------------------------- Angular-Bundle
  const indexFile = path.join(config.staticDir, 'index.html');
  app.use(
    express.static(config.staticDir, {
      index: false,
      setHeaders(res, filePath) {
        // Gehashte Bundles dürfen lange gecacht werden
        // (Angular: main-OKMBQP57.js, chunk-DYEL8bD6.js, media/font-XXXXXXXX.woff2)
        if (/-[0-9A-Za-z_]{8}\.(js|css|woff2?)$/.test(path.basename(filePath))) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );

  // SPA-Fallback: alle übrigen GET-Requests liefern index.html aus
  app.get('*', (_req, res) => {
    if (!fs.existsSync(indexFile)) {
      res
        .status(503)
        .type('text/plain')
        .send('Frontend ist noch nicht gebaut. Bitte im Ordner frontend/ "npm run build" ausführen.');
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });

  app.use(errorHandler);
  return { app, service };
}
