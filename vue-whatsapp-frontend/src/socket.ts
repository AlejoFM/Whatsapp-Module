import { io, type Socket } from 'socket.io-client'
import { ref } from 'vue'
import type { Chat, Message, Session } from './api'

export interface ServerEvents {
  session: (e: { session: Session }) => void
  chat: (e: { sessionId: string; chat: Chat }) => void
  'chats-synced': (e: { sessionId: string }) => void
  message: (e: { sessionId: string; message: Message; chat: Chat }) => void
  'message-status': (e: { sessionId: string; message: Message }) => void
}

/** Un solo socket para toda la app; en desarrollo Vite lo proxya al servicio Node. */
export const socket: Socket<ServerEvents> = io(import.meta.env.VITE_SOCKET_URL ?? '/', { transports: ['websocket', 'polling'] })

export const socketOnline = ref(socket.connected)
socket.on('connect', () => { socketOnline.value = true })
socket.on('disconnect', () => { socketOnline.value = false })
