# تثبيت الحزمة ونشرها

لتثبيت اللغتين معًا وتسجيل الإضافة في لوحة Filament، اتّبع [دليل البدء السريع](../README.ar.md#البدء-السريع). شغّل أوامر التثبيت من المجلد الرئيسي لمشروع Laravel.

## تثبيت لغة واحدة

للعربية وحدها، شغّل الأوامر التالية.

```sh
composer require 'jodeveloper/filament-voice-input:^0.6.3'
php artisan voice-input:install --language=ar --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

العربية هي اللغة الافتراضية. استخدم `->voiceInput()` دون قائمة اختيار اللغة.

للإنجليزية وحدها، استخدم الأوامر التالية واضبط لغة الحقل باستخدام `->voiceInput()->voiceLanguage('en')`.

```sh
composer require 'jodeveloper/filament-voice-input:^0.6.3'
php artisan voice-input:install --language=en --no-interaction
php artisan voice-input:verify en
php artisan voice-input:doctor --language=en
```

## الترقية إلى v0.6.3

حدّث الاعتماد في بيئة التطوير واحفظ ملفّي Composer ضمن إصدار التطبيق.

```sh
composer require 'jodeveloper/filament-voice-input:^0.6.3'
```

يعرض الإصدار 0.6.3 معاينة القيم التي يتعرّف عليها في الحقول الفارغة المناسبة أثناء الكلام. ويحافظ على القيم الموجودة، ولا يرسل تحديثات المعاينة إلى Livewire حتى يختار المستخدم **تطبيق المحدد**. حدّث ملفات المتصفح والبيان المنشورة دون تنزيل النماذج:

```sh
php artisan voice-input:install --no-model --force --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

لم تتغير ملفات النماذج عن v0.5.0. إذا كان أحد النموذجين المطلوبين مفقودًا،
ثبّته أو استعده باتباع خطوات استعادة النماذج أدناه.

إذا تعذّر تحميل أحد النموذجين المطلوبين، يستخدم الإملاء النموذج المتاح، ولن
يتعرّف في ذلك التسجيل على اللغة المفقودة. إذا لم يتوفر أي نموذج، استعد
الحزمتين قبل التسجيل. يبقى الإملاء بالعربية وحدها هو الإعداد الافتراضي.
لتفعيل الإملاء باللغتين في حقل واحد، اضبطهما في الإضافة أو الحقل كما يوضح
[دليل اللغات](languages.md).

تعرض المعاينة العربية والإنجليزية معًا أثناء الكلام، مع تأخير قصير للتعرّف.
قد تتغير الكلمات مع وصول المزيد من الصوت، وقد يصحح النص عند انتهاء التسجيل.
تكلّم بطبيعتك، واذكر أسماء المنتجات الإنجليزية القصيرة ضمن الجملة العربية.
راجع الأسماء والأرقام قبل استخدام النص. يحتفظ المتصفح بصوت التسجيل
مؤقتًا في الذاكرة حتى المدة المحددة للحقل
أو النموذج، ثم يمسحه بعد المعالجة أو الإلغاء.

تعرض تعبئة النموذج بالصوت معاينة القيم المؤهلة في الحقول الفارغة أثناء
التسجيل. تبقى القيم مؤقتة حتى المراجعة واختيار **تطبيق المحدد**. لا يرسل
المكوّن أحداث الإدخال أو التغيير أثناء المعاينة. يمحو الإلغاء أو المسح أو
إلغاء تحديد الاقتراح أو الكتابة فوقه تلك المعاينة. ويحافظ على القيم التي
أدخلها المستخدم يدويًا. لا تتغير قيمة موجودة ما لم يختر المستخدم استبدالها.

عند إنشاء مجلد إصدار جديد أو النشر على خادم معزول، اتّبع [خطوات حفظ النماذج
للنشر](installation.md#preserve-models-across-deployments) وثبّتها من المجلد
المحلي.

## الترقية إلى v0.5.0

لم تتغيّر النماذج. حدّث الحزمة في مشروعك واحفظ التغييرات في ملفّي
`composer.json` و`composer.lock` معًا.

```sh
composer require 'jodeveloper/filament-voice-input:^0.5.0'
```

تستخدم تعبئة النموذج بالصوت الآن نموذجي العربية والإنجليزية وTinyLID.
ثبّت الحزمتين لاستخدام الإملاء الثنائي، حتى لو كان التطبيق يستخدم العربية فقط
قبل الترقية. يتضمن تنزيل حزمة الإنجليزية نموذج TinyLID.

```sh
php artisan voice-input:install --language=ar --language=en --force --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

عند إنشاء مجلد إصدار جديد أو النشر على خادم معزول، اتّبع [خطوات حفظ النماذج
للنشر](installation.md#preserve-models-across-deployments) وثبّتها من المجلد
المحلي. إذا كنت ستستخدم الإملاء العادي بالعربية فقط، ثبّت نموذج العربية
وتحقق منه وحده.

يتخطّى الخيار `--no-model` تثبيت النماذج وتنزيلها، بما في ذلك نسخها من
`--model-path`. استخدمه فقط إذا كانت النماذج المطلوبة موجودة بالفعل في مجلد
النشر العام. وإلا فقد ينجح الأمر دون وجود الملفات التي يحتاج إليها الإملاء.

## النشر في مجلد جديد

تنشئ الحزمة ملف `.gitignore` داخل `public/vendor/filament-voice-input`
يتجاهل نفسه والملفات المولّدة والنماذج، حتى بعد تبديل فروع Git. اترك ملف
`.gitignore` في جذر التطبيق كما هو.

عند النشر في مجلد إصدار جديد، احتفظ [بنسخة من ملفات النماذج بعد التحقّق منها](installation.md#preserve-models-across-deployments)
خارج مجلد الإصدار. ضع الملفات `ar.tzf.gz` و`en-ru-uk.tzf.gz` و`tinylid.bin.gz` و`silero_vad.onnx.gz`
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
بالشبكة، افحص النماذج المثبّتة ثم أعد تنزيل الحزمة المتأثرة. يتضمن إصلاح
حزمة `en` تنزيل نموذج الإنجليزية وTinyLID. على خادم معزول، أعد التثبيت
باستخدام `--model-path`.

```sh
php artisan voice-input:models
php artisan voice-input:download ar --retries=3 --force
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

راجع [دليل التثبيت بالإنجليزية](installation.md) لتجهيز الملفات وفحص الخادم واستعادة ذاكرة المتصفح المؤقتة.
