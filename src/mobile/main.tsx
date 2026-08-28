import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { configureKv } from '../lib/kv'
import { configureMessaging } from '../lib/messaging'
import { handleRequest } from '../core/engine'
import { mobileKvLocal, mobileKvSession } from '../platform/capacitorKv'
import { startScheduler } from './scheduler'
import { watchWidget } from './widget'
import '../ui/shared/theme.css'
import '../ui/dashboard/dashboard.css'
import '../ui/options/options.css'
import './mobile.css'
import { MobileApp } from './MobileApp'

// Wire the platform seams before anything touches storage or messaging.
configureKv(mobileKvLocal, mobileKvSession)
configureMessaging(handleRequest)
startScheduler()
watchWidget()

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <MobileApp />
    </StrictMode>,
  )
}
