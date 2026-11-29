export type SessionStatus = 'disconnected' | 'connecting' | 'qr' | 'connected'

export interface Session {
  id: string
  clientId: string
  phoneNumber: string | null
  status: SessionStatus
  qr: string | null
  createdAt: number
  lastSeen: number | null
}

export interface Chat {
  jid: string
  name: string
  phone: string | null
  isGroup: boolean
  isContact: boolean
  unread: number
  lastMessage: string | null
  lastMessageAt: number | null
}

export interface Message {
  id: string
  chatJid: string
  fromMe: boolean
  sender: string | null
  senderName: string | null
  body: string
  type: string
  /** 0 entrante · 1 pendiente · 2 enviado · 3 entregado · 4 leído · 5 reproducido */
  status: number
  timestamp: number
}

export type ChatFilter = 'all' | 'contacts' | 'others'

const BASE = `${import.meta.env.VITE_API_URL ?? '/api'}/whatsapp`
const TOKEN = import.meta.env.VITE_API_TOKEN as string | undefined

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {})
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    })
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor.')
  }
  const payload = await response.json().catch(() => null) as { data?: T; message?: string } | null
  if (!response.ok) throw new ApiError(response.status, payload?.message ?? `Error ${response.status}`)
  return payload?.data as T
}

const q = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value))
  const s = search.toString()
  return s ? `?${s}` : ''
}
const enc = encodeURIComponent

export const api = {
  sessions: () => request<Session[]>('GET', '/sessions'),
  session: (id: string) => request<Session>('GET', `/sessions/${id}`),
  createSession: (clientId: string, phoneNumber?: string) => request<Session>('POST', '/sessions', { clientId, phoneNumber }),
  connect: (id: string) => request<Session>('POST', `/sessions/${id}/connect`, {}),
  disconnect: (id: string) => request<Session>('POST', `/sessions/${id}/disconnect`, {}),
  removeSession: (id: string) => request<null>('DELETE', `/sessions/${id}`),

  chats: (id: string, params: { filter?: ChatFilter; search?: string; limit?: number; offset?: number }) =>
    request<{ items: Chat[]; total: number }>('GET', `/sessions/${id}/chats${q(params)}`),
  messages: (id: string, jid: string, params: { limit?: number; before?: number } = {}) =>
    request<Message[]>('GET', `/sessions/${id}/chats/${enc(jid)}/messages${q(params)}`),
  markRead: (id: string, jid: string) => request<Chat | null>('POST', `/sessions/${id}/chats/${enc(jid)}/read`, {}),
  send: (id: string, to: string, body: string) => request<Message>('POST', `/sessions/${id}/messages`, { to, body })
}
