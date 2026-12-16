from django.urls import path

from . import views

app_name = "mysite"

urlpatterns = [
    path("", views.homepage, name="home"),
    path("post/<slug:slug>/", views.post_detail, name="post-detail"),
]
