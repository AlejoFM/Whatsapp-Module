<template>
  <div class="conversation-chat-container">
    <header class="chat-header flex items-center gap-3 border-b border-stone-100 px-4 py-3">
      <button class="btn-icon -ml-1" aria-label="Cerrar conversación" title="Cerrar conversación" @click="$emit('back')">
        <ArrowLeftIcon class="h-4 w-4" />
      </button>

      <div
        class="avatar h-10 w-10 text-sm"
        :class="conversation.isContact ? 'bg-brand-50 text-brand-800' : 'bg-stone-100 text-stone-600'"
        aria-hidden="true"
      >
        {{ getInitials(conversation.contactName || conversation.phoneNumber || '?') }}
      </div>

      <div class="min-w-0 flex-1">
        <h2 class="truncate font-semibold tracking-tight text-stone-900">{{ conversation.contactName || conversation.phoneNumber }}</h2>
        <p class="num truncate text-xs text-stone-500">
          {{ conversation.isContact ? 'Contacto' : 'Fuera de la agenda' }}
          <template v-if="conversation.contactName"> · {{ conversation.phoneNumber }}</template>
        </p>
      </div>

      <div class="relative hidden w-56 sm:block">
        <MagnifyingGlassIcon class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Buscar en el chat"
          aria-label="Buscar mensajes"
          class="field bg-stone-50 py-1.5 pl-9 pr-8"
          @input="onSearchInput"
          @keydown.enter="searchMessages(searchQuery)"
        />
        <button v-if="searchQuery" class="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700" aria-label="Limpiar búsqueda" @click="clearSearch">
          <XMarkIcon class="h-4 w-4" />
        </button>
      </div>
    </header>

    <div class="messages-area chat-canvas overflow-y-auto px-4 py-5 sm:px-8" aria-live="polite">
      <div v-if="isLoadingMessages" class="space-y-3" aria-busy="true">
        <div v-for="n in 5" :key="n" class="flex" :class="n % 2 ? 'justify-start' : 'justify-end'">
          <div class="h-10 animate-pulse rounded-2xl bg-stone-200/70" :class="n % 3 ? 'w-48' : 'w-64'"></div>
        </div>
      </div>

      <div v-else-if="storeMessages.length === 0" class="flex h-full flex-col items-center justify-center gap-2 text-center">
        <p class="text-sm font-medium text-stone-700">
          {{ searchQuery ? `Ningún mensaje contiene "${searchQuery}"` : 'Sin mensajes todavía' }}
        </p>
        <p v-if="!searchQuery" class="text-sm text-stone-500">Escribí abajo para iniciar la conversación.</p>
      </div>

      <div v-else class="mx-auto max-w-3xl space-y-1.5">
        <p v-if="searchQuery" class="mb-4 text-center text-xs text-stone-500">
          <span class="num">{{ storeMessages.length }}</span> resultados para "{{ searchQuery }}"
        </p>

        <div
          v-for="message in storeMessages"
          :key="message.id"
          class="flex"
          :class="message.fromMe ? 'justify-end' : 'justify-start'"
        >
          <div
            class="max-w-[78%] px-3.5 py-2 text-[14px] leading-relaxed shadow-sm"
            :class="message.fromMe
              ? 'rounded-2xl rounded-br-md bg-brand-700 text-white'
              : 'rounded-2xl rounded-bl-md bg-white text-stone-900 ring-1 ring-stone-900/5'"
          >
            <p class="whitespace-pre-wrap break-words">{{ message.body }}</p>
            <p class="num mt-0.5 flex items-center justify-end gap-1 text-[11px]" :class="message.fromMe ? 'text-white/70' : 'text-stone-400'">
              {{ formatMessageTime(message.timestamp) }}
              <span v-if="message.fromMe" :class="{ 'text-sky-200': message.status === 'READ' }">{{ getMessageStatus(message.status) }}</span>
            </p>
          </div>
        </div>

        <div v-if="!searchQuery" class="pt-4 text-center">
          <button class="btn-ghost text-xs" :disabled="isLoadingMore" @click="loadMoreMessages">
            <ArrowPathIcon class="h-3.5 w-3.5" :class="{ 'animate-spin': isLoadingMore }" aria-hidden="true" />
            {{ isLoadingMore ? 'Cargando' : 'Cargar mensajes anteriores' }}
          </button>
        </div>
      </div>
    </div>

    <form class="message-input-area flex items-end gap-2 border-t border-stone-100 bg-white p-3" @submit.prevent="sendMessage">
      <label for="composer" class="sr-only">Mensaje</label>
      <textarea
        id="composer"
        v-model="newMessage"
        rows="1"
        placeholder="Escribí un mensaje"
        class="field max-h-40 min-h-[40px] resize-none bg-stone-50 py-2.5 [field-sizing:content]"
        @keydown.enter.exact.prevent="sendMessage"
      ></textarea>
      <button
        type="submit"
        class="btn-primary h-10 w-10 shrink-0 p-0"
        :disabled="!newMessage.trim() || isSending"
        :aria-label="isSending ? 'Enviando' : 'Enviar mensaje'"
      >
        <span v-if="isSending" class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true"></span>
        <PaperAirplaneIcon v-else class="h-4 w-4" aria-hidden="true" />
      </button>
    </form>
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, onMounted, watch, computed, onUnmounted } from 'vue'
import { ArrowLeftIcon, ArrowPathIcon, MagnifyingGlassIcon, PaperAirplaneIcon, XMarkIcon } from '@heroicons/vue/20/solid'
import { useStore } from 'vuex'
import { Conversation, Message } from '../types'
import { whatsAppService } from '../services/whatsAppService'
// LaravelEchoService se usa para manejar eventos automáticamente

export default defineComponent({
  name: 'ConversationChat',
  components: { ArrowLeftIcon, ArrowPathIcon, MagnifyingGlassIcon, PaperAirplaneIcon, XMarkIcon },
  props: {
    conversation: {
      type: Object as () => Conversation,
      required: true
    },
    sessionId: {
      type: String,
      required: true
    }
  },
  emits: ['back'],
  setup(props) {
    const store = useStore()
    const messages = ref<Message[]>([])
    const newMessage = ref('')
    const isLoadingMessages = ref(false)
    const isSending = ref(false)
    const searchQuery = ref('')
    const isLoadingMore = ref(false)
    let searchTimeout: NodeJS.Timeout | null = null

    // Cargar mensajes cuando se monta el componente o cambia la conversación
    const loadMessages = async () => {
      try {
        isLoadingMessages.value = true
        console.log(`📱 Cargando mensajes para: ${props.conversation.contactName || props.conversation.phoneNumber}`)
        
        // Usar el nuevo método fetchChatMessages que consume el endpoint del backend
        const loadedMessages = await whatsAppService.fetchChatMessages(
          props.sessionId,
          props.conversation.phoneNumber, // Usar phoneNumber como chatId
          100 // 🔄 IMPORTANTE: Límite de 100 para obtener todos los mensajes disponibles
        )
        
        // 🔄 NUEVO: Sincronizar mensajes del backend con el store
        if (loadedMessages.length > 0) {
          console.log(`🔄 Sincronizando ${loadedMessages.length} mensajes del backend con el store`)
          
          // 🔍 DEBUG: Verificar conversationId que se está usando
          const conversationId = getConversationId()
          console.log(`🔍 ConversationId para sincronización: ${conversationId}`)
          
          // Agregar cada mensaje al store usando la mutación ADD_MESSAGE
          for (const message of loadedMessages) {
            try {
              // Verificar si el mensaje ya existe en el store
              const existingMessages = store.state.whatsapp.messages[conversationId] || []
              const messageExists = existingMessages.some((m: Message) => m.id === message.id)
              
              if (!messageExists) {
                console.log(`📥 Agregando mensaje del backend al store: ${message.id} - "${message.body?.substring(0, 30)}..."`)
                
                // 🔄 IMPORTANTE: Asegurar que el mensaje tenga el formato correcto para el store
                const messageForStore = {
                  ...message,
                  sessionId: props.sessionId,
                  // 🔍 DEBUG: Verificar que el mensaje tenga todos los campos necesarios
                  id: message.id,
                  fromMe: message.fromMe,
                  from: message.from,
                  to: message.to,
                  body: message.body || '',
                  type: message.type || 'text',
                  status: message.status || 'delivered',
                  timestamp: message.timestamp ? new Date(message.timestamp) : new Date()
                }
                
                console.log(`📤 Mensaje preparado para store:`, messageForStore)
                
                // 🔄 IMPORTANTE: Usar commit directo para evitar problemas de async
                store.commit('whatsapp/ADD_MESSAGE', messageForStore)
                
                console.log(`✅ Mensaje agregado exitosamente al store: ${message.id}`)
              } else {
                console.log(`✅ Mensaje ya existe en store: ${message.id}`)
              }
            } catch (error) {
              console.error(`❌ Error agregando mensaje ${message.id} al store:`, error)
            }
          }
          
          console.log(`✅ Sincronización completada: ${loadedMessages.length} mensajes procesados`)
          
          // 🔍 DEBUG: Verificar estado final del store
          const finalMessages = store.state.whatsapp.messages[conversationId] || []
          console.log(`🔍 Estado final del store para ${conversationId}: ${finalMessages.length} mensajes`)
        }
        
        // Actualizar mensajes locales
        messages.value = loadedMessages
        console.log(`✅ Mensajes cargados: ${loadedMessages.length}`)
        
      } catch (error) {
        console.error('❌ Error cargando mensajes:', error)
      } finally {
        isLoadingMessages.value = false
      }
    }

    // 🔄 NUEVO: Cargar más mensajes usando el endpoint on-demand
    const loadMoreMessages = async () => {
      try {
        isLoadingMore.value = true
        console.log(`📚 Cargando más mensajes para: ${props.conversation.contactName || props.conversation.phoneNumber}`)
        
        const result = await whatsAppService.loadChatMessagesOnDemand(
          props.sessionId,
          props.conversation.phoneNumber,
          messages.value.length,
          100 // 🔄 IMPORTANTE: Límite de 100 para consistencia con loadMessages() y obtener todos los mensajes
        )
        
        // 🔄 NUEVO: Sincronizar mensajes adicionales con el store
        if (result.messages.length > 0) {
          console.log(`🔄 Sincronizando ${result.messages.length} mensajes adicionales con el store`)
          
          result.messages.forEach((message) => {
            const conversationId = getConversationId()
            const existingMessages = store.state.whatsapp.messages[conversationId] || []
            const messageExists = existingMessages.some((m: Message) => m.id === message.id)
            
            if (!messageExists) {
              console.log(`📥 Agregando mensaje adicional al store: ${message.id}`)
              
              // 🔄 IMPORTANTE: Usar commit directo para evitar problemas de async
              store.commit('whatsapp/ADD_MESSAGE', {
                ...message,
                sessionId: props.sessionId
              })
            }
          })
          
          console.log(`✅ Sincronización de mensajes adicionales completada`)
        }
        
        // Agregar los nuevos mensajes al inicio (mensajes más antiguos)
        messages.value = [...result.messages, ...messages.value]
        console.log(`✅ Mensajes adicionales cargados: ${result.messages.length}, total: ${messages.value.length}`)
        
      } catch (error) {
        console.error('❌ Error cargando más mensajes:', error)
      } finally {
        isLoadingMore.value = false
      }
    }



    // 🔄 NUEVO: Buscar mensajes por texto con debounce
    const searchMessages = async (searchText: string) => {
      if (!searchText.trim()) {
        await loadMessages() // Si no hay texto de búsqueda, cargar todos los mensajes
        return
      }
      
      // Búsqueda simple en los mensajes ya cargados
      console.log('🔍 Buscando en mensajes locales:', searchText.trim())
      await loadMessages() // Por ahora, simplemente recargar todos los mensajes
    }

    // 🔄 NUEVO: Búsqueda con debounce para evitar demasiadas llamadas al API
    const onSearchInput = () => {
      // Limpiar timeout anterior
      if (searchTimeout) {
        clearTimeout(searchTimeout)
      }
      
      // Establecer nuevo timeout para búsqueda
      searchTimeout = setTimeout(() => {
        if (searchQuery.value.trim()) {
          searchMessages(searchQuery.value)
        } else {
          loadMessages()
        }
      }, 500) // Esperar 500ms después de que el usuario deje de escribir
    }

    const clearSearch = () => {
      searchQuery.value = ''
      if (searchTimeout) {
        clearTimeout(searchTimeout)
        searchTimeout = null
      }
      loadMessages()
    }

    // Enviar mensaje
    const sendMessage = async () => {
      if (!newMessage.value.trim() || isSending.value) return
      
      try {
        isSending.value = true
        console.log(`📤 Enviando mensaje a: ${props.conversation.phoneNumber}`)
        
        // 🔄 NUEVO: Usar el store para enviar mensajes (esto actualizará automáticamente el estado)
        await store.dispatch('whatsapp/sendMessage', {
          sessionId: props.sessionId,
          to: props.conversation.phoneNumber,
          body: newMessage.value.trim()
        })
        
        // Limpiar el input
        newMessage.value = ''
        
        console.log('✅ Mensaje enviado exitosamente a través del store')
        
        // 🔄 NUEVO: Los mensajes se actualizarán automáticamente desde el store
        
      } catch (error) {
        console.error('❌ Error enviando mensaje:', error)
      } finally {
        isSending.value = false
      }
    }

    // Utilidades
    const getInitials = (name: string): string => {
      return name
        .split(' ')
        .map(word => word.charAt(0))
        .join('')
        .toUpperCase()
        .slice(0, 2)
    }

    const formatMessageTime = (timestamp: Date): string => {
      return new Date(timestamp).toLocaleTimeString([], { 
        hour: '2-digit', 
        minute: '2-digit' 
      })
    }

    const getMessageStatus = (status: string): string => {
      const statusMap: Record<string, string> = {
        'SENT': '✓',
        'DELIVERED': '✓✓',
        'READ': '✓✓',
        'FAILED': '✗'
      }
      return statusMap[status] || status
    }

    // 🔄 NUEVO: Función helper para normalizar números de teléfono (igual que el store)
    const normalizePhoneNumber = (phone: string): string => {
      // Remover sufijos comunes de WhatsApp
      let normalized = phone.replace(/@c\.us$/, '')
      normalized = normalized.replace(/@s\.whatsapp\.net$/, '')
      normalized = normalized.replace(/@g\.us$/, '')
      
      // Remover caracteres no numéricos excepto + y -
      normalized = normalized.replace(/[^\d+\-]/g, '')
      
      // Asegurar que tenga el formato correcto
      if (normalized.startsWith('+')) {
        // Mantener el + al inicio
        normalized = '+' + normalized.substring(1).replace(/[^\d]/g, '')
      } else if (normalized.startsWith('54')) {
        // Agregar + para números argentinos
        normalized = '+' + normalized
      } else if (normalized.length === 10 && !normalized.startsWith('+')) {
        // Agregar +54 para números argentinos de 10 dígitos
        normalized = '+' + normalized
      }
      
      return normalized
    }
    
    // 🔄 NUEVO: Función helper para generar conversationId consistente
    const getConversationId = (): string => {
      if (!props.conversation?.phoneNumber) return ''
      const normalizedPhone = normalizePhoneNumber(props.conversation.phoneNumber)
      return `${props.sessionId}_${normalizedPhone}`
    }

    // 🔄 NUEVO: Computed property para mensajes en tiempo real del store
    const storeMessages = computed(() => {
      if (!props.conversation?.phoneNumber) return []
      
      // 🔄 NUEVO: Usar la función helper para generar conversationId consistente
      const conversationId = getConversationId()
      
      // 🔄 NUEVO: Acceder al estado del store de forma más reactiva
      const storeState = store.state.whatsapp
      const storeMessages = storeState.messages[conversationId] || []

      
      return storeMessages
        .filter((msg: Message) => msg && msg.id)
        .sort((a: Message, b: Message) => {
          const timeA = new Date(a.timestamp).getTime()
          const timeB = new Date(b.timestamp).getTime()
          return timeA - timeB
        })
    })

    // Lifecycle
    onMounted(() => {
      // 🔄 NUEVO: Primero verificar si hay mensajes en el store
      const storeMessagesList = storeMessages.value
      console.log(`🔌 ConversationChat: Al montar, mensajes en store: ${storeMessagesList.length}`)
      
      if (storeMessagesList.length > 0) {
        // Si hay mensajes en el store, usarlos directamente
        console.log(`✅ ConversationChat: Usando mensajes del store: ${storeMessagesList.length}`)
        messages.value = [...storeMessagesList]
      } else {
        // Solo cargar del backend si no hay mensajes en el store
        console.log(`📱 ConversationChat: No hay mensajes en store, cargando del backend`)
        loadMessages()
      }
      
      // 🔄 NUEVO: Con Laravel Echo no es necesario unirse manualmente a las salas
      console.log(`🔌 ConversationChat: Laravel Echo maneja los eventos automáticamente para sesión ${props.sessionId}`)
      
      // 🔄 NUEVO: Verificar estado de Laravel Echo
      console.log(`🔌 ConversationChat: Laravel Echo configurado para sesión:`, {
        sessionId: props.sessionId
      })
    })

    // 🔄 NUEVO: Limpiar al desmontar
    onUnmounted(() => {
      // No es necesario salir de la sala ya que puede haber otros chats activos
      console.log(`🔌 ConversationChat: Componente desmontado para sesión ${props.sessionId}`)
    })

    // Observar cambios en la conversación
    watch(() => props.conversation, () => {
      // 🔄 NUEVO: Al cambiar conversación, verificar primero el store
      const storeMessagesList = storeMessages.value
      console.log(`🔄 ConversationChat: Conversación cambiada, mensajes en store: ${storeMessagesList.length}`)
      
      if (storeMessagesList.length > 0) {
        // Si hay mensajes en el store, usarlos directamente
        console.log(`✅ ConversationChat: Usando mensajes del store para nueva conversación`)
        messages.value = [...storeMessagesList]
      } else {
        // Solo cargar del backend si no hay mensajes en el store
        console.log(`📱 ConversationChat: Cargando mensajes del backend para nueva conversación`)
        loadMessages()
      }
    })

    // 🔄 NUEVO: Observar cambios en los mensajes del store de forma simple
    watch(storeMessages, (newStoreMessages, oldStoreMessages) => {
      
      console.log(`🔄 ConversationChat: Cambio detectado en storeMessages:`, {
        oldCount: oldStoreMessages?.length || 0,
        newCount: newStoreMessages?.length || 0,
        conversationId: getConversationId(),
        oldMessageIds: oldStoreMessages?.map((m: Message) => m.id) || [],
        newMessageIds: newStoreMessages?.map((m: Message) => m.id) || []
      })
      
      // 🔄 NUEVO: Siempre sincronizar con el store para mantener consistencia
      if (newStoreMessages.length > 0) {
        console.log(`🔄 ConversationChat: Sincronizando chat local con store`)
        
        // Reemplazar completamente la lista local con la del store
        messages.value = [...newStoreMessages]
        console.log(`✅ ConversationChat: Chat local sincronizado con store: ${newStoreMessages.length} mensajes`)
        
        // Scroll al final para mostrar los nuevos mensajes
        setTimeout(() => {
          const messagesArea = document.querySelector('.messages-area')
          if (messagesArea) {
            messagesArea.scrollTop = messagesArea.scrollHeight
            console.log('📱 ConversationChat: Scroll automático al final del chat')
          }
        }, 100)
      } else {
        console.log(`🔄 ConversationChat: No hay mensajes en store, limpiando chat local`)
        messages.value = []
      }
    }, { deep: true, immediate: true })

    // 🔄 NUEVO: Watcher adicional para observar directamente el estado del store
    watch(() => store.state.whatsapp.messages, (newMessages, oldMessages) => {
      const conversationId = getConversationId()
      const currentMessages = newMessages[conversationId] || []
      
      console.log(`🔄 ConversationChat: Cambio detectado en store.state.whatsapp.messages:`, {
        conversationId,
        oldCount: oldMessages?.[conversationId]?.length || 0,
        newCount: currentMessages.length,
        oldMessageIds: oldMessages?.[conversationId]?.map((m: Message) => m.id) || [],
        newMessageIds: currentMessages.map((m: Message) => m.id) || []
      })
      
      // 🔄 NUEVO: Sincronizar inmediatamente si hay cambios
      if (currentMessages.length > 0) {
        console.log(`🔄 ConversationChat: Sincronización directa desde store: ${currentMessages.length} mensajes`)
        
        // Reemplazar completamente la lista local
        messages.value = [...currentMessages]
        console.log(`✅ ConversationChat: Sincronización directa completada`)
        
        // Scroll al final
        setTimeout(() => {
          const messagesArea = document.querySelector('.messages-area')
          if (messagesArea) {
            messagesArea.scrollTop = messagesArea.scrollHeight
            console.log('📱 ConversationChat: Scroll automático después de sincronización directa')
          }
        }, 100)
      }
    }, { deep: true, immediate: true })



    return {
      messages,
      newMessage,
      isLoadingMessages,
      isSending,
      isLoadingMore,
      loadMessages,
      loadMoreMessages,
      searchMessages,
      sendMessage,
      getInitials,
      formatMessageTime,
      getMessageStatus,
      searchQuery,
      onSearchInput,
      clearSearch,
      storeMessages
    }
  }
})
</script>

<style scoped>
.conversation-chat-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.chat-header,
.message-input-area {
  flex-shrink: 0;
}
.messages-area {
  flex: 1;
  min-height: 0;
}
.chat-canvas {
  background-color: theme('colors.stone.50');
  background-image: radial-gradient(theme('colors.stone.200') 1px, transparent 1px);
  background-size: 18px 18px;
}
</style>
