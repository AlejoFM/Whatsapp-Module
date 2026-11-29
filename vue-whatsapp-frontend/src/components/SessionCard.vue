<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChatBubbleLeftRightIcon, QrCodeIcon, TrashIcon, BoltIcon } from '@heroicons/vue/20/solid'
import type { Session } from '../api'
import { fullDate, prettyPhone } from '../format'

const props = defineProps<{ session: Session; busy?: boolean }>()
defineEmits<{ connect: [id: string]; disconnect: [id: string]; remove: [id: string]; open: [id: string] }>()

const confirming = ref(false)
const STATUS = {
  connected: { label: 'Conectada', badge: 'bg-brand-50 text-brand-800', dot: 'bg-brand-500' },
  connecting: { label: 'Conectando', badge: 'bg-amber-50 text-amber-800', dot: 'bg-amber-400 animate-pulse' },
  qr: { label: 'Esperando QR', badge: 'bg-amber-50 text-amber-800', dot: 'bg-amber-400 animate-pulse' },
  disconnected: { label: 'Desconectada', badge: 'bg-stone-100 text-stone-600', dot: 'bg-stone-400' }
} as const
const status = computed(() => STATUS[props.session.status])
const phone = computed(() => (props.session.phoneNumber?.match(/^\d+$/) ? prettyPhone(props.session.phoneNumber) : props.session.phoneNumber))
</script>

<template>
  <article class="panel flex animate-rise flex-col p-5 transition duration-200 hover:shadow-lift">
    <div class="flex items-start gap-3">
      <div
        class="avatar size-11 text-base"
        :class="session.status === 'connected' ? 'bg-brand-700 text-white' : 'bg-stone-100 text-stone-500'"
        aria-hidden="true"
      >
        {{ session.clientId.charAt(0).toUpperCase() }}
      </div>
      <div class="min-w-0 flex-1">
        <h3 class="truncate font-semibold tracking-tight text-stone-900">{{ session.clientId }}</h3>
        <p class="num truncate text-sm text-stone-500">{{ phone || 'Número sin vincular' }}</p>
      </div>
      <span class="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium" :class="status.badge">
        <span class="dot size-1.5" :class="status.dot"></span>
        {{ status.label }}
      </span>
    </div>

    <dl class="mt-5 grid grid-cols-2 gap-3 text-xs">
      <div>
        <dt class="text-stone-400">Creada</dt>
        <dd class="num mt-0.5 text-stone-700">{{ fullDate(session.createdAt) }}</dd>
      </div>
      <div>
        <dt class="text-stone-400">Última conexión</dt>
        <dd class="num mt-0.5 text-stone-700">{{ fullDate(session.lastSeen) }}</dd>
      </div>
    </dl>

    <div class="mt-5 flex items-center gap-2 border-t border-stone-100 pt-4">
      <template v-if="confirming">
        <p class="flex-1 text-sm text-stone-600">¿Desvincular y borrar el historial?</p>
        <button class="btn-ghost" @click="confirming = false">Cancelar</button>
        <button class="btn-danger" :disabled="busy" @click="$emit('remove', session.id)">Borrar</button>
      </template>

      <template v-else>
        <template v-if="session.status === 'connected'">
          <button class="btn-primary flex-1" @click="$emit('open', session.id)">
            <ChatBubbleLeftRightIcon class="size-4" aria-hidden="true" />
            Abrir chats
          </button>
          <button class="btn-ghost" :disabled="busy" title="Corta la conexión; se vuelve a conectar sin QR" @click="$emit('disconnect', session.id)">
            Pausar
          </button>
        </template>

        <button v-else-if="session.status === 'connecting'" class="btn-primary flex-1" disabled>
          <span class="spinner" aria-hidden="true"></span>
          Conectando
        </button>

        <button v-else class="btn-primary flex-1" :disabled="busy" @click="$emit('connect', session.id)">
          <span v-if="busy" class="spinner" aria-hidden="true"></span>
          <QrCodeIcon v-else-if="session.status === 'qr' || !session.lastSeen" class="size-4" aria-hidden="true" />
          <BoltIcon v-else class="size-4" aria-hidden="true" />
          {{ session.status === 'qr' ? 'Mostrar QR' : session.lastSeen ? 'Conectar' : 'Vincular con QR' }}
        </button>

        <button
          class="btn-icon hover:bg-red-50 hover:text-red-600"
          :disabled="busy || session.status === 'connecting'"
          aria-label="Desvincular y borrar sesión"
          title="Desvincular y borrar sesión"
          @click="confirming = true"
        >
          <TrashIcon class="size-4" />
        </button>
      </template>
    </div>
  </article>
</template>
