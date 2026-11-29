import { createRouter, createWebHistory } from 'vue-router'
import SessionsView from '../views/SessionsView.vue'

export default createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'Sessions', component: SessionsView },
    { path: '/chat/:sessionId', name: 'Chat', component: () => import('../views/ChatView.vue'), props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})
