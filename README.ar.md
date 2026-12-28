# الإدخال الصوتي في Filament

[English](README.md) · [التطبيق التجريبي](examples/demo/README.md) · [إعدادات اللغات](docs/languages.md) · [دليل التثبيت](docs/installation.md)

**الإملاء بالعربية والإنجليزية في نماذج Filament.** أضف زر الميكروفون إلى حقول `TextInput` و`Textarea`. يحوّل TinyASR الكلام إلى نص داخل المتصفح باستخدام WebAssembly، ويبقى الصوت على جهاز المستخدم. يمكن للمستخدم مراجعة النص وتعديله قبل إدراجه والتراجع عن الإدراج بعد ذلك.

| النسخة | لغات الإملاء | طريقة التجربة |
| --- | --- | --- |
| **v0.2.0-alpha.1** · معاينة خاصة | الإنجليزية والعربية، بما فيها الخليجية والسودانية | [التطبيق التجريبي المحلي](examples/demo/README.md) أو الفرع الخاص `main` |
| **[v0.1.1](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.1.1)** · إصدار مستقر | العربية | ثبّت الإصدار المستقر |

تتبع لغة الواجهة إعدادات Laravel، ويمكن اختيار لغة الإملاء بشكل مستقل. يخزّن المتصفح نموذج كل لغة على حدة [للإملاء دون اتصال](docs/offline.md).

| الإملاء في نموذج Filament | مراجعة النص قبل إدراجه |
| --- | --- |
| [![ظهور النص العربي أثناء الإملاء](docs/screenshots/recording.png)](docs/screenshots/recording.png) | [![تعديل النص العربي في نافذة المراجعة](docs/screenshots/review.png)](docs/screenshots/review.png) |

## المتطلبات

- استخدم PHP 8.3 أو أحدث مع إحدى [التركيبات التي اجتازت الاختبارات](docs/compatibility.md) في الجدول أدناه.
- افتح التطبيق عبر HTTPS أو `localhost` واسمح باستخدام الميكروفون. يحتاج المتصفح إلى دعم WebAssembly SIMD وWeb Workers وWeb Audio وAudioWorklet وWeb Crypto وفك ضغط gzip. يتطلب العمل دون اتصال دعم Cache Storage أيضًا. راجع [دعم المتصفحات](docs/browser-support.md).

| Laravel | Filament | Livewire |
| --- | --- | --- |
| 12 | 4 | 3 |
| 12 أو 13 | 5 | 4 |

## البدء السريع

### ١. اختيار النسخة

نفّذ هذا الأمر من المجلد الرئيسي لتطبيق Laravel، ثم اختر **إحدى طريقتَي التثبيت** أدناه. يحتاج Composer إلى صلاحية قراءة المستودع الخاص. للتثبيت من ملف ZIP أو على خادم معزول عن الإنترنت، راجع [دليل التثبيت](docs/installation.md).

```sh
composer config repositories.voice-input vcs https://github.com/JoDeveloper/filament-voice-input.git
```

**العربية والإنجليزية · معاينة خاصة**

استخدم `dev-main` لتجربة فرع التطوير الحالي. احفظ ملف `composer.lock` في مستودع تطبيقك لتثبيت النسخة التي اختبرتها.

```sh
composer require 'jodeveloper/filament-voice-input:dev-main'
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

للإنجليزية وحدها، استخدم `--language=en` فقط عند التثبيت. استبدل `--all` بالخيار `--language=en` في أمرَي التحقّق، واختر `->language('en')` عند تسجيل الإضافة في اللوحة أدناه.

**العربية · الإصدار المستقر v0.1.1**

```sh
composer require 'jodeveloper/filament-voice-input:0.1.1'
php artisan voice-input:install
php artisan voice-input:verify
php artisan voice-input:doctor
```

وافق على التنزيل لتثبيت النماذج المختارة على خادمك. حجم نموذج العربية 29.84 MiB ونموذج الإنجليزية 31.85 MiB، ويشتركان في كاشف النشاط الصوتي بحجم 1.85 MiB. تتضمن الحزمة ملفات المتصفح الجاهزة، فلا حاجة إلى تشغيل npm.

### ٢. تسجيل الإضافة في لوحة التحكم

استورد `VoiceInputPlugin` في ملف مزوّد اللوحة وأضف الإضافة إلى `$panel` داخل الدالة `panel()`. العربية هي اللغة الافتراضية في النسختين.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()
        ->language('ar')
        ->offline()
        ->reviewBeforeInsert()
);
```

### ٣. تفعيل الإملاء في حقل

أضف `->voiceInput()` إلى حقل نصي قابل للتعديل. يعمل المثال التالي في النسختين.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->label('الملاحظات')
    ->voiceInput()
    ->voiceInsertMode('append')
    ->rows(4);
```

**في نسخة المعاينة ثنائية اللغة**، استخدم الحقل التالي بدلًا من السابق ليختار المستخدم لغة الإملاء قبل كل تسجيل.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->label('الملاحظات')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en', 'ar-Gulf', 'ar-SD'])
    ->voiceInsertMode('append')
    ->rows(4);
```

لتفعيل الإنجليزية وحدها في حقل على لوحة بإعداداتها الافتراضية، استخدم `->voiceLanguage('en')` مكان `->voiceLanguages(...)`. راجع [الأوامر الإنجليزية ورموز المناطق](docs/languages.md).

اختر `ar` للعربية العامة و`ar-Gulf` للخليجية و`ar-SD` للسودانية. تشترك الخيارات الثلاثة في نموذج واحد. راجع [اللهجات العربية ومراجعة الأرقام](docs/arabic.md).

استخدم `->voiceInsertMode('cursor')` للإدراج عند المؤشر أو استبدال النص المحدد. لاستبعاد الحقول الحساسة استخدم `->voiceSensitive()`. راجع [خيارات الحقول والصلاحيات](docs/filament.md).

### ٤. تجربة الإملاء

اضغط أيقونة الميكروفون بجوار حقل **الملاحظات**، واسمح بالوصول إليه ثم تحدّث. اضغط **إيقاف** وراجع النص وعدّله، ثم اختر **إدراج النص** لإضافته إلى نهاية الملاحظات. استخدم **تراجع** لإلغاء الإدراج.

عند الإملاء بالإنجليزية، ينبّهك المحرّك إلى الأعداد المكتوبة بالكلمات لمراجعتها ويُبقيها كما هي. بالعربية، يمكنك تحويل عبارة مثل «مئة وخمسون ألف» إلى `150000` بالضغط على الاقتراح قبل الإدراج. إذا ظهرت قراءتان لرقم طلب مثلًا، فقارن بينهما واستعد القراءة الأولى عند الحاجة. **تحقّق من الأسماء والمبالغ والأرقام مع المتحدث** فقد يغفل المحرّك قيمة كاملة. اطّلع على [شاشة مراجعة الأرقام](docs/screenshots/identifier-review.png) و[نتائج اختبارات التعرّف](docs/recognition.md).

## الخصوصية والعمل دون اتصال

قبل قطع الاتصال، افتح اللوحة ونزّل نموذج كل لغة تحتاج إليها. يتحقق المتصفح من ملفات النموذج والمحرّك التي ينزّلها من خادم التطبيق. بعد تخزينها مؤقتًا يمكنك الإملاء دون اتصال ما دامت الصفحة مفتوحة. عدّل النص أو انسخه قبل مغادرة الصفحة. عند عودة الاتصال اضغط **إدراج النص** لتحديث الحقل.

لا ترفع الحزمة الصوت إلى الخادم ولا تحفظ التسجيلات أو المسودات. قد يرسل Livewire **النص المدرج** فورًا إذا كان الحقل يحدّث بياناته مباشرة. راجع [الخصوصية](PRIVACY.md) و[العمل دون اتصال](docs/offline.md) و[إعدادات الأمان](SECURITY.md).

## حل المشكلات

أضف `<x-filament-voice-input::diagnostics />` إلى صفحة محمية بالصلاحيات لفحص الميكروفون ودعم المتصفح وحالة النموذج المخزّن.

| المشكلة | الخطوة الأولى |
| --- | --- |
| لا يظهر زر الميكروفون | تأكد من تسجيل الإضافة في اللوحة الحالية وتفعيل الإملاء في حقل نصي مسموح وقابل للتعديل. |
| لا يبدأ التسجيل | تحقّق من اتصال HTTPS وإذن الميكروفون للموقع. |
| يفشل التحقق من النموذج | شغّل `php artisan voice-input:verify ar` للعربية أو `php artisan voice-input:verify en` للإنجليزية. تأكد من أن الخادم يرسل ملفات gzip الأصلية دون تغيير. |
| يتعذر الإملاء دون اتصال بعد الترقية | افتح اللوحة مع اتصال بالإنترنت وتحقّق من الملفات المحدّثة عبر صفحة التشخيص. |

## الأدلة

- [التثبيت والترقية والإزالة](docs/installation.md) · [استكشاف الأخطاء](docs/troubleshooting.md) · [النشر في المؤسسات](docs/enterprise-deployment.md)
- [معالجة العربية](docs/arabic.md) · [المحررات](docs/editors.md) · [الإعدادات والأحداث](docs/customization.md) · [أمثلة نخلة](docs/nakhla-integration.md)
- [بنية الحزمة](docs/architecture.md) · [الأداء](docs/performance.md) · [الاختبارات المحلية](CONTRIBUTING.md#local-verification) · [تقرير الإصدار v0.1.1](docs/delivery.md) · [سجل التغييرات](CHANGELOG.md)

## الترخيص

تخضع الحزمة لترخيص [GPL-3.0-or-later](LICENSE). تشمل الحزمة [مصدر TinyASR بلغة Rust](third_party/tinyasr-source.tar.gz) و[تعديلات البث](third_party/tinyasr-streaming.patch) و[تعليمات بناء WASM](docs/wasm.md). تُثبّت ملفات النموذج بشكل منفصل. راجع [إشعارات الأطراف الثالثة](THIRD_PARTY_NOTICES.md) و[دليل التراخيص](docs/licensing.md) قبل توزيع الحزمة أو دمجها في تطبيق مغلق المصدر.
