/**
 * Bridge to the native Android home-screen widget.
 *
 * The widget renders from the `widget` key that `core/engine` writes to
 * Capacitor Preferences. It re-reads on its own ~30-min schedule; this nudge
 * forces an immediate re-render after a fresh refresh while the app is open.
 *
 * The custom `PortfolioWidget` plugin is staged in `android-widget/` — until
 * it's copied into the native project this is a graceful no-op.
 */

import { registerPlugin } from '@capacitor/core'
import { onStorageChange } from '../lib/storage'

interface PortfolioWidgetPlugin {
  refresh(): Promise<void>
}

const PortfolioWidget = registerPlugin<PortfolioWidgetPlugin>('PortfolioWidget')

export async function pokeWidget(): Promise<void> {
  try {
    await PortfolioWidget.refresh()
  } catch {
    /* plugin not present (dev build / not Android) */
  }
}

/** Re-render the widget when the snapshot or a display-affecting setting changes. */
export function watchWidget(): void {
  onStorageChange((changed) => {
    if ('widget' in changed || 'settings' in changed) void pokeWidget()
  })
}
