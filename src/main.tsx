import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './styles/themeBase.css'
import './index.css'
import { i18nReady } from './i18n'
import { migrateLocalStorageKeys } from './lib/migrateLocalStorage.ts'
import { isDynamicImportFailure, recoverFromDynamicImportFailure } from './lib/chunkRecovery.ts'
import { initErrorMonitoring } from './lib/errorMonitoring.ts'
import { setupServiceWorker } from './lib/appUpdate.ts'
import { disableZoomInInstalledApp } from './lib/installedAppZoom.ts'

migrateLocalStorageKeys()
initErrorMonitoring()
disableZoomInInstalledApp()

function installChunkRecoveryHandlers() {
  window.addEventListener('error', (event) => {
    const maybeError = event.error ?? event.message
    if (isDynamicImportFailure(maybeError)) {
      recoverFromDynamicImportFailure()
    }
  })

  window.addEventListener('unhandledrejection', (event) => {
    if (isDynamicImportFailure(event.reason)) {
      event.preventDefault()
      recoverFromDynamicImportFailure()
    }
  })
}

installChunkRecoveryHandlers()

void setupServiceWorker()

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element (#root) not found in DOM. Cannot initialize application.');
}

// Wait for the interface language's translations (a separate chunk for anything but English)
// so the first paint is already in the right language. A failed load still renders, in English.
void i18nReady.catch(() => undefined).then(() => {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
})
