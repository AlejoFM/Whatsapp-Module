<template>
  <div class="mx-auto flex h-full max-w-[1440px] sm:gap-4 sm:p-4">
    <!-- Lista -->
    <aside
      class="panel min-h-0 w-full flex-col overflow-hidden rounded-none sm:rounded-2xl md:w-[380px] md:shrink-0"
      :class="selectedConversation ? 'hidden md:flex' : 'flex'"
      aria-label="Conversaciones"
    >
      <div class="shrink-0 space-y-4 border-b border-stone-100 p-4">
        <div class="flex items-center gap-2">
          <router-link :to="{ name: 'Sessions' }" class="btn-icon -ml-1" aria-label="Volver a sesiones" title="Volver a sesiones">
            <ArrowLeftIcon class="h-4 w-4" />
          </router-link>
          <div class="min-w-0 flex-1">
            <h1 class="truncate font-semibold tracking-tight text-stone-900">{{ currentSession?.clientId || 'Sesión' }}</h1>
            <p class="num truncate text-xs text-stone-500">{{ currentSession?.phoneNumber || 'Número sin definir' }}</p>
          </div>
          <button
            class="btn-icon"
            :disabled="isLoading || isRefreshing"
            aria-label="Recargar chats"
            title="Recargar chats"
            @click="loadContactsOnly"
          >
            <ArrowPathIcon class="h-4 w-4" :class="{ 'animate-spin': isLoading || isRefreshing }" />
          </button>
        </div>

        <div class="relative">
          <MagnifyingGlassIcon class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input v-model="searchQuery" type="search" placeholder="Buscar por nombre o número" aria-label="Buscar conversaciones" class="field bg-stone-50 pl-9" />
        </div>

        <div class="grid grid-cols-3 gap-1 rounded-lg bg-stone-100 p-1 text-xs font-medium" role="tablist">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            role="tab"
            :aria-selected="activeTab === tab.key"
            class="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 transition duration-200"
            :class="activeTab === tab.key ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'"
            @click="setActiveTab(tab.key)"
          >
            {{ tab.label }}
            <span class="num text-stone-400">{{ tab.count() }}</span>
          </button>
        </div>
      </div>

      <!-- Chats -->
      <template v-if="activeTab === 'chats'">
        <div v-if="contacts.length" class="flex shrink-0 items-center justify-between gap-2 px-4 py-2 text-xs text-stone-500">
          <span class="num">{{ displayedContacts.length }} de {{ contacts.length }}</span>
          <div class="flex items-center gap-1">
            <span class="mr-1 text-stone-400">Ordenar</span>
            <button
              v-for="opt in sortOptions"
              :key="opt.key"
              class="rounded-md px-2 py-1 transition duration-200"
              :class="contactsSortBy === opt.key ? 'bg-stone-900 text-white' : 'hover:bg-stone-100 hover:text-stone-900'"
              @click="changeContactsSort(opt.key)"
            >
              {{ opt.label }}<span v-if="contactsSortBy === opt.key" class="ml-0.5">{{ getSortIcon(opt.key) }}</span>
            </button>
          </div>
        </div>

        <ul v-show="visibleCount" ref="contactsContainerRef" class="min-h-0 flex-1 overflow-y-auto px-2 pb-2" @scroll="handleContactsScroll">
          <li v-for="contact in displayedContacts" :key="contact.id">
            <button class="conv-row" @click="selectContact(contact)">
              <span class="avatar h-10 w-10 bg-brand-50 text-sm text-brand-800" aria-hidden="true">{{ initialOf(contact.name) }}</span>
              <span class="min-w-0 flex-1">
                <span class="flex items-baseline justify-between gap-2">
                  <span class="truncate font-medium text-stone-900">{{ contact.name }}</span>
                  <span class="num shrink-0 text-[11px] text-stone-400">{{ formatLastMessageTime(contact.lastMessageTime) }}</span>
                </span>
                <span class="mt-0.5 flex items-center justify-between gap-2">
                  <span class="truncate text-sm text-stone-500">{{ contact.lastMessage || contact.phoneNumber }}</span>
                  <span v-if="contact.hasUnreadMessages && contact.unreadCount" class="num shrink-0 rounded-full bg-brand-700 px-1.5 text-[11px] font-semibold leading-5 text-white">{{ contact.unreadCount }}</span>
                </span>
              </span>
            </button>
          </li>

          <li v-if="isLoadingMoreContacts" class="py-3 text-center text-xs text-stone-400">Cargando más…</li>
          <li v-else-if="hasMoreContacts" class="py-3 text-center text-xs text-stone-400"><span class="num">{{ remainingContacts }}</span> más al bajar</li>
          <li v-if="contacts.length && filteredContacts.length < contacts.length" class="mx-2 mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Se ocultaron <span class="num">{{ contacts.length - filteredContacts.length }}</span> chats con número inválido.
          </li>
        </ul>
      </template>

      <!-- Conversaciones (contactos / otros) -->
      <ul v-else-if="visibleCount" class="min-h-0 flex-1 overflow-y-auto p-2">
        <li v-for="conversation in activeConversations" :key="conversation.id">
          <button class="conv-row" @click="selectConversation(conversation)">
            <span
              class="avatar h-10 w-10 text-sm"
              :class="activeTab === 'contactConversations' ? 'bg-brand-50 text-brand-800' : 'bg-stone-100 text-stone-600'"
              aria-hidden="true"
            >
              {{ initialOf(conversation.contactName) }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-baseline justify-between gap-2">
                <span class="truncate font-medium text-stone-900">{{ conversation.contactName || conversation.phoneNumber }}</span>
                <span v-if="conversation.hasUnreadMessages && conversation.unreadCount" class="num shrink-0 rounded-full bg-brand-700 px-1.5 text-[11px] font-semibold leading-5 text-white">{{ conversation.unreadCount }}</span>
              </span>
              <span class="mt-0.5 block truncate text-sm text-stone-500">{{ conversation.lastMessage || conversation.phoneNumber }}</span>
            </span>
          </button>
        </li>
      </ul>

      <!-- Carga / vacío -->
      <div v-if="isLoading && !visibleCount" class="space-y-3 p-4" aria-busy="true">
        <div v-for="n in 6" :key="n" class="flex items-center gap-3">
          <div class="h-10 w-10 animate-pulse rounded-xl bg-stone-100"></div>
          <div class="flex-1 space-y-2">
            <div class="h-3 w-1/2 animate-pulse rounded bg-stone-100"></div>
            <div class="h-3 w-3/4 animate-pulse rounded bg-stone-100"></div>
          </div>
        </div>
      </div>
      <div v-else-if="!visibleCount" class="flex flex-1 flex-col items-center justify-center gap-3 px-8 py-12 text-center">
        <InboxIcon class="h-8 w-8 text-stone-300" aria-hidden="true" />
        <p class="text-sm text-stone-500">{{ emptyCopy }}</p>
        <button class="btn-secondary" :disabled="isLoading || isRefreshing" @click="loadActiveTab">Cargar ahora</button>
      </div>
    </aside>

    <!-- Conversación -->
    <section
      class="panel min-h-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-2xl"
      :class="selectedConversation ? 'flex' : 'hidden md:flex'"
      aria-label="Conversación"
    >
      <ConversationChat
        v-if="selectedConversation"
        :conversation="selectedConversation as any"
        :session-id="sessionId"
        @back="closeChat"
      />
      <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 bg-stone-50/60 px-8 text-center">
        <span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-stone-400 shadow-soft ring-1 ring-stone-900/5">
          <ChatBubbleLeftRightIcon class="h-6 w-6" aria-hidden="true" />
        </span>
        <p class="font-medium text-stone-700">Elegí una conversación</p>
        <p class="max-w-xs text-sm text-stone-500">Los mensajes nuevos llegan en tiempo real mientras la sesión esté conectada.</p>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent, onMounted, watch, computed, ref } from 'vue'
import { useStore } from 'vuex'
import { ChatViewModel } from '../viewmodels/ChatViewModel'
import ConversationChat from '../components/ConversationChat.vue'
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  MagnifyingGlassIcon,
  InboxIcon,
  ChatBubbleLeftRightIcon
} from '@heroicons/vue/20/solid'
import { ConversationModel } from '../models/Conversation'
// LaravelEchoService se usa para manejar eventos automáticamente

export default defineComponent({
  name: 'ChatView',
  components: {
    ConversationChat,
    ArrowLeftIcon,
    ArrowPathIcon,
    MagnifyingGlassIcon,
    InboxIcon,
    ChatBubbleLeftRightIcon
  },
  props: {
    sessionId: {
      type: String,
      required: true
    },
    phoneNumber: {
      type: String,
      default: ''
    }
  },
  setup(props) {
    // Usar el store de Vuex
    const store = useStore()
    
    // Crear instancia del ViewModel
    const viewModel = new ChatViewModel(props.sessionId, props.phoneNumber)
    
    // Extraer estado reactivo del ViewModel
    const {
      searchQuery,
      newMessage,
      selectedConversation,
      isRefreshing,
      showNewConversationNotification,
      messagesContainer,
      canLoadMoreConversations,
      conversationsPaginationInfo,
      isLoadingMoreConversations,
      isLoading,
      loadingMessage,
      activeTab,
      contacts,
      contactConversations,
      nonContactConversations,
      filteredContacts,
      filteredContactConversations,
      filteredNonContactConversations,
      messages,
      formatTime,
      contactsPerPage,
      hasMoreContacts,
      remainingContacts,
      isLoadingMoreContacts,
      isLoadingMoreContactsLocal,
      displayedContacts,
      contactsSortBy
    } = viewModel.reactiveState

    // Extraer métodos del ViewModel
    const {
      selectConversation,
      sendMessage,
      refreshConversations,
      refreshMessages,
      loadMoreConversations,
      scrollToBottom,
      showNotification,
      hideNotification,
      clearSearch,
      cleanup,
      setActiveTab,
      selectContact,
      loadContactsOnly,
      loadContactConversations,
      loadMoreContacts,
      changeContactsSort,
      getSortIcon
    } = viewModel.reactiveMethods

    // Computed properties del ViewModel
    const loading = computed(() => viewModel.loading)
    const currentSession = computed(() => viewModel.currentSession)
    const conversations = computed(() => viewModel.conversations)
    const filteredConversations = computed(() => viewModel.filteredConversations)
    
    // Computed properties para sincronización
    const isSyncing = computed(() => store.state.whatsapp.syncProgress.isActive)
    
    // Método para iniciar sincronización completa
    const startFullSync = async () => {
      try {
        await store.dispatch('whatsapp/forceFullSync', props.sessionId)
        console.log('✅ Sincronización completa iniciada')
      } catch (error) {
        console.error('❌ Error al iniciar sincronización completa:', error)
      }
    }
    
    // 🔄 NUEVO: Función para cerrar el chat
    const closeChat = () => {
      // 🔄 NUEVO: Con Laravel Echo no es necesario salir manualmente de las salas
      if (props.sessionId) {
        console.log('🔌 ChatView: Cerrando chat, Laravel Echo maneja los eventos automáticamente')
      }
      
      selectedConversation.value = null
      console.log('🔙 Chat cerrado')
    }
    
    // 📱 NUEVO: Referencia al contenedor de contactos para detectar scroll
    const contactsContainerRef = ref<HTMLElement | null>(null)
    
    // 📱 NUEVO: Método para detectar scroll y cargar más contactos automáticamente
    const handleContactsScroll = (event: Event) => {
      const target = event.target as HTMLElement
      if (!target) return
      
      const { scrollTop, scrollHeight, clientHeight } = target
      const scrollPercentage = (scrollTop + clientHeight) / scrollHeight
      
      // Si estamos al 85% del scroll y hay más contactos, cargar automáticamente
      // Usamos 85% en lugar de 90% para una experiencia más fluida
      if (scrollPercentage >= 0.85 && hasMoreContacts.value && !isLoadingMoreContactsLocal.value) {
        console.log('📱 Scroll detectado al final, cargando más contactos automáticamente...', {
          scrollPercentage: Math.round(scrollPercentage * 100) + '%',
          contactosMostrados: displayedContacts.value.length,
          totalContactos: contacts.value.length,
          restantes: remainingContacts.value
        })
        
        // Cargar más contactos
        loadMoreContacts()
      }
    }


    onMounted(async () => {
      // 🔄 NUEVO: Laravel Echo se inicializa automáticamente para mensajes en tiempo real
      console.log('🔌 ChatView: Laravel Echo configurado para mensajes en tiempo real')
      
      // 🔄 NUEVO: Con Laravel Echo no es necesario unirse manualmente a las salas
      if (props.sessionId) {
        console.log('🔌 ChatView: Laravel Echo maneja los eventos automáticamente para sesión:', props.sessionId)
      }
      
      if (!store.state.whatsapp.sessions.length) {
        store.dispatch('whatsapp/loadSessions').catch(() => undefined)
      }
      await viewModel.initialize()
    })

    // Escuchar cambios en las conversaciones para mostrar notificaciones | Por implementar
    watch(conversations, (newConversations) => {
      if (!newConversations || newConversations.length === 0) return
      
      if (props.phoneNumber && !selectedConversation.value) {
        const conversation = newConversations.find(
          (c: ConversationModel) => c.phoneNumber === props.phoneNumber
        )
        if (conversation) {
          selectConversation(conversation)
        }
      }


    }, { deep: false })

    // Cleanup al desmontar
    onMounted(() => {
      return () => {
        // 🔄 NUEVO: Con Laravel Echo no es necesario salir manualmente de las salas
        if (props.sessionId) {
          console.log('🔌 ChatView: Desmontando componente, Laravel Echo maneja los eventos automáticamente')
        }
        
        cleanup()
      }
    })

    const tabs = [
      { key: 'chats', label: 'Chats', count: () => contacts.value.length },
      { key: 'contactConversations', label: 'Contactos', count: () => contactConversations.value.length },
      { key: 'nonContactConversations', label: 'Otros', count: () => nonContactConversations.value.length }
    ] as const
    const sortOptions = [
      { key: 'lastMessage', label: 'Reciente' },
      { key: 'name', label: 'Nombre' },
      { key: 'phoneNumber', label: 'Número' }
    ] as const
    const activeConversations = computed(() =>
      activeTab.value === 'contactConversations'
        ? filteredContactConversations.value
        : filteredNonContactConversations.value
    )
    const visibleCount = computed(() =>
      activeTab.value === 'chats' ? displayedContacts.value.length : activeConversations.value.length
    )
    const emptyCopies: Record<string, string> = {
      chats: 'Todavía no se cargaron chats de esta sesión.',
      contactConversations: 'No hay conversaciones con contactos guardados.',
      nonContactConversations: 'No hay conversaciones con números fuera de la agenda.'
    }
    const emptyCopy = computed(() =>
      searchQuery.value ? `Nada coincide con "${searchQuery.value}".` : emptyCopies[activeTab.value] || 'Sin resultados.'
    )
    const loadActiveTab = () => {
      if (activeTab.value === 'chats') return loadContactsOnly()
      if (activeTab.value === 'contactConversations') return loadContactConversations(50, 0)
      return refreshConversations()
    }
    const initialOf = (name?: string) => (name || '?').trim().charAt(0).toUpperCase() || '?'

    return {
      tabs,
      sortOptions,
      activeConversations,
      visibleCount,
      emptyCopy,
      loadActiveTab,
      initialOf,
      // Estado reactivo
      searchQuery,
      newMessage,
      selectedConversation,
      loading,
      currentSession,
      conversations,
      messages,
      filteredConversations,
      isRefreshing,
      isSyncing,
      showNewConversationNotification,
      messagesContainer,
      canLoadMoreConversations,
      conversationsPaginationInfo,
      isLoadingMoreConversations,
      isLoading,
      loadingMessage,
      activeTab,
      contacts,
      contactConversations,
      nonContactConversations,
      filteredContacts,
      filteredContactConversations,
      filteredNonContactConversations,
      formatTime,
      contactsPerPage,
      hasMoreContacts,
      remainingContacts,
      isLoadingMoreContacts,
      isLoadingMoreContactsLocal,
      displayedContacts,
      contactsSortBy,

      // Métodos
      selectConversation,
      sendMessage,
      refreshConversations,
      refreshMessages,
      loadMoreConversations,
      scrollToBottom,
      showNotification,
      hideNotification,
      clearSearch,
      startFullSync,
      setActiveTab,
      selectContact,
      loadContactsOnly,
      loadContactConversations,
      loadMoreContacts,
      closeChat,
      handleContactsScroll,
      contactsContainerRef,
      changeContactsSort,
      getSortIcon,
      formatLastMessageTime: viewModel.formatLastMessageTime,
      setupMessageWatchers: viewModel.setupMessageWatchers
    }
  }
})
</script>

<style scoped>
.conv-row {
  @apply flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition duration-200 hover:bg-stone-100 active:bg-stone-200/70;
}
</style>
