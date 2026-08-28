# Android app (Capacitor)

The same codebase ships as a native Android app. Capacitor wraps the web build
in a WebView; `CapacitorHttp` routes network calls through native code, so IBKR
Flex / Yahoo / Stooq work with **no CORS proxy**.

## How it's wired

| Extension | Mobile |
| --- | --- |
| `chrome.storage.local` / `session` | `@capacitor/preferences` + in-memory (`src/platform/capacitorKv.ts`) |
| Background service worker | `src/core/engine.ts` runs in-process; `src/mobile/scheduler.ts` ticks every 60s + on app resume |
| `chrome.runtime` messaging | `configureMessaging(handleRequest)` — same `sendMessage()` API, routed locally |
| `fetch` via `host_permissions` | `CapacitorHttp` (native, no CORS) |
| Toolbar badge / keyboard command | dropped |

Shared, untouched: all React UI, the Flex parser, quote/enrich logic, returns
math. The seams (`src/lib/kv.ts`, `configureMessaging`) mean the extension build
is unchanged.

## Status

`android/` is already scaffolded, the widget is wired in, and a debug APK builds:
`ibkr-portfolio-debug.apk` (repo root). Sideload it: copy to the phone and open
it (allow "install unknown apps"), or `adb install ibkr-portfolio-debug.apk`.

## Building / iterating

The commands need Node on PATH. **The build JDK must be 17 or 21** — Android
Studio's bundled JBR is Java 25, which Gradle 8.14 rejects. A Temurin 21 JDK is
installed at `C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot`.

```powershell
npm run mobile:sync                       # build:mobile + cap sync android

$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot"
cd android
.\gradlew.bat :app:assembleDebug          # -> app\build\outputs\apk\debug\app-debug.apk
```

### From Android Studio instead

`npx cap open android`, then set **Settings → Build Tools → Gradle → Gradle JDK**
to the Temurin 21 install (not the bundled JBR), and press **Run ▶** or
**Build → Build APK(s)**.

## Notes / limits

- **Background refresh**: only while the app is open (60s tick) or on resume.
  True OS-scheduled refresh needs a WorkManager plugin — not added.
- **App id**: `com.local.ibkrportfolio` (change in `capacitor.config.ts` before
  publishing anywhere).
- **Icons/splash**: uses Capacitor defaults. Run `npx @capacitor/assets generate`
  with a source icon to replace them.
- The Flex token lives in `@capacitor/preferences` (app-private storage), same
  security posture as the extension — device-local, not synced.
