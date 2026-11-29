<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { ArrowLeftIcon, ArrowPathIcon, PaperAirplaneIcon, ClockIcon, ExclamationCircleIcon, UserGroupIcon } from '@heroicons/vue/20/solid'
import { api, type Chat, type Message } from '../api'
import { socket, type ServerEvents } from '../socket'
import { dayLabel, initials, messageTime, prettyPhone, sameDay } from '../format'

const props = defineProps<{ sessionId: string; chat: Chat; canSend: boolean }>()
const emit = defineEmits<{ back: []; read: [chat: Chat] }>()

const PAGE = 50
const FAILED = -1
const messages = ref<Message[]>([])
const loading = ref(true)
const loadingOlder = ref(false)
const hasOlder = ref(false)
const error = ref<string | null>(null)
const draft = ref('')
const scroller = ref<HTMLElement | null>(null)
const composer = ref<HTMLTextAreaElement | null>(null)

const subtitle = computed(() => {
  if (props.chat.isGroup) return 'Grupo'
  const phone = props.chat.phone ? prettyPhone(props.chat.phone) : ''
  return props.chat.isContact ? phone : `${phone} · fuera de la agenda`
})

const nearBottom = () => {
  const el = scroller.value
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120
}
const scrollToBottom = () => nextTick(() => { if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight })

const markRead = async () => {
  if (!props.chat.unread) return
  const updated = await api.markRead(props.sessionId, props.chat.jid).catch(() => null)
  if (updated) emit('read', updated)
}

const load = async () => {
  loading.value = true
  error.value = null
  try {
    messages.value = await api.messages(props.sessionId, props.chat.jid, { limit: PAGE })
    hasOlder.value = messages.value.length === PAGE
    scrollToBottom()
    markRead()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudieron cargar los mensajes.'
  } finally {
    loading.value = false
  }
}

const loadOlder = async () => {
  const first = messages.value[0]
  if (!first || loadingOlder.value) return
  loadingOlder.value = true
  const el = scroller.value
  const previousHeight = el?.scrollHeight ?? 0
  try {
    const older = await api.messages(props.sessionId, props.chat.jid, { limit: PAGE, before: first.timestamp })
    hasOlder.value = older.length === PAGE
    messages.value = [...older, ...messages.value]
    await nextTick()
    if (el) el.scrollTop += el.scrollHeight - previousHeight // mantener el punto de lectura
  } finally {
    loadingOlder.value = false
  }
}

const upsertMessage = (message: Message) => {
  const index = messages.value.findIndex(m => m.id === message.id)
  if (index === -1) messages.value.push(message)
  else messages.value[index] = { ...messages.value[index], ...message }
}

const onMessage: ServerEvents['message'] = ({ sessionId, message }) => {
  if (sessionId !== props.sessionId || message.chatJid !== props.chat.jid) return
  const stick = nearBottom() || message.fromMe
  upsertMessage(message)
  if (stick) scrollToBottom()
  if (!message.fromMe && document.visibilityState === 'visible') {
    api.markRead(props.sessionId, props.chat.jid).then(chat => chat && emit('read', chat), () => undefined)
  }
}
const onStatus: ServerEvents['message-status'] = ({ sessionId, message }) => {
  if (sessionId === props.sessionId && message.chatJid === props.chat.jid) upsertMessage(message)
}

onMounted(() => {
  load()
  socket.on('message', onMessage)
  socket.on('message-status', onStatus)
  composer.value?.focus()
})
onUnmounted(() => {
  socket.off('message', onMessage)
  socket.off('message-status', onStatus)
})

/** Envío optimista: la burbuja aparece al instante y se confirma (o marca error) cuando responde el servidor. */
const deliver = async (temp: Message) => {
  try {
    const sent = await api.send(props.sessionId, props.chat.jid, temp.body)
    messages.value = messages.value.filter(m => m.id !== temp.id && m.id !== sent.id)
    messages.value.push(sent)
  } catch {
    upsertMessage({ ...temp, status: FAILED })
  }
}

const send = () => {
  const body = draft.value.trim()
  if (!body || !props.canSend) return
  draft.value = ''
  const temp: Message = {
    id: `local-${crypto.randomUUID()}`,
    chatJid: props.chat.jid,
    fromMe: true,
    sender: null,
    senderName: null,
    body,
    type: 'text',
    status: 1,
    timestamp: Date.now()
  }
  messages.value.push(temp)
  scrollToBottom()
  deliver(temp)
}

const retry = (message: Message) => {
  upsertMessage({ ...message, status: 1 })
  deliver(message)
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <header class="flex shrink-0 items-center gap-3 border-b border-stone-100 px-4 py-3">
      <button class="btn-icon -ml-1" aria-label="Volver a la lista" title="Volver a la lista" @click="emit('back')">
        <ArrowLeftIcon class="size-4" />
      </button>
      <div class="avatar size-10 text-sm" :class="chat.isContact ? 'bg-brand-50 text-brand-800' : 'bg-stone-100 text-stone-600'" aria-hidden="true">
        <UserGroupIcon v-if="chat.isGroup" class="size-4" />
        <template v-else>{{ initials(chat.name) }}</template>
      </div>
      <div class="min-w-0 flex-1">
        <h2 class="truncate font-semibold tracking-tight text-stone-900">{{ chat.name }}</h2>
        <p class="num truncate text-xs text-stone-500">{{ subtitle }}</p>
      </div>
    </header>

    <div ref="scroller" class="chat-canvas min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8" aria-live="polite">
      <div v-if="loading" class="mx-auto max-w-3xl space-y-3" aria-busy="true">
        <div v-for="n in 6" :key="n" class="flex" :class="n % 2 ? 'justify-start' : 'justify-end'">
          <div class="h-10 animate-pulse rounded-2xl bg-stone-200/70" :class="n % 3 ? 'w-48' : 'w-64'"></div>
        </div>
      </div>

      <div v-else-if="error" class="flex h-full flex-col items-center justify-center gap-3 text-center">
        <p class="text-sm text-stone-600">{{ error }}</p>
        <button class="btn-secondary" @click="load">Reintentar</button>
      </div>

      <div v-else-if="!messages.length" class="flex h-full flex-col items-center justify-center gap-1 text-center">
        <p class="text-sm font-medium text-stone-700">Sin mensajes guardados</p>
        <p class="text-sm text-stone-500">{{ canSend ? 'Escribí abajo para empezar la conversación.' : 'Conectá la sesión para escribir.' }}</p>
      </div>

      <ol v-else class="mx-auto max-w-3xl space-y-1.5">
        <li v-if="hasOlder" class="pb-3 text-center">
          <button class="btn-ghost text-xs" :disabled="loadingOlder" @click="loadOlder">
            <ArrowPathIcon class="size-3.5" :class="{ 'animate-spin': loadingOlder }" aria-hidden="true" />
            {{ loadingOlder ? 'Cargando' : 'Ver mensajes anteriores' }}
          </button>
        </li>

        <template v-for="(message, i) in messages" :key="message.id">
          <li v-if="i === 0 || !sameDay(messages[i - 1]!.timestamp, message.timestamp)" class="flex justify-center py-3">
            <span class="rounded-md bg-white/90 px-2.5 py-1 text-[11px] font-medium text-stone-500 shadow-xs ring-1 ring-stone-900/5">{{ dayLabel(message.timestamp) }}</span>
          </li>
          <li class="flex" :class="message.fromMe ? 'justify-end' : 'justify-start'">
            <div
              class="max-w-[78%] px-3.5 py-2 text-[14px] leading-relaxed shadow-xs"
              :class="message.fromMe
                ? message.status === FAILED ? 'rounded-2xl rounded-br-md bg-red-50 text-red-900 ring-1 ring-red-200' : 'rounded-2xl rounded-br-md bg-brand-700 text-white'
                : 'rounded-2xl rounded-bl-md bg-white text-stone-900 ring-1 ring-stone-900/5'"
            >
              <p v-if="chat.isGroup && !message.fromMe && message.senderName" class="mb-0.5 text-xs font-semibold text-brand-700">{{ message.senderName }}</p>
              <p class="break-words whitespace-pre-wrap" :class="{ 'italic opacity-80': message.type !== 'text' }">{{ message.body }}</p>
              <p class="num mt-0.5 flex items-center justify-end gap-1 text-[11px]" :class="message.fromMe && message.status !== FAILED ? 'text-white/70' : 'text-stone-400'">
                <template v-if="message.status === FAILED">
                  <ExclamationCircleIcon class="size-3.5 text-red-600" aria-hidden="true" />
                  <span class="text-red-700">No se envió</span>
                  <button class="font-medium text-red-700 underline underline-offset-2" @click="retry(message)">Reintentar</button>
                </template>
                <template v-else>
                  {{ messageTime(message.timestamp) }}
                  <template v-if="message.fromMe">
                    <ClockIcon v-if="message.status <= 1" class="size-3" aria-label="Enviando" />
                    <span v-else :class="{ 'text-sky-200': message.status >= 4 }" :aria-label="message.status >= 4 ? 'Leído' : message.status === 3 ? 'Entregado' : 'Enviado'">{{ message.status >= 3 ? '✓✓' : '✓' }}</span>
                  </template>
                </template>
              </p>
            </div>
          </li>
        </template>
      </ol>
    </div>

    <form class="flex shrink-0 items-end gap-2 border-t border-stone-100 bg-white p-3" @submit.prevent="send">
      <label for="composer" class="sr-only">Mensaje</label>
      <textarea
        id="composer"
        ref="composer"
        v-model="draft"
        rows="1"
        maxlength="4096"
        :disabled="!canSend"
        :placeholder="canSend ? 'Escribí un mensaje · Shift+Enter para salto de línea' : 'La sesión no está conectada'"
        class="field max-h-40 min-h-10 resize-none bg-stone-50 py-2.5 [field-sizing:content] disabled:opacity-60"
        @keydown.enter.exact.prevent="send"
      ></textarea>
      <button type="submit" class="btn-primary size-10 shrink-0 p-0" :disabled="!draft.trim() || !canSend" aria-label="Enviar mensaje">
        <PaperAirplaneIcon class="size-4" aria-hidden="true" />
      </button>
    </form>
  </div>
</template>

<style scoped>
.chat-canvas {
  background-color: var(--color-stone-50);
  background-image: radial-gradient(var(--color-stone-200) 1px, transparent 1px);
  background-size: 18px 18px;
}
</style>
