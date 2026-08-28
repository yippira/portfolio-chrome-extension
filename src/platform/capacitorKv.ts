/**
 * `KvArea` implementations for the mobile (Capacitor) build.
 *
 * - local:   @capacitor/preferences (persisted in the app sandbox)
 * - session: in-memory (cleared when the app process ends)
 *
 * Values are JSON-serialised. A lightweight event emitter mimics
 * `chrome.storage.onChanged` so the same UI subscription code works.
 */

import { Preferences } from '@capacitor/preferences'
import { memoryArea, type KvArea, type KvChange } from '../lib/kv'

function preferencesArea(): KvArea {
  const listeners = new Set<(c: Record<string, KvChange>) => void>()

  return {
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys]
      const out: Record<string, unknown> = {}
      for (const k of list) {
        const { value } = await Preferences.get({ key: k })
        if (value != null) {
          try {
            out[k] = JSON.parse(value)
          } catch {
            out[k] = value
          }
        }
      }
      return out
    },
    async set(items) {
      const changes: Record<string, KvChange> = {}
      for (const [k, v] of Object.entries(items)) {
        const prev = await Preferences.get({ key: k })
        changes[k] = {
          oldValue: prev.value != null ? safeParse(prev.value) : undefined,
          newValue: v,
        }
        await Preferences.set({ key: k, value: JSON.stringify(v ?? null) })
      }
      listeners.forEach((l) => l(changes))
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys]
      const changes: Record<string, KvChange> = {}
      for (const k of list) {
        changes[k] = { newValue: undefined }
        await Preferences.remove({ key: k })
      }
      listeners.forEach((l) => l(changes))
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return s
  }
}

export const mobileKvLocal = preferencesArea()
export const mobileKvSession = memoryArea()
