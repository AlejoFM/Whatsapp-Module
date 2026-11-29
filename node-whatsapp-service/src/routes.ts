import { Router, type ErrorRequestHandler } from 'express';
import type { ChatFilter, Store } from './db.js';
import { HttpError, type WhatsAppManager } from './whatsapp.js';

const ok = <T>(data: T) => ({ success: true, data });
const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
const int = (value: unknown, fallback: number, max: number): number => {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback;
};

/** API REST. Express 5 lleva al errorHandler tanto los throw como las promesas rechazadas. */
export const createRoutes = (manager: WhatsAppManager, store: Store): Router => {
  const router = Router();

  router.get('/sessions', (_req, res) => {
    res.json(ok(manager.list()));
  });

  router.post('/sessions', (req, res) => {
    const clientId = text(req.body?.clientId, 64);
    if (!clientId || !/^[\w-]+$/.test(clientId)) throw new HttpError(422, 'clientId es obligatorio (letras, números, - o _)');
    res.status(201).json(ok(manager.create(clientId, text(req.body?.phoneNumber, 32))));
  });

  router.get('/sessions/:id', (req, res) => {
    res.json(ok(manager.get(req.params.id)));
  });

  router.post('/sessions/:id/connect', async (req, res) => {
    res.json(ok(await manager.connect(req.params.id)));
  });

  router.post('/sessions/:id/disconnect', async (req, res) => {
    res.json(ok(await manager.disconnect(req.params.id)));
  });

  router.delete('/sessions/:id', async (req, res) => {
    await manager.remove(req.params.id);
    res.json(ok(null));
  });

  router.get('/sessions/:id/chats', (req, res) => {
    manager.get(req.params.id);
    const filter = (['all', 'contacts', 'others'] as const).find(f => f === req.query.filter) ?? 'all';
    res.json(ok(store.listChats(req.params.id, {
      filter: filter as ChatFilter,
      search: text(req.query.search, 64) ?? undefined,
      limit: int(req.query.limit, 50, 200),
      offset: int(req.query.offset, 0, 1_000_000)
    })));
  });

  router.get('/sessions/:id/chats/:jid/messages', (req, res) => {
    manager.get(req.params.id);
    const before = req.query.before ? int(req.query.before, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER) : undefined;
    res.json(ok(store.listMessages(req.params.id, req.params.jid, {
      limit: int(req.query.limit, 50, 200),
      ...(before ? { before } : {})
    })));
  });

  router.post('/sessions/:id/chats/:jid/read', async (req, res) => {
    res.json(ok(await manager.markRead(req.params.id, req.params.jid)));
  });

  router.post('/sessions/:id/messages', async (req, res) => {
    const to = text(req.body?.to, 128);
    const body = typeof req.body?.body === 'string' ? req.body.body.slice(0, 4096) : '';
    if (!to || !body.trim()) throw new HttpError(422, 'to y body son obligatorios');
    res.status(201).json(ok(await manager.send(req.params.id, to, body)));
  });

  return router;
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ success: false, message: err.message });
    return;
  }
  const status = typeof err?.status === 'number' ? err.status : 500; // p. ej. JSON mal formado → 400
  if (status >= 500) console.error(err);
  res.status(status).json({ success: false, message: status >= 500 ? 'Error interno del servicio de WhatsApp' : String(err.message) });
};
