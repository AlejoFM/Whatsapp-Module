<template>
  <div id="app" class="flex h-[100dvh] flex-col">
    <a href="#main" class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 btn-secondary">
      Saltar al contenido
    </a>

    <header class="shrink-0 border-b border-stone-200/80 bg-stone-50/80 backdrop-blur">
      <div class="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        <router-link :to="{ name: 'Sessions' }" class="flex items-center gap-2.5 rounded-lg">
          <span class="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white">
            <ChatBubbleOvalLeftIcon class="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <span class="text-[15px] font-semibold tracking-tight text-stone-900">WhatsApp Manager</span>
        </router-link>

        <div class="flex items-center gap-4 text-sm">
          <span class="hidden items-center gap-2 text-stone-500 sm:flex" :title="socketOnline ? 'Tiempo real conectado' : 'Tiempo real desconectado'">
            <span class="dot" :class="socketOnline ? 'bg-brand-500' : 'bg-stone-300'"></span>
            {{ socketOnline ? 'En vivo' : 'Sin conexión en vivo' }}
          </span>
          <span class="rounded-md bg-white px-2.5 py-1 text-stone-600 ring-1 ring-inset ring-stone-200">
            <span class="num font-semibold text-stone-900">{{ activeSessionsCount }}</span>
            {{ activeSessionsCount === 1 ? 'sesión activa' : 'sesiones activas' }}
          </span>
        </div>
      </div>
    </header>

    <main id="main" class="min-h-0 flex-1 overflow-y-auto">
      <router-view />
    </main>
  </div>
</template>

<script lang="ts">
import { defineComponent, computed, ref, onMounted, onUnmounted } from 'vue'
import { useStore } from 'vuex'
import { ChatBubbleOvalLeftIcon } from '@heroicons/vue/24/solid'
import { WhatsAppSession } from './types'
import { socketService } from './services/socketService'

export default defineComponent({
  name: 'App',
  components: { ChatBubbleOvalLeftIcon },
  setup() {
    const store = useStore()
    const activeSessionsCount = computed(() =>
      store.state.whatsapp.sessions.filter((s: WhatsAppSession) => s.isConnected).length
    )

    // ponytail: polling barato del estado del socket; pasar a eventos connect/disconnect si hace falta.
    const socketOnline = ref(socketService.isConnected())
    let timer: number | undefined
    onMounted(() => {
      timer = window.setInterval(() => { socketOnline.value = socketService.isConnected() }, 2000)
    })
    onUnmounted(() => window.clearInterval(timer))

    return { activeSessionsCount, socketOnline }
  }
})
</script>
