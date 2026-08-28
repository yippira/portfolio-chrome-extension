import { defineManifest } from '@crxjs/vite-plugin'
import pkg from '../package.json' with { type: 'json' }

/**
 * MV3 manifest.
 *
 * Security posture:
 *  - Only `storage` and `alarms` permissions (no tabs, no scripting, no cookies).
 *  - `host_permissions` limited to Interactive Brokers hosts so the background
 *    service worker can call the Flex Web Service without CORS friction.
 *  - No content scripts, no remote code (default MV3 CSP).
 *  - The Flex Web Service is inherently read-only: it cannot place trades and
 *    never receives the account password.
 */
export default defineManifest({
  manifest_version: 3,
  name: 'IBKR Portfolio Tracker',
  version: pkg.version,
  description:
    'Read-only dashboard for your Interactive Brokers portfolio via the Flex Web Service.',
  minimum_chrome_version: '116',
  permissions: ['storage', 'alarms'],
  host_permissions: [
    // IBKR geo-routes the Flex Web Service across regional hosts
    // (ndcdyn / gdcdyn / www / ...), so allow the whole domain over HTTPS.
    'https://*.interactivebrokers.com/*',
    // Live-quote feed (only used when "Blend live quotes" is enabled).
    'https://query1.finance.yahoo.com/*',
    'https://query2.finance.yahoo.com/*',
    'https://stooq.com/*',
  ],
  action: {
    default_popup: 'src/ui/popup/index.html',
    default_title: 'IBKR Portfolio Tracker',
  },
  options_page: 'src/ui/options/index.html',
  commands: {
    'toggle-privacy': {
      suggested_key: { default: 'Alt+Shift+H' },
      description: 'Toggle privacy mode (blur amounts)',
    },
  },
  background: {
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },
  web_accessible_resources: [
    {
      resources: ['src/ui/dashboard/index.html'],
      matches: ['<all_urls>'],
    },
  ],
  icons: {
    16: 'icons/icon16.png',
    32: 'icons/icon32.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
})
