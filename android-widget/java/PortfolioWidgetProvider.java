package com.local.ibkrportfolio;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * Scrollable positions widget:
 *   row 1 — "IBKR PORTFOLIO" title + header toggle (▾/▸) + eye (privacy) toggle
 *   row 2 — net liquidation (hidden by the header toggle) + day % (always shown)
 *   list  — positions sorted by weight: symbol · mark · day % · day P/L
 *
 * `widgetHeader` pref = show the net-liq value; `widgetPrivacy` = blur amounts.
 * Both independent from the in-app settings.
 */
public class PortfolioWidgetProvider extends AppWidgetProvider {

    private static final String PREFS = "CapacitorStorage";
    static final String ACTION_TOGGLE_PRIVACY = "com.local.ibkrportfolio.TOGGLE_PRIVACY";
    static final String ACTION_TOGGLE_HEADER = "com.local.ibkrportfolio.TOGGLE_HEADER";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) render(ctx, mgr, id);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        String action = intent.getAction();
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);

        if (ACTION_TOGGLE_PRIVACY.equals(action)) {
            boolean cur = "true".equals(p.getString("widgetPrivacy", "false"));
            p.edit().putString("widgetPrivacy", cur ? "false" : "true").apply();
        } else if (ACTION_TOGGLE_HEADER.equals(action)) {
            boolean cur = !"false".equals(p.getString("widgetHeader", "true"));
            p.edit().putString("widgetHeader", cur ? "false" : "true").apply();
        } else {
            return;
        }

        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, PortfolioWidgetProvider.class));
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
        onUpdate(ctx, mgr, ids);
    }

    private void render(Context ctx, AppWidgetManager mgr, int widgetId) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean privacy = "true".equals(p.getString("widgetPrivacy", "false"));
        boolean showNetLiq = !"false".equals(p.getString("widgetHeader", "true"));

        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.portfolio_widget);

        // ---- summary row -----------------------------------------
        String netLiqText = "";
        String dayText = "Day —";
        int dayColor = WidgetFmt.MUTED;
        String raw = p.getString("widget", null);
        if (raw != null) {
            try {
                JSONObject o = new JSONObject(raw);
                String ccy = o.optString("currency", "USD");
                netLiqText = privacy ? WidgetFmt.MASK : WidgetFmt.money(o.optDouble("netLiq", 0), ccy, 0);
                if (!o.isNull("dayChangePct")) {
                    double dp = o.optDouble("dayChangePct", 0);
                    dayText = WidgetFmt.signedPct(dp);
                    dayColor = WidgetFmt.colorFor(dp);
                }
            } catch (Exception ignored) {}
        }

        v.setTextViewText(R.id.widget_netliq, netLiqText);
        v.setViewVisibility(R.id.widget_netliq, showNetLiq ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.widget_daypct, dayText);
        v.setTextColor(R.id.widget_daypct, dayColor);
        v.setTextViewText(R.id.widget_toggle, showNetLiq ? "▾" : "▸");

        // ---- toggles --------------------------------------------
        v.setTextViewText(R.id.widget_eye, privacy ? "🙈" : "👁");
        v.setOnClickPendingIntent(R.id.widget_eye, broadcast(ctx, 0, ACTION_TOGGLE_PRIVACY));
        v.setOnClickPendingIntent(R.id.widget_toggle, broadcast(ctx, 2, ACTION_TOGGLE_HEADER));

        // ---- list ----------------------------------------------
        Intent svc = new Intent(ctx, PortfolioWidgetService.class);
        svc.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        svc.setData(android.net.Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME)));
        v.setRemoteAdapter(R.id.widget_list, svc);
        v.setEmptyView(R.id.widget_list, R.id.widget_empty);

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open != null) {
            PendingIntent openPi = PendingIntent.getActivity(ctx, 1, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            v.setPendingIntentTemplate(R.id.widget_list, openPi);
            v.setOnClickPendingIntent(R.id.widget_title, openPi);
            v.setOnClickPendingIntent(R.id.widget_summary_row, openPi);
        }

        mgr.updateAppWidget(widgetId, v);
        mgr.notifyAppWidgetViewDataChanged(widgetId, R.id.widget_list);
    }

    private static PendingIntent broadcast(Context ctx, int req, String action) {
        Intent i = new Intent(ctx, PortfolioWidgetProvider.class).setAction(action);
        return PendingIntent.getBroadcast(ctx, req, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
