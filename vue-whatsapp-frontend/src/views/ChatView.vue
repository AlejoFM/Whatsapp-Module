<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowLeftIcon, MagnifyingGlassIcon, InboxIcon, ChatBubbleLeftRightIcon, PencilSquareIcon, UserGroupIcon } from '@heroicons/vue/20/solid'
import ConversationChat from '../components/ConversationChat.vue'
import { api, type Chat, type ChatFilter } from '../api'
import { socket, type ServerEvents } from '../socket'
import { useSessions } from '../stores/sessions'
import { chatTime, initials, phoneToJid, prettyPhone } from '../format'

const props = defineProps<{ sessionId: string }>()
const store = useSessions()
const session = computed(() => store.byId(props.sessionId))

const PAGE = 50
const chats = ref<Chat[]>([])
const total = ref(0)
const loading = ref(true)
const loadingMore = ref(false)
const error = ref<string | null>(null)
const filter = ref<ChatFilter>('all')
const search = ref('')
const selected = ref<Chat | null>(null)

const tabs: { key: ChatFilter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'contacts', label: 'Contactos' },
  { key: 'others', label: 'Otros' }
]

/** Si lo buscado parece un número y no está en la lista, se ofrece abrir un chat nuevo. */
const newChatJid = computed(() => {
  const jid = phoneToJid(search.value)
  return jid && !chats.value.some(c => c.jid === jid) ? jid : null
})

let requestId = 0
const load = async (append = false) => {
  const id = ++requestId
  append ? (loadingMore.value = true) : (loading.value = true)
  try {
    const page = await api.chats(props.sessionId, { filter: filter.value, search: search.value.trim(), limit: PAGE, offset: append ? chats.value.length : 0 })
    if (id !== requestId) return // llegó tarde una búsqueda vieja
    chats.value = append ? [...chats.value, ...page.items] : page.items
    total.value = page.total
    error.value = null
  } catch (e) {
    if (id === requestId) error.value = e instanceof Error ? e.message : 'No se pudieron cargar los chats.'
  } finally {
    if (id === requestId) loading.value = loadingMore.value = false
  }
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => load(), 250)
})
watch(filter, () => load())

const onScroll = (event: Event) => {
  const el = event.target as HTMLElement
  if (!loadingMore.value && chats.value.length < total.value && el.scrollTop + el.clientHeight > el.scrollHeight - 200) load(true)
}

const matchesFilter = (chat: Chat) =>
  filter.value === 'all' || (filter.value === 'contacts' ? chat.isContact : !chat.isContact && !chat.isGroup)

/** Inserta o actualiza un chat y lo reubica según su último mensaje. */
const placeChat = (chat: Chat) => {
  const rest = chats.value.filter(c => c.jid !== chat.jid)
  const existed = rest.length !== chats.value.length
  if (selected.value?.jid === chat.jid) selected.value = chat
  if (!matchesFilter(chat) || (search.value.trim() && !existed)) {
    chats.value = rest.length === chats.value.length ? chats.value : rest
    return
  }
  const index = rest.findIndex(c => (c.lastMessageAt ?? 0) < (chat.lastMessageAt ?? 0))
  rest.splice(index === -1 ? rest.length : index, 0, chat)
  chats.value = rest
  if (!existed) total.value += 1
}

const onMessage: ServerEvents['message'] = ({ sessionId, chat }) => { if (sessionId === props.sessionId) placeChat(chat) }
const onChat: ServerEvents['chat'] = ({ sessionId, chat }) => { if (sessionId === props.sessionId) placeChat(chat) }
let syncTimer: ReturnType<typeof setTimeout> | undefined
const onSynced: ServerEvents['chats-synced'] = ({ sessionId }) => {
  if (sessionId !== props.sessionId) return
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => load(), 800) // el historial llega en tandas
}

onMounted(() => {
  if (!store.loaded) store.load()
  load()
  socket.on('message', onMessage)
  socket.on('chat', onChat)
  socket.on('chats-synced', onSynced)
})
onUnmounted(() => {
  socket.off('message', onMessage)
  socket.off('chat', onChat)
  socket.off('chats-synced', onSynced)
  clearTimeout(searchTimer)
  clearTimeout(syncTimer)
})

const open = (chat: Chat) => { selected.value = chat }
const openNew = (jid: string) => {
  const digits = jid.split('@')[0] ?? ''
  selected.value = { jid, name: prettyPhone(digits), phone: digits, isGroup: false, isContact: false, unread: 0, lastMessage: null, lastMessageAt: null }
  search.value = ''
}
const reconnect = () => store.connect(props.sessionId)
const bannerText = computed(() => ({
  connecting: 'Conectando con WhatsApp…',
  qr: 'Falta escanear el QR para vincular esta sesión.',
  disconnected: 'La sesión está desconectada. Ves el historial guardado.',
  connected: ''
})[session.value?.status ?? 'disconnected'])
</script>

<template>
  <div class="mx-auto flex h-full max-w-[1440px] sm:gap-4 sm:p-4">
    <!-- Lista de chats -->
    <aside
      class="panel min-h-0 w-full flex-col overflow-hidden rounded-none sm:rounded-2xl md:w-[380px] md:shrink-0"
      :class="selected ? 'hidden md:flex' : 'flex'"
      aria-label="Chats"
    >
      <div class="shrink-0 space-y-4 border-b border-stone-100 p-4">
        <div class="flex items-center gap-2">
          <RouterLink :to="{ name: 'Sessions' }" class="btn-icon -ml-1" aria-label="Volver a sesiones" title="Volver a sesiones">
            <ArrowLeftIcon class="size-4" />
          </RouterLink>
          <div class="min-w-0 flex-1">
            <h1 class="truncate font-semibold tracking-tight text-stone-900">{{ session?.clientId ?? 'Sesión' }}</h1>
            <p class="num flex items-center gap-1.5 truncate text-xs text-stone-500">
              <span class="dot size-1.5" :class="session?.status === 'connected' ? 'bg-brand-500' : 'bg-stone-300'"></span>
              {{ session?.phoneNumber ? prettyPhone(session.phoneNumber) : 'Sin número' }}
            </p>
          </div>
        </div>

        <div class="relative">
          <MagnifyingGlassIcon class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input v-model="search" type="search" placeholder="Buscar o escribir un número" aria-label="Buscar chats" class="field bg-stone-50 pl-9" />
        </div>

        <div class="grid grid-cols-3 gap-1 rounded-lg bg-stone-100 p-1 text-xs font-medium" role="tablist" aria-label="Filtrar chats">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            role="tab"
            :aria-selected="filter === tab.key"
            class="rounded-md px-2 py-1.5 transition duration-200"
            :class="filter === tab.key ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500 hover:text-stone-800'"
            @click="filter = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>

      <div v-if="session && session.status !== 'connected'" class="mx-4 mt-3 flex items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <p class="flex-1">{{ bannerText }}</p>
        <button v-if="session.status === 'disconnected'" class="font-medium underline underline-offset-2 hover:text-amber-700" @click="reconnect">Conectar</button>
        <RouterLink v-else-if="session.status === 'qr'" :to="{ name: 'Sessions' }" class="font-medium underline underline-offset-2 hover:text-amber-700">Ver QR</RouterLink>
      </div>

      <button v-if="newChatJid" class="conv-row mx-2 mt-2 w-auto bg-brand-50/60" @click="openNew(newChatJid)">
        <span class="avatar size-10 bg-brand-700 text-white" aria-hidden="true"><PencilSquareIcon class="size-4" /></span>
        <span class="min-w-0">
          <span class="block font-medium text-stone-900">Escribir a {{ prettyPhone(newChatJid.split('@')[0] ?? '') }}</span>
          <span class="block text-xs text-stone-500">Nuevo chat</span>
        </span>
      </button>

      <div v-if="loading && !chats.length" class="space-y-3 p-4" aria-busy="true">
        <div v-for="n in 7" :key="n" class="flex items-center gap-3">
          <div class="size-10 animate-pulse rounded-xl bg-stone-100"></div>
          <div class="flex-1 space-y-2">
            <div class="h-3 w-1/2 animate-pulse rounded bg-stone-100"></div>
            <div class="h-3 w-3/4 animate-pulse rounded bg-stone-100"></div>
          </div>
        </div>
      </div>

      <div v-else-if="error" class="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
        <p class="text-sm text-stone-600">{{ error }}</p>
        <button class="btn-secondary" @click="load()">Reintentar</button>
      </div>

      <ul v-else-if="chats.length" class="min-h-0 flex-1 overflow-y-auto p-2" @scroll.passive="onScroll">
        <li v-for="chat in chats" :key="chat.jid">
          <button class="conv-row" :class="{ 'bg-stone-100': selected?.jid === chat.jid }" :aria-current="selected?.jid === chat.jid" @click="open(chat)">
            <span class="avatar size-10 text-sm" :class="chat.isContact ? 'bg-brand-50 text-brand-800' : 'bg-stone-100 text-stone-600'" aria-hidden="true">
              <UserGroupIcon v-if="chat.isGroup" class="size-4" />
              <template v-else>{{ initials(chat.name) }}</template>
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-baseline justify-between gap-2">
                <span class="truncate font-medium text-stone-900">{{ chat.name }}</span>
                <span class="num shrink-0 text-[11px]" :class="chat.unread ? 'font-semibold text-brand-700' : 'text-stone-400'">{{ chatTime(chat.lastMessageAt) }}</span>
              </span>
              <span class="mt-0.5 flex items-center justify-between gap-2">
                <span class="truncate text-sm text-stone-500">{{ chat.lastMessage ?? (chat.phone ? prettyPhone(chat.phone) : '') }}</span>
                <span v-if="chat.unread" class="num shrink-0 rounded-full bg-brand-700 px-1.5 text-[11px] leading-5 font-semibold text-white" :aria-label="`${chat.unread} sin leer`">{{ chat.unread }}</span>
              </span>
            </span>
          </button>
        </li>
        <li v-if="loadingMore" class="py-3 text-center text-xs text-stone-400">Cargando más…</li>
      </ul>

      <div v-else-if="!newChatJid" class="flex flex-1 flex-col items-center justify-center gap-3 px-8 py-12 text-center">
        <InboxIcon class="size-8 text-stone-300" aria-hidden="true" />
        <p class="text-sm text-stone-500">
          <template v-if="search">Nada coincide con "{{ search }}".</template>
          <template v-else-if="session?.status === 'connected'">Todavía no llegó el historial. Los chats aparecen acá a medida que WhatsApp los sincroniza.</template>
          <template v-else>No hay chats guardados para esta sesión.</template>
        </p>
      </div>
    </aside>

    <!-- Conversación -->
    <section
      class="panel min-h-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-2xl"
      :class="selected ? 'flex' : 'hidden md:flex'"
      aria-label="Conversación"
    >
      <ConversationChat
        v-if="selected"
        :key="selected.jid"
        :session-id="sessionId"
        :chat="selected"
        :can-send="session?.status === 'connected'"
        @back="selected = null"
        @read="placeChat"
      />
      <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 bg-stone-50/60 px-8 text-center">
        <span class="flex size-14 items-center justify-center rounded-2xl bg-white text-stone-400 shadow-soft ring-1 ring-stone-900/5">
          <ChatBubbleLeftRightIcon class="size-6" aria-hidden="true" />
        </span>
        <p class="font-medium text-stone-700">Elegí un chat</p>
        <p class="max-w-xs text-sm text-stone-500">Los mensajes nuevos llegan en tiempo real. Para escribirle a alguien nuevo, tipeá su número en el buscador.</p>
      </div>
    </section>
  </div>
</template>
