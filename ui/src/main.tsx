import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { AppDev } from './app/dev.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppDev />
  </StrictMode>,
)
