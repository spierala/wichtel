import { Router, type Request } from 'express';
import { rateLimit } from './rateLimit';
import type { WichtelService } from './service';

function bearerToken(req: Request): string | undefined {
  const header = req.get('authorization');
  if (!header) return undefined;
  const [scheme, value] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && value ? value : undefined;
}

export function createApiRouter(service: WichtelService): Router {
  const api = Router();

  const createLimiter = rateLimit({ windowMs: 60 * 60_000, max: 30 });
  const joinLimiter = rateLimit({ windowMs: 60 * 60_000, max: 120 });
  const unlockLimiter = rateLimit({ windowMs: 10 * 60_000, max: 40 });
  const messageLimiter = rateLimit({ windowMs: 10 * 60_000, max: 60 });
  const adminLimiter = rateLimit({ windowMs: 10 * 60_000, max: 600 });

  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- öffentlich
  api.post('/rounds', createLimiter, (req, res) => {
    res.status(201).json(service.createRound(req.body));
  });

  api.get('/rounds/:slug', (req, res) => {
    res.json(service.getPublicRound(req.params.slug));
  });

  api.post('/rounds/:slug/participants', joinLimiter, (req, res) => {
    res.status(201).json(service.join(req.params.slug, req.body));
  });

  api.post('/rounds/:slug/participants/:participantId/unlock', unlockLimiter, (req, res) => {
    res.json(service.unlock(req.params.slug, req.params.participantId, req.body));
  });

  api.get('/rounds/:slug/me', (req, res) => {
    res.json(service.getMyDraw(req.params.slug, bearerToken(req)));
  });

  api.post('/rounds/:slug/me/messages', messageLimiter, (req, res) => {
    res.status(201).json(service.sendMessage(req.params.slug, bearerToken(req), req.body));
  });

  // ---------------------------------------------------------------- Admin
  // Das Admin-Token wird als Header übertragen, damit es nicht in Server-Logs landet.
  const admin = Router({ mergeParams: true });
  admin.use(adminLimiter);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const adminRound = (req: Request<any>) =>
    service.authenticateAdmin(String(req.params.slug), req.get('x-admin-token'));

  admin.get('/', (req, res) => {
    res.json(service.getAdminView(adminRound(req)));
  });

  admin.delete('/participants/:participantId', (req, res) => {
    const round = adminRound(req);
    service.removeParticipant(round, req.params.participantId);
    res.json(service.getAdminView(round));
  });

  admin.delete('/participants/:participantId/pin', (req, res) => {
    const round = adminRound(req);
    service.removePin(round, req.params.participantId);
    res.json(service.getAdminView(round));
  });

  admin.post('/exclusions/check', (req, res) => {
    res.json(service.checkExclusion(adminRound(req), req.body));
  });

  admin.post('/exclusions', (req, res) => {
    const round = adminRound(req);
    service.addExclusion(round, req.body);
    res.status(201).json(service.getAdminView(round));
  });

  admin.delete('/exclusions/:exclusionId', (req, res) => {
    const round = adminRound(req);
    service.removeExclusion(round, req.params.exclusionId);
    res.json(service.getAdminView(round));
  });

  admin.post('/draw', (req, res) => {
    service.draw(adminRound(req));
    res.json(service.getAdminView(adminRound(req)));
  });

  api.use('/admin/:slug', admin);

  api.use((_req, res) => {
    res.status(404).json({ error: 'Unbekannter API-Endpunkt.' });
  });

  return api;
}
