# تجربة الإدخال الصوتي

في حقل **تقرير زيارة ميدانية** اضغط الميكروفون واختر العربية أو العربية الخليجية أو العربية السودانية. جرّب «رقم الحوالة صفر صفر اتنين تمانية» وتأكّد من بقاء الصفرين في الاقتراح قبل إدراجه.

Use the **تقرير زيارة ميدانية** field to test the dialect picker. Each recording lets you choose general, Gulf or Sudanese Arabic. The other fields keep their existing settings.

This Laravel 13 / Filament 5 application consumes the package via a relative Composer path repository. Use PHP 8.4 with SQLite, intl and the usual Laravel extensions. The demo generates a local app key and runs without a permanent database. It has no authentication and uses local debugging settings. Bind it to loopback only.

From the package root, run the following.

```sh
node scripts/prepare-models.mjs
cd examples/demo
composer install
php artisan package:discover
php artisan filament:assets
php artisan voice-input:install --language=ar --language=en --model-path=../../.work/tinyasr-assets --force
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
php artisan serve --host=127.0.0.1 --port=8137 --no-reload
```

For an offline setup, supply the three verified gzip files in `.work/tinyasr-assets` from a controlled machine and install Composer dependencies from a local cache or mirror. Use `--force` when intentionally replacing an earlier published asset build.

Open [the Arabic panel](http://127.0.0.1:8137/voice-input). Use **ملاحظات بالعربية أو الإنجليزية** to choose English, Arabic, Gulf Arabic or Sudanese Arabic. The separate field report still offers the three Arabic choices. Check readiness in the diagnostics section, load the model, click the microphone next to a field and speak. Use the review dialog to edit, insert, cancel or copy. The validation action shows a notification without writing a record. The advanced section exercises nested repeaters, a builder, tabs and a slide-over. The separate [resource fixture](http://127.0.0.1:8137/voice-fixtures) uses request-local SQLite for automated integration checks.

افتح صفحة التجربة من الرابط المحلي. اختر «الإنجليزية» في حقل «ملاحظات بالعربية أو الإنجليزية» لتجربة الإملاء بالإنجليزية. نزّل النموذج مرة واحدة، واضغط رمز الميكروفون بجانب وصف المهمة. تحدّث ثم اختر «إيقاف» وراجع النص قبل إدراجه. جرّب الإلغاء وتأكد من بقاء النص الأصلي، ثم افصل الشبكة بعد جاهزية النموذج وجرّب الإملاء والنسخ. لا تستخدم بيانات حقيقية في هذا التطبيق التجريبي.

Open [the English voice-to-form demo](http://127.0.0.1:8137/voice-to-form?lang=en) and try the sample sentence. Review the proposed product details, apply the selected changes, then save separately.

جرّب [تعبئة النموذج بالصوت بالعربية](http://127.0.0.1:8137/voice-to-form?lang=ar) باستخدام الجملة المقترحة. راجع بيانات المنتج، ثم طبّق التغييرات التي اخترتها واحفظ النموذج في خطوة مستقلة.
