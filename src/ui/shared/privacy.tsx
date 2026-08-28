import { useEffect } from 'react'
import { updateSettings } from '../../lib/storage'

/** Toggle the `.privacy` class on <html> so `.blurable` amounts blur. */
export function useApplyPrivacy(enabled: boolean | undefined): void {
  useEffect(() => {
    document.documentElement.classList.toggle('privacy', !!enabled)
    return () => document.documentElement.classList.remove('privacy')
  }, [enabled])
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  )
}

export function PrivacyToggle({ enabled }: { enabled: boolean }) {
  return (
    <button
      className="icon-btn"
      title={enabled ? 'Show amounts' : 'Hide amounts'}
      aria-label={enabled ? 'Show amounts' : 'Hide amounts'}
      aria-pressed={enabled}
      onClick={() => void updateSettings({ privacyMode: !enabled })}
    >
      <EyeIcon off={enabled} />
    </button>
  )
}
