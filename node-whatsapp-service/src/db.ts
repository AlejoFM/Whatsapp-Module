import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type SessionStatus = 'disconnected' | 'connecting' | 'qr' | 'connected';

export interface SessionRow {
  id: string;
  clientId: string;
  phoneNumber: string | null;
  status: SessionStatus;
  createdAt: number;
  lastSeen: number | null;
}

export interface ChatRow {
  jid: string;
  name: string;
  phone: string | null;
  isGroup: boolean;
  isContact: boolean;
  unread: number;
  lastMessage: string | null;
  lastMessageAt: number | null;
}

export interface MessageRow {
  id: string;
  chatJid: string;
  fromMe: boolean;
  sender: string | null;
  senderName: string | null;
  body: string;
  type: string;
  status: number;
  timestamp: number;
}

export type ChatFilter = 'all' | 'contacts' | 'others';

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL UNIQUE,
    phone_number TEXT,
    created_at INTEGER NOT NULL,
    last_seen INTEGER
  );
  CREATE TABLE IF NOT EXISTS chats (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    jid TEXT NOT NULL,
    name TEXT,
    unread INTEGER NOT NULL DEFAULT 0,
    last_message TEXT,
    last_message_at INTEGER,
    PRIMARY KEY (session_id, jid)
  );
  CREATE INDEX IF NOT EXISTS chats_recent ON chats (session_id, last_message_at DESC);
  CREATE TABLE IF NOT EXISTS contacts (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    jid TEXT NOT NULL,
    name TEXT,
    notify TEXT,
    PRIMARY KEY (session_id, jid)
  );
  CREATE TABLE IF NOT EXISTS messages (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    chat_jid TEXT NOT NULL,
    from_me INTEGER NOT NULL,
    sender TEXT,
    sender_name TEXT,
    body TEXT NOT NULL,
    type TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    timestamp INTEGER NOT NULL,
    content BLOB,
    PRIMARY KEY (session_id, id)
  );
  CREATE INDEX IF NOT EXISTS messages_chat ON messages (session_id, chat_jid, timestamp);
  CREATE TABLE IF NOT EXISTS lid_map (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    lid TEXT NOT NULL,
    pn TEXT NOT NULL,
    PRIMARY KEY (session_id, lid)
  );
`;

const now = () => Date.now();
const phoneOf = (jid: string) => (jid.endsWith('@s.whatsapp.net') ? jid.split('@')[0] ?? null : null);

/** Persistencia de sesiones, chats, contactos y mensajes. Sincrónica: SQLite local, sin red de por medio. */
export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
  }

  /** Agrupa muchas escrituras (sincronización de historial) en una sola transacción. */
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }

  // ── Sesiones ──────────────────────────────────────────────
  createSession(id: string, clientId: string, phoneNumber: string | null): void {
    this.db.prepare('INSERT INTO sessions (id, client_id, phone_number, created_at) VALUES (?, ?, ?, ?)').run(id, clientId, phoneNumber, now());
  }

  findSession(id: string): Omit<SessionRow, 'status'> | undefined {
    return this.db.prepare(
      'SELECT id, client_id AS clientId, phone_number AS phoneNumber, created_at AS createdAt, last_seen AS lastSeen FROM sessions WHERE id = ?'
    ).get(id) as Omit<SessionRow, 'status'> | undefined;
  }

  clientIdTaken(clientId: string): boolean {
    return this.db.prepare('SELECT 1 FROM sessions WHERE client_id = ?').get(clientId) !== undefined;
  }

  listSessions(): Omit<SessionRow, 'status'>[] {
    return this.db.prepare(
      'SELECT id, client_id AS clientId, phone_number AS phoneNumber, created_at AS createdAt, last_seen AS lastSeen FROM sessions ORDER BY created_at'
    ).all() as unknown as Omit<SessionRow, 'status'>[];
  }

  touchSession(id: string, phoneNumber?: string | null): void {
    if (phoneNumber) this.db.prepare('UPDATE sessions SET last_seen = ?, phone_number = ? WHERE id = ?').run(now(), phoneNumber, id);
    else this.db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').run(now(), id);
  }

  deleteSession(id: string): void {
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  }

  /** Borra lo sincronizado (al desvincular) pero conserva la sesión. */
  clearSessionData(id: string): void {
    for (const table of ['chats', 'contacts', 'messages', 'lid_map']) {
      this.db.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(id);
    }
  }

  // ── Identidades (LID ↔ número) ────────────────────────────
  saveLidMapping(sessionId: string, lid: string, pn: string): void {
    this.db.prepare('INSERT OR REPLACE INTO lid_map (session_id, lid, pn) VALUES (?, ?, ?)').run(sessionId, lid, pn);
  }

  pnForLid(sessionId: string, lid: string): string | undefined {
    const row = this.db.prepare('SELECT pn FROM lid_map WHERE session_id = ? AND lid = ?').get(sessionId, lid) as { pn: string } | undefined;
    return row?.pn;
  }

  // ── Contactos ─────────────────────────────────────────────
  upsertContact(sessionId: string, jid: string, name?: string | null, notify?: string | null): void {
    this.db.prepare(`
      INSERT INTO contacts (session_id, jid, name, notify) VALUES (?, ?, ?, ?)
      ON CONFLICT (session_id, jid) DO UPDATE SET
        name = COALESCE(excluded.name, contacts.name),
        notify = COALESCE(excluded.notify, contacts.notify)
    `).run(sessionId, jid, name ?? null, notify ?? null);
  }

  // ── Chats ─────────────────────────────────────────────────
  upsertChat(sessionId: string, jid: string, fields: { name?: string | null; unread?: number; lastMessage?: string; lastMessageAt?: number }): void {
    this.db.prepare(`
      INSERT INTO chats (session_id, jid, name, unread, last_message, last_message_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (session_id, jid) DO UPDATE SET
        name = COALESCE(excluded.name, chats.name),
        unread = COALESCE(?, chats.unread),
        last_message = CASE WHEN excluded.last_message_at >= COALESCE(chats.last_message_at, 0) THEN excluded.last_message ELSE chats.last_message END,
        last_message_at = NULLIF(MAX(COALESCE(excluded.last_message_at, 0), COALESCE(chats.last_message_at, 0)), 0)
    `).run(sessionId, jid, fields.name ?? null, fields.unread ?? 0, fields.lastMessage ?? null, fields.lastMessageAt ?? null, fields.unread ?? null);
  }

  incrementUnread(sessionId: string, jid: string): void {
    this.db.prepare('UPDATE chats SET unread = unread + 1 WHERE session_id = ? AND jid = ?').run(sessionId, jid);
  }

  markChatRead(sessionId: string, jid: string): void {
    this.db.prepare('UPDATE chats SET unread = 0 WHERE session_id = ? AND jid = ?').run(sessionId, jid);
  }

  getChat(sessionId: string, jid: string): ChatRow | undefined {
    return this.chatQuery('c.session_id = ? AND c.jid = ?', [sessionId, jid], 1, 0).items[0];
  }

  listChats(sessionId: string, opts: { filter?: ChatFilter; search?: string; limit?: number; offset?: number } = {}): { items: ChatRow[]; total: number } {
    const where = ['c.session_id = ?'];
    const params: (string | number)[] = [sessionId];
    if (opts.filter === 'contacts') where.push('ct.name IS NOT NULL');
    if (opts.filter === 'others') where.push("ct.name IS NULL AND c.jid NOT LIKE '%@g.us'");
    if (opts.search) {
      where.push('(COALESCE(ct.name, c.name, ct.notify, c.jid) LIKE ? OR c.jid LIKE ?)');
      params.push(`%${opts.search}%`, `%${opts.search.replace(/\D/g, '') || opts.search}%`);
    }
    return this.chatQuery(where.join(' AND '), params, opts.limit ?? 50, opts.offset ?? 0);
  }

  private chatQuery(where: string, params: (string | number)[], limit: number, offset: number): { items: ChatRow[]; total: number } {
    const from = 'FROM chats c LEFT JOIN contacts ct ON ct.session_id = c.session_id AND ct.jid = c.jid';
    const { total } = this.db.prepare(`SELECT COUNT(*) AS total ${from} WHERE ${where}`).get(...params) as { total: number };
    const rows = this.db.prepare(`
      SELECT c.jid, COALESCE(ct.name, c.name, ct.notify) AS name, ct.name IS NOT NULL AS isContact,
             c.unread, c.last_message AS lastMessage, c.last_message_at AS lastMessageAt
      ${from} WHERE ${where}
      ORDER BY c.last_message_at IS NULL, c.last_message_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as unknown as Array<Omit<ChatRow, 'isGroup' | 'phone' | 'isContact'> & { isContact: number }>;
    const items = rows.map(row => ({
      ...row,
      name: row.name || phoneOf(row.jid) || row.jid.split('@')[0] || row.jid,
      phone: phoneOf(row.jid),
      isGroup: row.jid.endsWith('@g.us'),
      isContact: Boolean(row.isContact)
    }));
    return { items, total };
  }

  // ── Mensajes ──────────────────────────────────────────────
  /** Devuelve true si el mensaje es nuevo. */
  saveMessage(sessionId: string, msg: MessageRow, content?: Uint8Array | null): boolean {
    const existed = this.hasMessage(sessionId, msg.id);
    this.db.prepare(`
      INSERT INTO messages (session_id, id, chat_jid, from_me, sender, sender_name, body, type, status, timestamp, content)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (session_id, id) DO UPDATE SET
        status = MAX(messages.status, excluded.status),
        body = CASE WHEN excluded.body <> '' THEN excluded.body ELSE messages.body END
    `).run(sessionId, msg.id, msg.chatJid, msg.fromMe ? 1 : 0, msg.sender, msg.senderName, msg.body, msg.type, msg.status, msg.timestamp, content ?? null);
    return !existed;
  }

  hasMessage(sessionId: string, id: string): boolean {
    return this.db.prepare('SELECT 1 FROM messages WHERE session_id = ? AND id = ?').get(sessionId, id) !== undefined;
  }

  updateMessageStatus(sessionId: string, id: string, status: number): MessageRow | undefined {
    this.db.prepare('UPDATE messages SET status = MAX(status, ?) WHERE session_id = ? AND id = ?').run(status, sessionId, id);
    return this.getMessage(sessionId, id);
  }

  getMessage(sessionId: string, id: string): MessageRow | undefined {
    const row = this.db.prepare(`${MESSAGE_SELECT} WHERE session_id = ? AND id = ?`).get(sessionId, id) as RawMessage | undefined;
    return row && toMessage(row);
  }

  getMessageContent(sessionId: string, id: string): Uint8Array | undefined {
    const row = this.db.prepare('SELECT content FROM messages WHERE session_id = ? AND id = ?').get(sessionId, id) as { content: Uint8Array | null } | undefined;
    return row?.content ?? undefined;
  }

  /** Mensajes de un chat en orden cronológico; `before` pagina hacia atrás. */
  listMessages(sessionId: string, chatJid: string, opts: { limit?: number; before?: number } = {}): MessageRow[] {
    const rows = this.db.prepare(`
      ${MESSAGE_SELECT} WHERE session_id = ? AND chat_jid = ? AND timestamp < ?
      ORDER BY timestamp DESC LIMIT ?
    `).all(sessionId, chatJid, opts.before ?? Number.MAX_SAFE_INTEGER, opts.limit ?? 50) as unknown as RawMessage[];
    return rows.reverse().map(toMessage);
  }

  /** Últimos mensajes entrantes sin leer, para enviar el acuse de lectura. */
  unreadIncomingIds(sessionId: string, chatJid: string, limit: number): Array<{ id: string; sender: string | null }> {
    return this.db.prepare(`
      SELECT id, sender FROM messages WHERE session_id = ? AND chat_jid = ? AND from_me = 0
      ORDER BY timestamp DESC LIMIT ?
    `).all(sessionId, chatJid, limit) as unknown as Array<{ id: string; sender: string | null }>;
  }
}

type RawMessage = Omit<MessageRow, 'fromMe'> & { fromMe: number };
const MESSAGE_SELECT = `SELECT id, chat_jid AS chatJid, from_me AS fromMe, sender, sender_name AS senderName, body, type, status, timestamp FROM messages`;
const toMessage = (row: RawMessage): MessageRow => ({ ...row, fromMe: Boolean(row.fromMe) });
