# تثبيت الحزمة ونشرها

لتثبيت اللغتين معًا وتسجيل الإضافة في لوحة Filament، اتّبع [دليل البدء السريع](../README.ar.md#البدء-السريع). شغّل أوامر التثبيت من المجلد الرئيسي لمشروع Laravel.

## تثبيت لغة واحدة

للعربية وحدها، شغّل الأوامر التالية.

```sh
composer require 'jodeveloper/filament-voice-input:^0.4.2'
php artisan voice-input:install --language=ar --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

العربية هي اللغة الافتراضية. استخدم `->voiceInput()` دون قائمة اختيار اللغة.

للإنجليزية وحدها، استخدم الأوامر التالية واضبط لغة الحقل باستخدام `->voiceInput()->voiceLanguage('en')`.

```sh
composer require 'jodeveloper/filament-voice-input:^0.4.2'
php artisan voice-input:install --language=en --no-interaction
php artisan voice-input:verify en
php artisan voice-input:doctor --language=en
```

## الترقية من v0.3.1

لم تتغيّر النماذج. حدّث الحزمة في مشروعك واحفظ التغييرات في ملفّي
`composer.json` و`composer.lock` معًا.

```sh
composer require 'jodeveloper/filament-voice-input:^0.4.2'
```

على خادم توجد فيه النماذج السابقة في مساراتها الصحيحة، حدّث ملفات المتصفح.
**يتخطّى الخيار `--no-model` تنزيل النماذج وتثبيتها بالكامل.** يحتاج الإملاء
إلى نماذج مثبّتة مسبقًا أو مستعادة من نسخة محفوظة.

```sh
php artisan voice-input:install --no-model --force --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

للتحقق من اللغتين، استخدم `php artisan voice-input:verify --all` و
`php artisan voice-input:doctor --all`. احتفظ بإعدادات التطبيق الحالية.

## النشر في مجلد جديد

تنشئ الحزمة ملف `.gitignore` داخل `public/vendor/filament-voice-input`
يتجاهل نفسه والملفات المولّدة والنماذج، حتى بعد تبديل فروع Git. اترك ملف
`.gitignore` في جذر التطبيق كما هو.

عند النشر في مجلد إصدار جديد، احتفظ [بنسخة من ملفات النماذج بعد التحقّق منها](installation.md#preserve-models-across-deployments)
خارج مجلد الإصدار. ضع الملفات `ar.tzf.gz` و`en-ru-uk.tzf.gz` و`silero_vad.onnx.gz`
معًا في `/srv/tinyasr-assets`. استخدم مجلدات فعلية للملفات العامة وتجنّب
الروابط الرمزية. على جهاز بناء متصل بالشبكة، ثبّت الاعتماديات من ملف القفل.

```sh
composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction
```

انقل التطبيق مع مجلد `vendor/` إلى الخادم. شغّل الأوامر التالية قبل توجيه
الزيارات إلى الإصدار الجديد. تعمل هذه الأوامر دون اتصال. للعربية فقط، احذف
`--language=en` واستخدم أوامر التحقق الخاصة بالعربية أعلاه.

```sh
php artisan voice-input:install --language=ar --language=en \
  --model-path=/srv/tinyasr-assets --force --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

## استعادة نموذج مفقود أو تالف

إذا كانت ملفات التشغيل مفقودة، أعد نشرها بأمر الترقية أعلاه. على خادم متصل
بالشبكة، افحص النماذج المثبّتة ثم أعد تنزيل النموذج المتأثر. استبدل `ar` بـ
`en` لإصلاح الإنجليزية. على خادم معزول، أعد التثبيت باستخدام `--model-path`.

```sh
php artisan voice-input:models
php artisan voice-input:download ar --retries=3 --force
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

راجع [دليل التثبيت بالإنجليزية](installation.md) لتجهيز الملفات وفحص الخادم واستعادة ذاكرة المتصفح المؤقتة.
