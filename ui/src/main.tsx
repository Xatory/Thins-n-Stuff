import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './app/App'
import { registerServiceWorker, startSync } from './shared/sync'

// офлайн-копия данных и очередь созданных вещей; service worker — только в production-сборке
startSync()
registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
