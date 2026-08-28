/**
 * Key/value storage seam.
 *
 * The extension build uses `chrome.storage`; the mobile (Capacitor) build swaps
 * in a Preferences-backed implementation via {@link configureKv}. Everything
 * else in the app talks to `getKvLocal()` / `getKvSession()` and never touches
 * `chrome.*` directly.
 */

export interface KvChange {
  newValue?: unknown
  oldValue?: unknown
}

export interface KvArea {
  get(keys: string | string[]): Promise<Record<string, unknown>>
  set(items: Record<string, unknown>): Promise<void>
  remove(keys: string | string[]): Promise<void>
  /** Subscribe to changes; returns an unsubscribe fn. */
  subscribe(listener: (changed: Record<string, KvChange>) => void): () => void
}

// ---- Default: Chrome extension storage --------------------------------

function chromeArea(areaName: 'local' | 'session'): KvArea {
  const area = () => chrome.storage[areaName]
  return {
    async get(keys) {
      return (await area().get(keys)) as Record<string, unknown>
    },
    async set(items) {
      await area().set(items)
    },
    async remove(keys) {
      await area().remove(keys)
    },
    subscribe(listener) {
      const handler = (
        changes: Record<string, chrome.storage.StorageChange>,
        changedArea: string,
      ) => {
        if (changedArea === areaName) listener(changes)
      }
      chrome.storage.onChanged.addListener(handler)
      return () => chrome.storage.onChanged.removeListener(handler)
    },
  }
}

let localArea: KvArea = chromeArea('local')
let sessionArea: KvArea = chromeArea('session')

export function getKvLocal(): KvArea {
  return localArea
}
export function getKvSession(): KvArea {
  return sessionArea
}

/** Swap the storage implementation (mobile build calls this at startup). */
export function configureKv(local: KvArea, session: KvArea): void {
  localArea = local
  sessionArea = session
}

// ---- Helper: a plain in-memory area (used for "session" on mobile) ------

export function memoryArea(): KvArea {
  const store = new Map<string, unknown>()
  const listeners = new Set<(c: Record<string, KvChange>) => void>()
  const emit = (c: Record<string, KvChange>) => listeners.forEach((l) => l(c))
  return {
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys]
      const out: Record<string, unknown> = {}
      for (const k of list) if (store.has(k)) out[k] = store.get(k)
      return out
    },
    async set(items) {
      const c: Record<string, KvChange> = {}
      for (const [k, v] of Object.entries(items)) {
        c[k] = { oldValue: store.get(k), newValue: v }
        store.set(k, v)
      }
      emit(c)
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys]
      const c: Record<string, KvChange> = {}
      for (const k of list) {
        c[k] = { oldValue: store.get(k), newValue: undefined }
        store.delete(k)
      }
      emit(c)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
