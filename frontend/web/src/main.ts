import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { router } from './router'
import App from './App.vue'
import './style.css'
import { useAuthStore } from './stores/authStore'

const app = createApp(App)
const pinia = createPinia()

// Initialize auth from localStorage on app start
const authStore = useAuthStore(pinia)
authStore.initAuth()

// Prevent touchpad / mouse-wheel scrolling from accidentally changing number inputs
if (typeof document !== 'undefined') {
  document.addEventListener(
    'wheel',
    (event: WheelEvent) => {
      const target = event.target as HTMLElement | null
      if (target && target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'number') {
        ;(target as HTMLInputElement).blur()
      }
    },
    { passive: true, capture: true }
  )
}

app.use(pinia)
app.use(router)
app.mount('#app')
