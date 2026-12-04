import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { registerServiceWorker, startIncoming } from './lib/incoming'
import { startCounting } from './lib/track'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root')

// Before React: a share or a launch can be waiting already (#73).
startIncoming()
startCounting()
if (import.meta.env.PROD) registerServiceWorker()

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
