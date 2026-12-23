from django.urls import path, re_path

from . import views

app_name = "mysite"

urlpatterns = [
    path("api/etfs/", views.api_etf_list, name="api-etf-list"),
    path("api/etfs/compare/", views.api_etf_compare, name="api-etf-compare"),
    path("api/etfs/<str:ticker>/", views.api_etf_detail, name="api-etf-detail"),
    path("api/simulate/", views.api_simulate, name="api-simulate"),
    path("api/ai/status/", views.api_ai_status, name="api-ai-status"),
    path("api/ai/recommend/", views.api_ai_recommend, name="api-ai-recommend"),
    path("api/ai/followup/", views.api_ai_followup, name="api-ai-followup"),
    re_path(r"^api(?:/.*)?$", views.api_not_found, name="api-not-found"),
    path("assets/<path:path>", views.spa_asset, name="spa-asset"),
    re_path(r"^(?!api(?:/|$)|admin(?:/|$)|static(?:/|$)).*$", views.spa_index, name="spa-index"),
]
