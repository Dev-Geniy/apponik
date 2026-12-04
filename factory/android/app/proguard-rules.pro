# Мост между страницей и приложением вызывается из JavaScript по имени.
-keepclassmembers class app.blockoapp.shell.MainActivity$Bridge { @android.webkit.JavascriptInterface <methods>; }
