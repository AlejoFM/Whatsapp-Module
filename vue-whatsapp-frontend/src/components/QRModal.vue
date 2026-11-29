<template>
  <div
    class="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-4 backdrop-blur-sm sm:items-center"
    role="dialog"
    aria-modal="true"
    aria-labelledby="qr-title"
    @click.self="$emit('close')"
    @keydown.esc="$emit('close')"
  >
    <div class="panel w-full max-w-3xl overflow-hidden animate-rise">
      <div class="grid sm:grid-cols-[1fr_auto]">
        <div class="flex flex-col p-6 sm:p-8">
          <div class="flex items-start justify-between gap-4">
            <div>
              <p class="text-xs font-medium text-stone-400">Vincular sesión</p>
              <h2 id="qr-title" class="mt-1 text-xl font-semibold tracking-tight text-stone-900">{{ session?.clientId }}</h2>
            </div>
            <button ref="closeButton" class="btn-icon -mr-2 -mt-1" aria-label="Cerrar" @click="$emit('close')">
              <XMarkIcon class="h-5 w-5" />
            </button>
          </div>

          <ol class="mt-6 space-y-4 text-sm text-stone-600">
            <li v-for="(step, i) in steps" :key="i" class="flex gap-3">
              <span class="num flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-stone-100 text-xs font-semibold text-stone-700">{{ i + 1 }}</span>
              <span class="pt-0.5" v-html="step"></span>
            </li>
          </ol>

          <p class="mt-auto pt-6 text-xs text-stone-400">El código se renueva solo. Esta ventana se cierra al completar la vinculación.</p>
        </div>

        <div class="flex items-center justify-center border-t border-stone-100 bg-stone-50 p-6 sm:border-l sm:border-t-0 sm:p-8">
          <div class="relative flex h-64 w-64 items-center justify-center rounded-xl bg-white p-3 ring-1 ring-stone-200">
            <img v-if="qrCode && !isConnecting" :src="qrCode" alt="Código QR para vincular WhatsApp" class="h-full w-full" />
            <div v-else-if="isConnecting" class="flex flex-col items-center gap-3 text-center">
              <span class="flex h-12 w-12 items-center justify-center rounded-full bg-brand-700 text-white">
                <CheckIcon class="h-6 w-6" aria-hidden="true" />
              </span>
              <p class="text-sm font-medium text-stone-900">QR escaneado</p>
              <p class="text-xs text-stone-500">Terminando de vincular…</p>
            </div>
            <div v-else class="h-full w-full animate-pulse rounded-lg bg-stone-100" aria-label="Generando QR"></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, onMounted } from 'vue'
import { XMarkIcon, CheckIcon } from '@heroicons/vue/20/solid'

export default defineComponent({
  name: 'QRModal',
  components: { XMarkIcon, CheckIcon },
  props: {
    qrCode: { type: String, required: true },
    session: { type: Object, default: null },
    isConnecting: { type: Boolean, default: false }
  },
  emits: ['close'],
  setup() {
    const closeButton = ref<HTMLButtonElement | null>(null)
    onMounted(() => closeButton.value?.focus())
    const steps = [
      'Abrí <strong class="font-medium text-stone-900">WhatsApp</strong> en el teléfono.',
      'Andá a <strong class="font-medium text-stone-900">Configuración → Dispositivos vinculados</strong>.',
      'Tocá <strong class="font-medium text-stone-900">Vincular un dispositivo</strong> y apuntá la cámara a este código.'
    ]
    return { closeButton, steps }
  }
})
</script>
