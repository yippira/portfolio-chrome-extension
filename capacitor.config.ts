import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.local.ibkrportfolio',
  appName: 'IBKR Portfolio',
  webDir: 'dist-mobile',
  // CapacitorHttp routes fetch/XHR through native code, which is NOT subject to
  // browser CORS — so IBKR Flex, Yahoo and Stooq all work without a proxy.
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  android: {
    // The app only ever talks to HTTPS endpoints; no cleartext needed.
    allowMixedContent: false,
  },
}

export default config
