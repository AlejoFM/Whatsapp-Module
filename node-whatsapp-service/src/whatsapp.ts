import { makeWASocket,
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidGroup,
  isLidUser,
  isPnUser,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  proto,
  useMultiFileAuthState,
  type Chat,
  type Contact,
  type WAMessage,
  type WASocket
} from 'baileys';
import { EventEmitter } from 'node:events';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import type { Logger } from 'pino';
import type { ChatRow, MessageRow, SessionRow, SessionStatus, Store } from './db.js';
import { canonicalJid, describeMessage, isIgnoredJid, timestampMs, toJid } from './messages.js';

export interface SessionView extends SessionRow {
  qr: string | null;
}

export type ServiceEvent =
  | { type: 'session'; session: SessionView }
  | { type: 'chat'; sessionId: string; chat: ChatRow }
  | { type: 'chats-synced'; sessionId: string }
  | { type: 'message'; sessionId: string; message: MessageRow; chat: ChatRow }
  | { type: 'message-status'; sessionId: string; message: MessageRow };

interface Live {
  sock?: WASocket;
  status: SessionStatus;
  qr: string | null;
  stopping: boolean;
  retries: number;
  timer?: NodeJS.Timeout;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MAX_RETRIES = 5;

/** Una conexión Baileys por sesión: QR, reconexión, sincronización y envío. */
export class WhatsAppManager extends EventEmitter<{ event: [ServiceEvent] }> {
  private live = new Map<string, Live>();
  private version: [number, number, number] | undefined;
  private groupNames = new Set<string>();

  constructor(private store: Store, private authRoot: string, private log: Logger) {
    super();
  }

  // ── Lectura ───────────────────────────────────────────────
  list(): SessionView[] {
    return this.store.listSessions().map(row => this.toView(row));
  }

  get(id: string): SessionView {
    const row = this.store.findSession(id);
    if (!row) throw new HttpError(404, 'Sesión no encontrada');
    return this.toView(row);
  }

  private toView(row: Omit<SessionRow, 'status'>): SessionView {
    const live = this.live.get(row.id);
    return { ...row, status: live?.status ?? 'disconnected', qr: live?.status === 'qr' ? live.qr : null };
  }

  // ── Ciclo de vida ─────────────────────────────────────────
  create(clientId: string, phoneNumber: string | null): SessionView {
    if (this.store.clientIdTaken(clientId)) throw new HttpError(409, `Ya existe una sesión con el ID "${clientId}"`);
    const id = randomUUID();
    this.store.createSession(id, clientId, phoneNumber);
    return this.get(id);
  }

  /** Reconecta al arrancar las sesiones que ya estaban vinculadas. */
  async restore(): Promise<void> {
    for (const session of this.store.listSessions()) {
      // Baileys crea creds.json al inicializar; solo está vinculada si ya tiene identidad (`me`).
      const creds = await readFile(join(this.authDir(session.id), 'creds.json'), 'utf8').then(JSON.parse, () => null) as { me?: unknown } | null;
      if (creds?.me) this.start(session.id).catch(err => this.log.error({ err, session: session.id }, 'No se pudo restaurar la sesión'));
    }
  }

  /** Abre la conexión y espera a tener un QR o la sesión abierta (máximo `timeoutMs`). */
  async connect(id: string, timeoutMs = 20_000): Promise<SessionView> {
    this.get(id);
    const current = this.live.get(id);
    if (!current?.sock) await this.start(id);
    await new Promise<void>(resolve => {
      const done = () => {
        const status = this.live.get(id)?.status;
        if (status === 'qr' || status === 'connected' || status === 'disconnected') {
          clearTimeout(timer);
          this.off('event', onEvent);
          resolve();
          return true;
        }
        return false;
      };
      const onEvent = (event: ServiceEvent) => {
        if (event.type === 'session' && event.session.id === id) done();
      };
      const timer = setTimeout(() => { this.off('event', onEvent); resolve(); }, timeoutMs);
      if (!done()) this.on('event', onEvent);
    });
    return this.get(id);
  }

  /** Cierra la conexión pero conserva la vinculación: se reconecta sin QR. */
  async disconnect(id: string): Promise<SessionView> {
    this.get(id);
    await this.stop(id);
    this.setStatus(id, 'disconnected');
    return this.get(id);
  }

  /** Desvincula el dispositivo de WhatsApp y borra la sesión con todo su historial. */
  async remove(id: string): Promise<void> {
    this.get(id);
    const live = this.live.get(id);
    if (live?.sock && live.status === 'connected') {
      live.stopping = true;
      await live.sock.logout().catch(err => this.log.warn({ err, session: id }, 'Logout falló; se borra igual'));
    }
    await this.stop(id);
    this.live.delete(id);
    await rm(this.authDir(id), { recursive: true, force: true });
    this.store.deleteSession(id);
  }

  async shutdown(): Promise<void> {
    await Promise.all([...this.live.keys()].map(id => this.stop(id)));
  }

  private authDir(id: string): string {
    return join(this.authRoot, id);
  }

  private async stop(id: string): Promise<void> {
    const live = this.live.get(id);
    if (!live) return;
    clearTimeout(live.timer);
    live.stopping = true;
    const sock = live.sock;
    live.sock = undefined;
    await sock?.end(undefined);
  }

  private setStatus(id: string, status: SessionStatus, qr: string | null = null): void {
    const live = this.live.get(id) ?? { status, qr, stopping: false, retries: 0 };
    live.status = status;
    live.qr = qr;
    this.live.set(id, live);
    if (this.store.findSession(id)) this.emit('event', { type: 'session', session: this.get(id) });
  }

  private async start(id: string): Promise<void> {
    const previous = this.live.get(id);
    clearTimeout(previous?.timer);
    const live: Live = { status: 'connecting', qr: null, stopping: false, retries: previous?.retries ?? 0 };
    this.live.set(id, live);
    this.setStatus(id, 'connecting');

    const { state, saveCreds } = await useMultiFileAuthState(this.authDir(id));
    this.version ??= await fetchLatestBaileysVersion().then(r => r.version, () => undefined);
    const baileysLog = this.log.child({ session: id }, { level: process.env.BAILEYS_LOG_LEVEL ?? 'warn' });

    const sock = makeWASocket({
      ...(this.version ? { version: this.version } : {}),
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, baileysLog) },
      logger: baileysLog,
      browser: Browsers.windows('WhatsApp Manager'),
      markOnlineOnConnect: false, // así el teléfono sigue recibiendo notificaciones
      shouldIgnoreJid: jid => isIgnoredJid(jid),
      getMessage: async key => {
        const content = key.id ? this.store.getMessageContent(id, key.id) : undefined;
        return content ? proto.Message.decode(content) : undefined;
      }
    });
    live.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (live.sock !== sock) return; // conexión vieja
      if (qr) {
        this.setStatus(id, 'qr', await QRCode.toDataURL(qr, { margin: 1, width: 320 }));
      }
      if (connection === 'open') {
        live.retries = 0;
        const phone = sock.user?.id ? jidNormalizedUser(sock.user.id).split('@')[0] : null;
        this.store.touchSession(id, phone);
        this.setStatus(id, 'connected');
      }
      if (connection === 'close') {
        live.sock = undefined;
        const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        // `registered` solo se marca con código de emparejamiento; con QR la señal de vinculación es `me`.
        this.onClose(id, live, code, Boolean(state.creds.me));
      }
    });

    sock.ev.on('messaging-history.set', ({ chats, contacts, messages, lidPnMappings }) => {
      this.store.transaction(() => {
        for (const { lid, pn } of lidPnMappings ?? []) this.store.saveLidMapping(id, jidNormalizedUser(lid), jidNormalizedUser(pn));
        this.saveContacts(id, contacts);
        for (const chat of chats) this.saveChat(id, chat);
        for (const msg of messages) this.ingest(id, sock, msg, false);
      });
      this.emit('event', { type: 'chats-synced', sessionId: id });
    });

    sock.ev.on('lid-mapping.update', ({ lid, pn }) => this.store.saveLidMapping(id, jidNormalizedUser(lid), jidNormalizedUser(pn)));
    sock.ev.on('contacts.upsert', contacts => this.saveContacts(id, contacts));
    sock.ev.on('contacts.update', contacts => this.saveContacts(id, contacts as Contact[]));
    sock.ev.on('chats.upsert', chats => chats.forEach(chat => this.saveChat(id, chat, true)));
    sock.ev.on('chats.update', updates => {
      for (const update of updates) {
        if (update.unreadCount != null || update.name) this.saveChat(id, update as Chat, true);
      }
    });

    sock.ev.on('messages.upsert', ({ messages, type }) => {
      for (const msg of messages) this.ingest(id, sock, msg, type === 'notify');
    });

    sock.ev.on('messages.update', updates => {
      for (const { key, update } of updates) {
        if (update.status == null || !key.id) continue;
        const message = this.store.updateMessageStatus(id, key.id, update.status);
        if (message) this.emit('event', { type: 'message-status', sessionId: id, message });
      }
    });
  }

  private onClose(id: string, live: Live, code: number | undefined, linked: boolean): void {
    if (live.stopping) return;
    if (code === DisconnectReason.loggedOut) {
      // Se desvinculó desde el teléfono: limpiar credenciales e historial para poder volver a vincular.
      this.log.info({ session: id }, 'Sesión desvinculada desde WhatsApp');
      rm(this.authDir(id), { recursive: true, force: true }).catch(() => undefined);
      this.store.clearSessionData(id);
      this.setStatus(id, 'disconnected');
      return;
    }
    if (code === DisconnectReason.restartRequired) {
      this.start(id).catch(err => this.log.error({ err, session: id }, 'Reinicio falló'));
      return;
    }
    if (!linked) {
      // El QR venció sin escanearse: no insistir.
      this.setStatus(id, 'disconnected');
      return;
    }
    if (live.retries >= MAX_RETRIES) {
      this.log.warn({ session: id, code }, 'Se agotaron los reintentos de conexión');
      this.setStatus(id, 'disconnected');
      return;
    }
    live.retries += 1;
    const delay = Math.min(30_000, 1_000 * 2 ** live.retries);
    this.log.info({ session: id, code, delay }, 'Conexión cerrada, reintentando');
    this.setStatus(id, 'connecting');
    live.timer = setTimeout(() => {
      this.start(id).catch(err => this.log.error({ err, session: id }, 'Reconexión falló'));
    }, delay);
  }

  // ── Sincronización ────────────────────────────────────────
  private resolveJid(id: string, jid: string): string {
    if (isLidUser(jid)) return this.store.pnForLid(id, jidNormalizedUser(jid)) ?? jidNormalizedUser(jid);
    return jidNormalizedUser(jid);
  }

  private saveContacts(id: string, contacts: Partial<Contact>[]): void {
    for (const c of contacts) {
      if (!c.id) continue;
      const pn = isPnUser(c.id) ? c.id : isPnUser(c.phoneNumber) ? c.phoneNumber : undefined;
      const lid = isLidUser(c.id) ? c.id : c.lid;
      if (pn && lid) this.store.saveLidMapping(id, jidNormalizedUser(lid), jidNormalizedUser(pn));
      const jid = pn ? jidNormalizedUser(pn) : this.resolveJid(id, c.id);
      if (isIgnoredJid(jid)) continue;
      this.store.upsertContact(id, jid, c.name, c.notify ?? c.verifiedName);
    }
  }

  private saveChat(id: string, chat: Chat, notify = false): void {
    if (!chat.id || isIgnoredJid(chat.id)) return;
    const jid = this.resolveJid(id, chat.id);
    const ts = Number(chat.conversationTimestamp ?? 0) * 1000;
    this.store.upsertChat(id, jid, {
      name: chat.name,
      ...(chat.unreadCount != null ? { unread: Math.max(0, chat.unreadCount) } : {}),
      ...(ts > 0 ? { lastMessageAt: ts } : {})
    });
    if (notify) {
      const row = this.store.getChat(id, jid);
      if (row) this.emit('event', { type: 'chat', sessionId: id, chat: row });
    }
  }

  private ingest(id: string, sock: WASocket, msg: WAMessage, notify: boolean): MessageRow | undefined {
    const { key } = msg;
    if (!key.id || isIgnoredJid(key.remoteJid)) return;
    const described = describeMessage(msg);
    if (!described) return;

    if (key.remoteJid && isLidUser(key.remoteJid) && isPnUser(key.remoteJidAlt)) {
      this.store.saveLidMapping(id, jidNormalizedUser(key.remoteJid), jidNormalizedUser(key.remoteJidAlt));
    }
    const chatJid = canonicalJid(key, lid => this.store.pnForLid(id, lid));
    if (!chatJid) return;

    const group = Boolean(isJidGroup(chatJid));
    const fromMe = Boolean(key.fromMe);
    const sender = fromMe ? null : group ? this.resolveJid(id, (isPnUser(key.participantAlt) ? key.participantAlt : key.participant) ?? chatJid) : chatJid;
    if (!fromMe && !group && msg.pushName) this.store.upsertContact(id, chatJid, null, msg.pushName);

    const timestamp = timestampMs(msg);
    const isNew = this.store.saveMessage(id, {
      id: key.id,
      chatJid,
      fromMe,
      sender,
      senderName: fromMe ? null : msg.pushName ?? null,
      body: described.body,
      type: described.type,
      status: fromMe ? msg.status ?? proto.WebMessageInfo.Status.SERVER_ACK : 0,
      timestamp
    }, fromMe && msg.message ? proto.Message.encode(msg.message).finish() : null);

    this.store.upsertChat(id, chatJid, { lastMessage: described.body, lastMessageAt: timestamp });
    if (notify && !fromMe && isNew) this.store.incrementUnread(id, chatJid);
    if (group) this.loadGroupName(id, sock, chatJid);

    const message = this.store.getMessage(id, key.id);
    const chat = this.store.getChat(id, chatJid);
    if (isNew && message && chat && (notify || fromMe)) this.emit('event', { type: 'message', sessionId: id, message, chat });
    return message;
  }

  private loadGroupName(id: string, sock: WASocket, jid: string): void {
    const cacheKey = `${id}:${jid}`;
    if (this.groupNames.has(cacheKey)) return;
    this.groupNames.add(cacheKey);
    sock.groupMetadata(jid).then(meta => {
      this.store.upsertChat(id, jid, { name: meta.subject });
      const chat = this.store.getChat(id, jid);
      if (chat) this.emit('event', { type: 'chat', sessionId: id, chat });
    }, () => this.groupNames.delete(cacheKey));
  }

  // ── Acciones ──────────────────────────────────────────────
  private connected(id: string): WASocket {
    this.get(id);
    const live = this.live.get(id);
    if (!live?.sock || live.status !== 'connected') throw new HttpError(409, 'La sesión no está conectada');
    return live.sock;
  }

  async send(id: string, to: string, body: string): Promise<MessageRow> {
    const sock = this.connected(id);
    const jid = toJid(to);
    if (!jid) throw new HttpError(422, 'Destinatario inválido');
    const sent = await sock.sendMessage(jid, { text: body });
    const message = sent && this.ingest(id, sock, sent, false);
    if (!message) throw new HttpError(502, 'WhatsApp no confirmó el envío');
    return message;
  }

  async markRead(id: string, jid: string): Promise<ChatRow | undefined> {
    const chat = this.store.getChat(id, jid);
    if (!chat) throw new HttpError(404, 'Chat no encontrado');
    if (chat.unread > 0) {
      const live = this.live.get(id);
      if (live?.sock && live.status === 'connected') {
        const keys = this.store.unreadIncomingIds(id, jid, chat.unread).map(row => ({
          remoteJid: jid,
          id: row.id,
          fromMe: false,
          ...(chat.isGroup && row.sender ? { participant: row.sender } : {})
        }));
        await live.sock.readMessages(keys).catch(err => this.log.warn({ err, session: id }, 'No se pudo enviar el acuse de lectura'));
      }
      this.store.markChatRead(id, jid);
    }
    return this.store.getChat(id, jid);
  }
}
