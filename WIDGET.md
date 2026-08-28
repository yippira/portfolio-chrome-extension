# Android home-screen widget

A title row (`IBKR PORTFOLIO` + the ▾/▸ and 👁 buttons), a summary line
(net-liq value + day %), then a **scrollable list of positions** sorted by weight
— each row: **symbol · mark · day % · day P/L**. The ▾/▸ button hides just the
net-liq value (the day % stays). It renders from the `widget` snapshot the app
saves after every refresh; the widget does no networking of its own, so it's as
fresh as the last app refresh (fine — Flex is end-of-day).

**Already wired in this repo.** The debug APK (`ibkr-portfolio-debug.apk`)
includes it. The rest of this file is only needed if you regenerate `android/`
(`rm -rf android && npx cap add android`).

## Files

| Staged in `android-widget/` | Goes to `android/app/src/main/` |
| --- | --- |
| `java/PortfolioWidgetProvider.java` | `java/com/local/ibkrportfolio/` |
| `java/PortfolioWidgetPlugin.java` | `java/com/local/ibkrportfolio/` |
| `java/PortfolioWidgetService.java` | `java/com/local/ibkrportfolio/` |
| `java/PortfolioRemoteViewsFactory.java` | `java/com/local/ibkrportfolio/` |
| `java/WidgetFmt.java` | `java/com/local/ibkrportfolio/` |
| `res/layout/portfolio_widget.xml` | `res/layout/` |
| `res/layout/portfolio_widget_row.xml` | `res/layout/` |
| `res/xml/portfolio_widget_info.xml` | `res/xml/` |
| `res/drawable/widget_background.xml` | `res/drawable/` |

Then:

1. **`MainActivity.java`** — `registerPlugin(PortfolioWidgetPlugin.class);` in an
   `onCreate` override, before `super.onCreate`.

2. **`AndroidManifest.xml`** — inside `<application>`:

   ```xml
   <receiver android:name=".PortfolioWidgetProvider" android:exported="true">
       <intent-filter>
           <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
       </intent-filter>
       <meta-data android:name="android.appwidget.provider"
           android:resource="@xml/portfolio_widget_info" />
   </receiver>
   <service android:name=".PortfolioWidgetService"
       android:permission="android.permission.BIND_REMOTEVIEWS"
       android:exported="false" />
   ```

3. `npx cap sync android`, rebuild. Long-press home screen → Widgets →
   **IBKR Portfolio**. Resize it taller for a longer list.

## Behaviour

- **Freshness**: instant when the app is open & refreshing; otherwise Android
  re-renders every ~30 min from the last saved snapshot.
- **Eye button** (`widgetPrivacy`) blurs amounts; **▾/▸ button** (`widgetHeader`)
  hides the net-liq value only. Both per-device, independent from the app.
- **Tap a row / the header**: opens the app (which refreshes on resume).
- **No refresh button**: the widget can't fetch on its own. Tap it to open the
  app instead. A true background refresh would need `@capacitor/background-runner`
  or a native `WorkManager` job — not included.
- The `●` before a symbol means that row was priced from a live quote.
- If the emoji eye (👁 / 🙈) doesn't render on your launcher, swap it for text.
