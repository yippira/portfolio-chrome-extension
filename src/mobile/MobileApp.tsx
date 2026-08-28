import { useState } from 'react'
import { App as Dashboard } from '../ui/dashboard/App'
import { Options } from '../ui/options/Options'

export function MobileApp() {
  const [screen, setScreen] = useState<'dashboard' | 'settings'>('dashboard')

  if (screen === 'settings') {
    return (
      <>
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 10,
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            padding: '12px 16px',
            background: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <button onClick={() => setScreen('dashboard')}>← Portfolio</button>
          <strong>Settings</strong>
        </div>
        <Options />
      </>
    )
  }

  return <Dashboard mobile onOpenSettings={() => setScreen('settings')} />
}
