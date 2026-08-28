package com.local.ibkrportfolio;

import android.content.Intent;
import android.widget.RemoteViewsService;

public class PortfolioWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new PortfolioRemoteViewsFactory(getApplicationContext());
    }
}
