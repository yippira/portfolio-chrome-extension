package com.local.ibkrportfolio;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

/** Builds one row per position for the widget's scrollable list. */
public class PortfolioRemoteViewsFactory implements RemoteViewsService.RemoteViewsFactory {

    private final Context ctx;
    private JSONArray positions = new JSONArray();
    private String currency = "USD";
    private boolean privacy = false;

    PortfolioRemoteViewsFactory(Context ctx) {
        this.ctx = ctx;
    }

    @Override
    public void onCreate() {
        load();
    }

    @Override
    public void onDataSetChanged() {
        load();
    }

    private void load() {
        SharedPreferences p =
                ctx.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        privacy = "true".equals(p.getString("widgetPrivacy", "false"));
        try {
            String raw = p.getString("widget", null);
            if (raw != null) {
                JSONObject o = new JSONObject(raw);
                currency = o.optString("currency", "USD");
                positions = o.optJSONArray("positions");
                if (positions == null) positions = new JSONArray();
            } else {
                positions = new JSONArray();
            }
        } catch (Exception e) {
            positions = new JSONArray();
        }
    }

    @Override
    public void onDestroy() {}

    @Override
    public int getCount() {
        return positions.length();
    }

    @Override
    public RemoteViews getViewAt(int position) {
        RemoteViews row = new RemoteViews(ctx.getPackageName(), R.layout.portfolio_widget_row);
        row.setOnClickFillInIntent(R.id.row_root, new Intent());
        JSONObject o = positions.optJSONObject(position);
        if (o == null) return row;

        String symbol = o.optString("symbol", "—");
        boolean live = o.optBoolean("live", false);
        row.setTextViewText(R.id.row_symbol, (live ? "● " : "") + symbol);

        String nativeCcy = o.optString("nativeCurrency", currency);
        row.setTextViewText(R.id.row_mark, WidgetFmt.money(o.optDouble("markPrice", 0), nativeCcy, 2));

        if (o.isNull("dayChangePct")) {
            row.setTextViewText(R.id.row_daypct, "—");
            row.setTextColor(R.id.row_daypct, WidgetFmt.MUTED);
        } else {
            double dp = o.optDouble("dayChangePct", 0);
            row.setTextViewText(R.id.row_daypct, WidgetFmt.signedPct(dp));
            row.setTextColor(R.id.row_daypct, WidgetFmt.colorFor(dp));
        }

        if (o.isNull("dayChange")) {
            row.setTextViewText(R.id.row_daypnl, "—");
            row.setTextColor(R.id.row_daypnl, WidgetFmt.MUTED);
        } else {
            double dc = o.optDouble("dayChange", 0);
            row.setTextViewText(R.id.row_daypnl,
                    privacy ? WidgetFmt.MASK : WidgetFmt.signedMoney(dc, currency, 0));
            row.setTextColor(R.id.row_daypnl, WidgetFmt.colorFor(dc));
        }

        return row;
    }

    @Override
    public RemoteViews getLoadingView() {
        return null;
    }

    @Override
    public int getViewTypeCount() {
        return 1;
    }

    @Override
    public long getItemId(int position) {
        JSONObject o = positions.optJSONObject(position);
        return o != null ? o.optString("symbol", String.valueOf(position)).hashCode() : position;
    }

    @Override
    public boolean hasStableIds() {
        return true;
    }
}
