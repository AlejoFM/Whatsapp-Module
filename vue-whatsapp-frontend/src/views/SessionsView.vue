<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { PlusIcon, XMarkIcon, CheckCircleIcon, ExclamationTriangleIcon, DevicePhoneMobileIcon } from '@heroicons/vue/20/solid'
import SessionCard from '../components/SessionCard.vue'
import QRModal from '../components/QRModal.vue'
import { useSessions } from '../stores/sessions'

const store = useSessions()
const router = useRouter()

const form = ref({ clientId: '' })
const creating = ref(false)
const busyId = ref<string | null>(null)
const qrSessionId = ref<string | null>(null)
const notice = ref('')

const connected = computed(() => store.sessions.filter(s => s.status === 'connected'))
const others = computed(() => store.sessions.filter(s => s.status !== 'connected'))
const qrSession = computed(() => (qrSessionId.value ? store.byId(qrSessionId.value) : undefined))

const notify = (message: string) => {
  notice.value = message
  setTimeout(() => { if (notice.value === message) notice.value = '' }, 5000)
}

// El modal se cierra solo cuando el socket avisa que la sesión quedó conectada.
watch(() => qrSession.value?.status, status => {
  if (status !== 'connected' || !qrSession.value) return
  notify(`Sesión ${qrSession.value.clientId} vinculada.`)
  setTimeout(() => { qrSessionId.value = null }, 1200)
})

const create = async () => {
  creating.value = true
  const session = await store.create(form.value.clientId.trim())
  creating.value = false
  if (session) form.value = { clientId: '' }
}

const withBusy = async (id: string, action: () => Promise<unknown>) => {
  busyId.value = id
  await action()
  busyId.value = null
}

const connect = (id: string) => withBusy(id, async () => {
  const session = await store.connect(id)
  if (session && session.status !== 'connected') qrSessionId.value = id
  else if (session) notify(`Sesión ${session.clientId} conectada.`)
})
</script>

<template>
  <div class="mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
    <header class="mb-8 flex flex-col gap-6 lg:mb-10 lg:flex-row lg:items-end lg:justify-between">
      <div class="max-w-xl">
        <h1 class="text-3xl font-semibold tracking-tight text-balance text-stone-900 sm:text-4xl">Sesiones</h1>
        <p class="mt-2 text-[15px] leading-relaxed text-stone-500">
          Cada sesión es una cuenta de WhatsApp vinculada. Creala, escaneá el QR desde el teléfono y respondé desde acá. Las sesiones vinculadas se reconectan solas.
        </p>
      </div>

      <form class="panel flex w-full flex-col gap-3 p-3 sm:flex-row sm:items-end lg:w-auto" aria-label="Nueva sesión" @submit.prevent="create">
        <div class="sm:w-64">
          <label for="clientId" class="label">ID de cliente <span class="font-normal text-stone-400">· el número se detecta al vincular</span></label>
          <input
            id="clientId"
            v-model="form.clientId"
            type="text"
            required
            maxlength="64"
            pattern="[A-Za-z0-9_\-]+"
            title="Letras, números, guiones o guion bajo"
            autocomplete="off"
            class="field"
            placeholder="ventas-norte"
          />
        </div>
        <button type="submit" :disabled="creating || !form.clientId.trim()" class="btn-primary h-9 shrink-0">
          <span v-if="creating" class="spinner" aria-hidden="true"></span>
          <PlusIcon v-else class="size-4" aria-hidden="true" />
          {{ creating ? 'Creando' : 'Crear sesión' }}
        </button>
      </form>
    </header>

    <div class="mb-6 space-y-3 empty:hidden" aria-live="polite">
      <div v-if="store.error" class="flex animate-rise items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200 ring-inset">
        <ExclamationTriangleIcon class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p class="flex-1">{{ store.error }}</p>
        <button class="text-red-700 hover:text-red-900" aria-label="Cerrar aviso" @click="store.error = null"><XMarkIcon class="size-4" /></button>
      </div>
      <div v-if="notice" class="flex animate-rise items-center gap-3 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900 ring-1 ring-brand-200 ring-inset">
        <CheckCircleIcon class="size-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p class="flex-1">{{ notice }}</p>
        <button class="text-brand-700 hover:text-brand-900" aria-label="Cerrar aviso" @click="notice = ''"><XMarkIcon class="size-4" /></button>
      </div>
    </div>

    <div v-if="!store.loaded && !store.error" class="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
      <div v-for="n in 3" :key="n" class="panel h-44 animate-pulse bg-stone-50"></div>
    </div>

    <section v-else-if="store.loaded && store.sessions.length === 0" class="panel flex flex-col items-start gap-4 px-6 py-12 sm:flex-row sm:items-center sm:px-10">
      <span class="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
        <DevicePhoneMobileIcon class="size-6" aria-hidden="true" />
      </span>
      <div>
        <h2 class="text-base font-semibold text-stone-900">Todavía no hay sesiones</h2>
        <p class="mt-1 max-w-md text-sm text-stone-500">
          Escribí un ID de cliente arriba y tocá <span class="font-medium text-stone-700">Crear sesión</span>. Después vas a poder vincularla con un QR.
        </p>
      </div>
    </section>

    <div v-else class="space-y-10">
      <section v-if="connected.length" aria-labelledby="connected-heading">
        <h2 id="connected-heading" class="mb-3 flex items-center gap-2 text-sm font-medium text-stone-500">
          <span class="dot bg-brand-500"></span> Conectadas <span class="num text-stone-400">{{ connected.length }}</span>
        </h2>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SessionCard
            v-for="session in connected"
            :key="session.id"
            :session="session"
            :busy="busyId === session.id"
            @open="id => router.push({ name: 'Chat', params: { sessionId: id } })"
            @disconnect="id => withBusy(id, () => store.disconnect(id))"
            @remove="id => withBusy(id, () => store.remove(id))"
          />
        </div>
      </section>

      <section v-if="others.length" aria-labelledby="others-heading">
        <h2 id="others-heading" class="mb-3 flex items-center gap-2 text-sm font-medium text-stone-500">
          <span class="dot bg-stone-300"></span> Sin conexión <span class="num text-stone-400">{{ others.length }}</span>
        </h2>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SessionCard
            v-for="session in others"
            :key="session.id"
            :session="session"
            :busy="busyId === session.id"
            @connect="connect"
            @remove="id => withBusy(id, () => store.remove(id))"
          />
        </div>
      </section>
    </div>

    <QRModal
      v-if="qrSession"
      :session="qrSession"
      :retrying="busyId === qrSession.id"
      @close="qrSessionId = null"
      @retry="connect(qrSession.id)"
    />
  </div>
</template>
