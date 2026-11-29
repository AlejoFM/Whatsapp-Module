<template>
  <article class="panel group flex flex-col p-5 transition duration-200 hover:shadow-lift animate-rise">
    <div class="flex items-start gap-3">
      <div
        class="avatar h-11 w-11 text-base"
        :class="session.isConnected ? 'bg-brand-700 text-white' : 'bg-stone-100 text-stone-500'"
        aria-hidden="true"
      >
        {{ initial }}
      </div>
      <div class="min-w-0 flex-1">
        <h3 class="truncate font-semibold tracking-tight text-stone-900">{{ session.clientId || 'Sin ID' }}</h3>
        <p class="num truncate text-sm text-stone-500">{{ session.phoneNumber || 'Número sin definir' }}</p>
      </div>
      <span
        class="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium"
        :class="session.isConnected ? 'bg-brand-50 text-brand-800' : 'bg-stone-100 text-stone-600'"
      >
        <span class="dot h-1.5 w-1.5" :class="session.isConnected ? 'bg-brand-500' : 'bg-stone-400'"></span>
        {{ session.isConnected ? 'Conectada' : 'Desconectada' }}
      </span>
    </div>

    <dl class="mt-5 grid grid-cols-2 gap-3 text-xs">
      <div>
        <dt class="text-stone-400">Creada</dt>
        <dd class="num mt-0.5 text-stone-700">{{ formatDate(session.createdAt) }}</dd>
      </div>
      <div>
        <dt class="text-stone-400">Última actividad</dt>
        <dd class="num mt-0.5 text-stone-700">{{ formatDate(session.lastSeen) }}</dd>
      </div>
    </dl>

    <div class="mt-5 flex items-center gap-2 border-t border-stone-100 pt-4">
      <template v-if="session.isConnected">
        <button class="btn-primary flex-1" @click="$emit('view-conversations', session.id)">
          <ChatBubbleLeftRightIcon class="h-4 w-4" aria-hidden="true" />
          Abrir chats
        </button>
        <button class="btn-ghost" @click="$emit('disconnect', session.id)">Desconectar</button>
      </template>

      <template v-else-if="confirmingDelete">
        <p class="flex-1 text-sm text-stone-600">¿Eliminar esta sesión?</p>
        <button class="btn-ghost" @click="confirmingDelete = false">Cancelar</button>
        <button class="btn bg-red-600 text-white hover:bg-red-700" :disabled="busy" @click="$emit('delete', session.id)">
          Eliminar
        </button>
      </template>

      <template v-else>
        <button class="btn-primary flex-1" :disabled="busy" @click="$emit('connect', session.id)">
          <span v-if="busy" class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true"></span>
          <QrCodeIcon v-else class="h-4 w-4" aria-hidden="true" />
          {{ busy ? 'Generando QR' : 'Vincular con QR' }}
        </button>
        <button class="btn-icon hover:bg-red-50 hover:text-red-600" :disabled="busy" aria-label="Eliminar sesión" title="Eliminar sesión" @click="confirmingDelete = true">
          <TrashIcon class="h-4 w-4" />
        </button>
      </template>
    </div>
  </article>
</template>

<script lang="ts">
import { defineComponent, computed, ref, PropType } from 'vue'
import { ChatBubbleLeftRightIcon, QrCodeIcon, TrashIcon } from '@heroicons/vue/20/solid'
import { WhatsAppSession } from '../types'

export default defineComponent({
  name: 'SessionCard',
  components: { ChatBubbleLeftRightIcon, QrCodeIcon, TrashIcon },
  props: {
    session: {
      type: Object as PropType<WhatsAppSession>,
      required: true
    },
    busy: {
      type: Boolean,
      default: false
    }
  },
  emits: ['connect', 'disconnect', 'delete', 'view-conversations'],
  setup(props) {
    const confirmingDelete = ref(false)
    const initial = computed(() => (props.session.clientId || '?').charAt(0).toUpperCase())

    const formatDate = (value: string | Date | null | undefined) => {
      if (!value) return '—'
      const date = new Date(value)
      if (isNaN(date.getTime())) return '—'
      return date.toLocaleString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    }

    return { confirmingDelete, initial, formatDate }
  }
})
</script>
