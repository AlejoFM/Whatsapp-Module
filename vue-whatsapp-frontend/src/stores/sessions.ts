import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, type Session } from '../api'
import { socket } from '../socket'

/** Sesiones: las usan el header, la lista y el chat, por eso es el único estado global. */
export const useSessions = defineStore('sessions', () => {
  const sessions = ref<Session[]>([])
  const loaded = ref(false)
  const error = ref<string | null>(null)

  const byId = (id: string) => sessions.value.find(s => s.id === id)
  const connectedCount = computed(() => sessions.value.filter(s => s.status === 'connected').length)

  const upsert = (session: Session) => {
    const index = sessions.value.findIndex(s => s.id === session.id)
    if (index === -1) sessions.value.push(session)
    else sessions.value[index] = session
  }

  /** Corre una acción y deja el mensaje de error visible en vez de tirarlo a la consola. */
  const run = async <T>(action: () => Promise<T>): Promise<T | undefined> => {
    error.value = null
    try {
      return await action()
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Algo salió mal.'
      return undefined
    }
  }

  const load = () => run(async () => {
    sessions.value = await api.sessions()
    loaded.value = true
  })

  const create = (clientId: string, phoneNumber?: string) => run(async () => {
    const session = await api.createSession(clientId, phoneNumber)
    upsert(session)
    return session
  })

  const connect = (id: string) => run(async () => {
    const session = await api.connect(id)
    upsert(session)
    return session
  })

  const disconnect = (id: string) => run(async () => upsert(await api.disconnect(id)))

  const remove = (id: string) => run(async () => {
    await api.removeSession(id)
    sessions.value = sessions.value.filter(s => s.id !== id)
  })

  socket.on('session', ({ session }) => upsert(session))
  socket.on('connect', () => { if (loaded.value) load() }) // resincroniza tras un corte

  return { sessions, loaded, error, byId, connectedCount, load, create, connect, disconnect, remove }
})
