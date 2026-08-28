package com.local.ibkrportfolio;

import android.graphics.Color;

import java.text.NumberFormat;
import java.util.Currency;
import java.util.Locale;

/** Shared number/colour formatting for the widget. */
final class WidgetFmt {
    static final int POS = Color.parseColor("#22C55E");
    static final int NEG = Color.parseColor("#F87171");
    static final int MUTED = Color.parseColor("#8A919E");
    static final String MASK = "••••";

    private WidgetFmt() {}

    static String money(double value, String code, int frac) {
        try {
            NumberFormat nf = NumberFormat.getCurrencyInstance(Locale.getDefault());
            nf.setCurrency(Currency.getInstance(code));
            nf.setMaximumFractionDigits(frac);
            nf.setMinimumFractionDigits(frac);
            return nf.format(value);
        } catch (Exception e) {
            return code + " " + Math.round(value);
        }
    }

    static String signedMoney(double value, String code, int frac) {
        return (value >= 0 ? "+" : "−") + money(Math.abs(value), code, frac);
    }

    static String signedPct(double fraction) {
        return String.format(Locale.getDefault(), "%+.1f%%", fraction * 100);
    }

    static int colorFor(double v) {
        return v > 0 ? POS : v < 0 ? NEG : MUTED;
    }
}
