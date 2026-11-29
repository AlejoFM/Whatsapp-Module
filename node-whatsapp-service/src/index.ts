import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Server } from 'socket.io';
import { pino } from 'pino';
import { Store } from './db.js';
import { WhatsAppManager } from './whatsapp.js';
import { createRoutes, errorHandler } from './routes.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '127.0.0.1'; // solo local: el acceso externo entra por el gateway Laravel
const DATA_DIR = resolve(process.env.DATA_DIR ?? 'data');
const ORIGINS = (process.env.CORS_ORIGINS ?? 'http://localhost:8080,http://127.0.0.1:8080,http://localhost:5173')
  .split(',').map(o => o.trim()).filter(Boolean);

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const store = new Store(resolve(DATA_DIR, 'whatsapp.db'));
const manager = new WhatsAppManager(store, resolve(DATA_DIR, 'auth'), log);

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: ORIGINS }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 600) }));

app.get('/health', (_req, res) => {
  const sessions = manager.list();
  res.json({ status: 'ok', uptime: process.uptime(), sessions: sessions.length, connected: sessions.filter(s => s.status === 'connected').length });
});
app.use('/api/whatsapp', createRoutes(manager, store));
app.use(errorHandler);

const server = createServer(app);
const io = new Server(server, { cors: { origin: ORIGINS } });

// ponytail: un solo canal para todos los clientes; usar rooms por sesión si hay clientes de distintos dueños.
manager.on('event', event => io.emit(event.type, event));

server.listen(PORT, HOST, () => {
  log.info(`WhatsApp service escuchando en http://${HOST}:${PORT}`);
  manager.restore().catch(err => log.error({ err }, 'Error restaurando sesiones'));
});

const shutdown = async () => {
  log.info('Cerrando conexiones…');
  await manager.shutdown();
  io.close();
  server.close(() => {
    store.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5_000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', err => log.error({ err }, 'Promesa rechazada sin manejar'));
