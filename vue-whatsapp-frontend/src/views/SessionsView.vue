<template>
  <div class="mx-auto max-w-[1440px] px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
    <header class="mb-8 flex flex-col gap-6 lg:mb-10 lg:flex-row lg:items-end lg:justify-between">
      <div class="max-w-xl">
        <h1 class="text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl [text-wrap:balance]">Sesiones</h1>
        <p class="mt-2 text-[15px] leading-relaxed text-stone-500">
          Cada sesión es una cuenta de WhatsApp vinculada. Creala, escaneá el QR desde el teléfono y empezá a responder desde acá.
        </p>
      </div>

      <form
        class="panel flex w-full flex-col gap-3 p-3 sm:flex-row sm:items-end lg:w-auto"
        @submit.prevent="createNewSession"
        aria-label="Nueva sesión"
      >
        <div class="sm:w-48">
          <label for="clientId" class="label">ID de cliente</label>
          <input
            id="clientId"
            v-model.trim="newSession.clientId"
            type="text"
            required
            pattern="[A-Za-z0-9_\-]+"
            title="Letras, números, guiones o guion bajo"
            autocomplete="off"
            class="field"
            placeholder="ventas-norte"
          />
        </div>
        <div class="sm:w-48">
          <label for="phoneNumber" class="label">Teléfono <span class="font-normal text-stone-400">(opcional)</span></label>
          <input
            id="phoneNumber"
            v-model.trim="newSession.phoneNumber"
            type="tel"
            autocomplete="off"
            class="field num"
            placeholder="+54 9 11 4823 1907"
          />
        </div>
        <button type="submit" :disabled="creating || !newSession.clientId" class="btn-primary h-9 shrink-0">
          <PlusIcon v-if="!creating" class="h-4 w-4" aria-hidden="true" />
          <span v-else class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true"></span>
          {{ creating ? 'Creando' : 'Crear sesión' }}
        </button>
      </form>
    </header>

    <!-- Avisos -->
    <div class="mb-6 space-y-3 empty:hidden" aria-live="polite">
      <div v-if="errorMessage" class="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-inset ring-red-200 animate-rise">
        <ExclamationTriangleIcon class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p class="flex-1">{{ errorMessage }}</p>
        <button class="text-red-700 hover:text-red-900" @click="clearError" aria-label="Cerrar aviso">
          <XMarkIcon class="h-4 w-4" />
        </button>
      </div>
      <div v-if="showSuccessNotificationVisible" class="flex items-center gap-3 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900 ring-1 ring-inset ring-brand-200 animate-rise">
        <CheckCircleIcon class="h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p class="flex-1">{{ successNotification }}</p>
        <button class="text-brand-700 hover:text-brand-900" @click="showSuccessNotificationVisible = false" aria-label="Cerrar aviso">
          <XMarkIcon class="h-4 w-4" />
        </button>
      </div>
    </div>

    <!-- Estado inicial -->
    <div v-if="initialLoading" class="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
      <div v-for="n in 3" :key="n" class="panel h-40 animate-pulse bg-stone-50"></div>
    </div>

    <section v-else-if="sessions.length === 0" class="panel flex flex-col items-start gap-4 px-6 py-12 sm:flex-row sm:items-center sm:px-10">
      <span class="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
        <DevicePhoneMobileIcon class="h-6 w-6" aria-hidden="true" />
      </span>
      <div>
        <h2 class="text-base font-semibold text-stone-900">Todavía no hay sesiones</h2>
        <p class="mt-1 max-w-md text-sm text-stone-500">
          Escribí un ID de cliente arriba y tocá <span class="font-medium text-stone-700">Crear sesión</span>. Después vas a poder vincularla con un QR.
        </p>
      </div>
    </section>

    <div v-else class="space-y-10">
      <section v-if="connectedSessions.length" aria-labelledby="connected-heading">
        <h2 id="connected-heading" class="mb-3 flex items-center gap-2 text-sm font-medium text-stone-500">
          <span class="dot bg-brand-500"></span>
          Conectadas
          <span class="num text-stone-400">{{ connectedSessions.length }}</span>
        </h2>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SessionCard
            v-for="session in connectedSessions"
            :key="session.id"
            :session="session"
            @disconnect="disconnectSession"
            @view-conversations="viewConversations"
          />
        </div>
      </section>

      <section v-if="disconnectedSessions.length" aria-labelledby="disconnected-heading">
        <h2 id="disconnected-heading" class="mb-3 flex items-center gap-2 text-sm font-medium text-stone-500">
          <span class="dot bg-stone-300"></span>
          Sin vincular
          <span class="num text-stone-400">{{ disconnectedSessions.length }}</span>
        </h2>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SessionCard
            v-for="session in disconnectedSessions"
            :key="session.id"
            :session="session"
            :busy="busySessionId === session.id"
            @connect="connectSession"
            @delete="deleteSession"
          />
        </div>
      </section>
    </div>

    <QRModal
      v-if="showQRModal"
      :qr-code="currentQRCode"
      :session="currentSession || {}"
      :is-connecting="isConnecting"
      @close="closeQRModal"
    />
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { useRouter } from 'vue-router'
import {
  PlusIcon,
  XMarkIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  DevicePhoneMobileIcon
} from '@heroicons/vue/20/solid'
import SessionCard from '../components/SessionCard.vue'
import QRModal from '../components/QRModal.vue'
import { WhatsAppSession } from '../types'

export default defineComponent({
  name: 'SessionsView',
  components: {
    SessionCard,
    QRModal,
    PlusIcon,
    XMarkIcon,
    CheckCircleIcon,
    ExclamationTriangleIcon,
    DevicePhoneMobileIcon
  },
  setup() {
    const store = useStore()
    const router = useRouter()

    const newSession = ref({ clientId: '', phoneNumber: '' })
    const showQRModal = ref(false)
    const currentQRCode = ref('')
    const currentSession = ref<WhatsAppSession | null>(null)
    const isConnecting = ref(false)
    const successNotification = ref('')
    const showSuccessNotificationVisible = ref(false)
    const initialLoading = ref(true)
    const creating = ref(false)
    const busySessionId = ref<string | null>(null)

    const connectedSessions = computed(() => store.getters['whatsapp/connectedSessions'])
    const disconnectedSessions = computed(() => store.getters['whatsapp/disconnectedSessions'])
    const sessions = computed(() => store.state.whatsapp.sessions)
    const errorMessage = computed(() => store.state.whatsapp.error)
    const clearError = () => store.commit('whatsapp/SET_ERROR', null)

    const notify = (message: string) => {
      successNotification.value = message
      showSuccessNotificationVisible.value = true
      setTimeout(() => { showSuccessNotificationVisible.value = false }, 5000)
    }

    // Cierra el QR cuando el socket informa que la sesión quedó autenticada.
    watch(sessions, (newSessions) => {
      if (!currentSession.value || !showQRModal.value) return
      const updated = newSessions.find((s: WhatsAppSession) => s.id === currentSession.value?.id)
      if (updated?.isConnected && updated?.isAuthenticated && !isConnecting.value) {
        isConnecting.value = true
        notify(`Sesión ${updated.clientId} vinculada.`)
        setTimeout(closeQRModal, 1500)
        store.dispatch('whatsapp/loadSessions')
      }
    }, { deep: true })

    onMounted(async () => {
      try {
        await store.dispatch('whatsapp/loadSessions')
      } catch {
        // el store ya expone el error
      } finally {
        initialLoading.value = false
      }
    })

    const createNewSession = async () => {
      creating.value = true
      try {
        await store.dispatch('whatsapp/createSession', newSession.value)
        newSession.value = { clientId: '', phoneNumber: '' }
      } catch {
        // el store ya expone el error
      } finally {
        creating.value = false
      }
    }

    const connectSession = async (sessionId: string) => {
      busySessionId.value = sessionId
      try {
        const result = await store.dispatch('whatsapp/connectSession', sessionId)
        currentQRCode.value = result.qrCode
        currentSession.value = result.session
        isConnecting.value = false
        showQRModal.value = true
      } catch {
        // el store ya expone el error
      } finally {
        busySessionId.value = null
      }
    }

    const disconnectSession = async (sessionId: string) => {
      try {
        await store.dispatch('whatsapp/disconnectSession', sessionId)
      } catch {
        // el store ya expone el error
      }
    }

    const deleteSession = async (sessionId: string) => {
      busySessionId.value = sessionId
      try {
        await store.dispatch('whatsapp/deleteSession', sessionId)
      } catch {
        // el store ya expone el error
      } finally {
        busySessionId.value = null
      }
    }

    const viewConversations = (sessionId: string) => router.push(`/chat/${sessionId}`)

    const closeQRModal = () => {
      showQRModal.value = false
      currentQRCode.value = ''
      currentSession.value = null
      isConnecting.value = false
    }

    return {
      newSession,
      sessions,
      connectedSessions,
      disconnectedSessions,
      showQRModal,
      currentQRCode,
      currentSession,
      isConnecting,
      successNotification,
      showSuccessNotificationVisible,
      initialLoading,
      creating,
      busySessionId,
      errorMessage,
      clearError,
      createNewSession,
      connectSession,
      disconnectSession,
      deleteSession,
      viewConversations,
      closeQRModal
    }
  }
})
</script>
