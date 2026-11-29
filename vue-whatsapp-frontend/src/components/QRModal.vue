<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { XMarkIcon, CheckIcon, ArrowPathIcon } from '@heroicons/vue/20/solid'
import type { Session } from '../api'

defineProps<{ session: Session; retrying?: boolean }>()
defineEmits<{ close: []; retry: [] }>()

const closeButton = ref<HTMLButtonElement | null>(null)
onMounted(() => closeButton.value?.focus())
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-4 backdrop-blur-sm sm:items-center"
    role="dialog"
    aria-modal="true"
    aria-labelledby="qr-title"
    @click.self="$emit('close')"
    @keydown.esc="$emit('close')"
  >
    <div class="panel w-full max-w-3xl animate-rise overflow-hidden">
      <div class="grid sm:grid-cols-[1fr_auto]">
        <div class="flex flex-col p-6 sm:p-8">
          <div class="flex items-start justify-between gap-4">
            <div>
              <p class="text-xs font-medium text-stone-400">Vincular sesión</p>
              <h2 id="qr-title" class="mt-1 text-xl font-semibold tracking-tight text-stone-900">{{ session.clientId }}</h2>
            </div>
            <button ref="closeButton" class="btn-icon -mt-1 -mr-2" aria-label="Cerrar" @click="$emit('close')">
              <XMarkIcon class="size-5" />
            </button>
          </div>

          <ol class="mt-6 space-y-4 text-sm text-stone-600">
            <li class="flex gap-3">
              <span class="num flex size-6 shrink-0 items-center justify-center rounded-md bg-stone-100 text-xs font-semibold text-stone-700">1</span>
              <span class="pt-0.5">Abrí <strong class="font-medium text-stone-900">WhatsApp</strong> en el teléfono.</span>
            </li>
            <li class="flex gap-3">
              <span class="num flex size-6 shrink-0 items-center justify-center rounded-md bg-stone-100 text-xs font-semibold text-stone-700">2</span>
              <span class="pt-0.5">Andá a <strong class="font-medium text-stone-900">Configuración → Dispositivos vinculados</strong>.</span>
            </li>
            <li class="flex gap-3">
              <span class="num flex size-6 shrink-0 items-center justify-center rounded-md bg-stone-100 text-xs font-semibold text-stone-700">3</span>
              <span class="pt-0.5">Tocá <strong class="font-medium text-stone-900">Vincular un dispositivo</strong> y apuntá la cámara a este código.</span>
            </li>
          </ol>

          <p class="mt-auto pt-6 text-xs text-stone-400">El código se renueva solo cada pocos segundos. Esta ventana se cierra al completar la vinculación.</p>
        </div>

        <div class="flex items-center justify-center border-t border-stone-100 bg-stone-50 p-6 sm:border-t-0 sm:border-l sm:p-8">
          <div class="relative flex size-64 items-center justify-center rounded-xl bg-white p-3 ring-1 ring-stone-200" aria-live="polite">
            <img v-if="session.status === 'qr' && session.qr" :src="session.qr" alt="Código QR para vincular WhatsApp" class="size-full" />

            <div v-else-if="session.status === 'connected'" class="flex flex-col items-center gap-3 text-center">
              <span class="flex size-12 items-center justify-center rounded-full bg-brand-700 text-white">
                <CheckIcon class="size-6" aria-hidden="true" />
              </span>
              <p class="text-sm font-medium text-stone-900">Vinculada</p>
            </div>

            <div v-else-if="session.status === 'disconnected'" class="flex flex-col items-center gap-3 px-4 text-center">
              <p class="text-sm font-medium text-stone-900">El código venció</p>
              <p class="text-xs text-stone-500">Pasó un rato sin escanearlo.</p>
              <button class="btn-secondary" :disabled="retrying" @click="$emit('retry')">
                <ArrowPathIcon class="size-4" :class="{ 'animate-spin': retrying }" aria-hidden="true" />
                Generar otro
              </button>
            </div>

            <div v-else class="flex flex-col items-center gap-3 text-stone-500">
              <span class="spinner size-6" aria-hidden="true"></span>
              <p class="text-xs">{{ session.qr === null && session.lastSeen ? 'Terminando de vincular…' : 'Generando código…' }}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
