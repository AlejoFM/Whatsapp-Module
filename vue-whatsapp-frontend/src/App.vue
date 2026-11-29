<script setup lang="ts">
import { onMounted } from 'vue'
import { ChatBubbleOvalLeftIcon } from '@heroicons/vue/24/solid'
import { useSessions } from './stores/sessions'
import { socketOnline } from './socket'

const sessions = useSessions()
onMounted(() => sessions.load())
</script>

<template>
  <div class="flex h-dvh flex-col">
    <a href="#main" class="btn-secondary sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-4 focus:z-50">
      Saltar al contenido
    </a>

    <header class="shrink-0 border-b border-stone-200/80 bg-stone-50/80 backdrop-blur">
      <div class="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        <RouterLink :to="{ name: 'Sessions' }" class="flex items-center gap-2.5 rounded-lg">
          <span class="flex size-8 items-center justify-center rounded-lg bg-brand-700 text-white">
            <ChatBubbleOvalLeftIcon class="size-[18px]" aria-hidden="true" />
          </span>
          <span class="text-[15px] font-semibold tracking-tight text-stone-900">WhatsApp Manager</span>
        </RouterLink>

        <div class="flex items-center gap-4 text-sm">
          <span class="hidden items-center gap-2 text-stone-500 sm:flex" role="status">
            <span class="dot" :class="socketOnline ? 'bg-brand-500' : 'bg-amber-400 animate-pulse'"></span>
            {{ socketOnline ? 'En vivo' : 'Reconectando…' }}
          </span>
          <span class="rounded-md bg-white px-2.5 py-1 text-stone-600 ring-1 ring-stone-200 ring-inset">
            <span class="num font-semibold text-stone-900">{{ sessions.connectedCount }}</span>
            {{ sessions.connectedCount === 1 ? 'sesión activa' : 'sesiones activas' }}
          </span>
        </div>
      </div>
    </header>

    <main id="main" class="min-h-0 flex-1 overflow-y-auto">
      <RouterView />
    </main>
  </div>
</template>
