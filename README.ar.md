# الإدخال الصوتي في Filament

[English](README.md) · [التطبيق التجريبي](examples/demo/README.md) · [دليل التثبيت](docs/installation.md) · [الإصدار v0.1.1](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.1.1)

أضف الإملاء بالعربية والإنجليزية إلى حقول `TextInput` و`Textarea` في Filament. يعمل TinyASR محليًا داخل المتصفح ويبقى الصوت على الجهاز. يستطيع المستخدم مراجعة النص وتعديله وإدراجه والتراجع عن الإدراج.

**معاينة خاصة للإصدار v0.2.0** · تتوفر الإنجليزية في نسخة التطوير و[ملف المعاينة المحلي](docs/installation.md#private-preview). يدعم الإصدار المستقر v0.1.1 الإملاء بالعربية فقط.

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

## تجربة الإملاء باللغتين

افتح [التطبيق التجريبي](examples/demo/README.md) أو ثبّت [نسخة المعاينة](docs/installation.md#private-preview) في تطبيقك. ثبّت النموذجين على الخادم وسجّل الإضافة في لوحة التحكم كما في الخطوة الثانية أدناه.

```sh
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
```

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en', 'ar-Gulf', 'ar-SD'])
    ->voiceReviewBeforeInsert();
```

يختار المستخدم لغة الإملاء قبل كل تسجيل. تبقى العربية هي اللغة الافتراضية. لتفعيل الإنجليزية وحدها في حقل على لوحة بإعداداتها الافتراضية استخدم `->voiceLanguage('en')`. يخزّن المتصفح كل نموذج على حدة. راجع [إعدادات اللغات والأوامر](docs/languages.md).

## البدء السريع

### ١. تثبيت الحزمة ونموذج التعرّف على الكلام

نفّذ الأوامر التالية من المجلد الرئيسي لتطبيق Laravel. يحتاج Composer إلى صلاحية قراءة المستودع الخاص على GitHub. للتثبيت من ملف ZIP أو على خادم معزول عن الإنترنت، راجع [دليل التثبيت](docs/installation.md).

```sh
composer config repositories.voice-input vcs https://github.com/JoDeveloper/filament-voice-input.git
composer require 'jodeveloper/filament-voice-input:0.1.1'
php artisan voice-input:install
php artisan voice-input:verify
php artisan voice-input:doctor
```

وافق على التنزيل لتثبيت نموذج اللغة العربية (29.84 MiB) وكاشف النشاط الصوتي (1.85 MiB) على الخادم. تتضمن الحزمة ملفات المتصفح الجاهزة، فلا حاجة إلى تشغيل npm.

### ٢. تسجيل الإضافة في لوحة التحكم

استورد `VoiceInputPlugin` في أعلى ملف مزوّد اللوحة. أضف الاستدعاء التالي داخل الدالة `panel()` قبل إرجاع `$panel`.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()
        ->language('ar-SA')
        ->offline()
        ->reviewBeforeInsert()
);
```

اختر `ar` للعربية العامة. تستخدم الرموز `ar-SA` و`ar-KW` و`ar-AE` و`ar-BH` و`ar-OM` و`ar-QA` إعدادات مشتركة للهجات الخليجية مع نموذج اللغة نفسه.

للإملاء باللهجة السودانية استخدم `->voiceLanguage('ar-SD')`. لإتاحة اختيار اللهجة قبل كل تسجيل أضف `->voiceLanguages(['ar', 'ar-Gulf', 'ar-SD'])`. تشترك العربية العامة والخليجية والسودانية في نموذج واحد. راجع [اختيار اللهجة ومراجعة الأرقام](docs/arabic.md).

### ٣. تفعيل الإملاء في حقل

أضف الحقل التالي إلى مخطط النموذج. إذا كان لديك حقل نصي جاهز، يكفي أن تضيف إليه `->voiceInput()`.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->label('الملاحظات')
    ->voiceInput()
    ->voiceInsertMode('append')
    ->rows(4);
```

استخدم `->voiceInsertMode('cursor')` للإدراج عند المؤشر أو استبدال النص المحدد. يمكنك اختيار اللغة لكل حقل عبر `->voiceLanguage('ar')` واستبعاد الحقول الحساسة عبر `->voiceSensitive()`. راجع [خيارات الحقول والصلاحيات](docs/filament.md).

### ٤. تجربة الإملاء

اضغط أيقونة الميكروفون بجوار حقل **الملاحظات**، واسمح بالوصول إليه ثم تحدّث. اضغط **إيقاف** وراجع النص وعدّله، ثم اختر **إدراج النص** لإضافته إلى نهاية الملاحظات. استخدم **تراجع** لإلغاء الإدراج.

إذا ظهرت قراءتان مختلفتان لرقم طلب مثلًا، فقارن بينهما واستعد القراءة الأولى عند الحاجة. يمكنك تحويل عبارة مثل «مئة وخمسون ألف» إلى `150000` بالضغط على الاقتراح قبل الإدراج. **تحقّق من الأسماء والمبالغ والأرقام مع المتحدث** فقد يغفل المحرّك قيمة كاملة. اطّلع على [شاشة مراجعة الأرقام](docs/screenshots/identifier-review.png) و[نتائج اختبارات التعرّف](docs/recognition.md).

## الخصوصية والعمل دون اتصال

عند الاستخدام الأول ينزّل المتصفح ملفات النموذج والمحرّك من خادم التطبيق ويتحقق منها. بعد تخزينها مؤقتًا يمكنك الإملاء دون اتصال ما دامت الصفحة مفتوحة. عدّل النص أو انسخه قبل مغادرة الصفحة. عند عودة الاتصال اضغط **إدراج النص** لتحديث الحقل.

لا ترفع الحزمة الصوت إلى الخادم ولا تحفظ التسجيلات أو المسودات. قد يرسل Livewire **النص المدرج** فورًا إذا كان الحقل يحدّث بياناته مباشرة. راجع [الخصوصية](PRIVACY.md) و[العمل دون اتصال](docs/offline.md) و[إعدادات الأمان](SECURITY.md).

## حل المشكلات

أضف `<x-filament-voice-input::diagnostics />` إلى صفحة محمية بالصلاحيات لفحص الميكروفون ودعم المتصفح وحالة النموذج المخزّن.

| المشكلة | الخطوة الأولى |
| --- | --- |
| لا يظهر زر الميكروفون | تأكد من تسجيل الإضافة في اللوحة الحالية وتفعيل الإملاء في حقل نصي مسموح وقابل للتعديل. |
| لا يبدأ التسجيل | تحقّق من اتصال HTTPS وإذن الميكروفون للموقع. |
| يفشل التحقق من النموذج | شغّل `php artisan voice-input:verify` وتأكد من أن الخادم يرسل ملفات gzip الأصلية دون تغيير. |
| يتعذر الإملاء دون اتصال بعد الترقية | افتح اللوحة مع اتصال بالإنترنت وتحقّق من الملفات المحدّثة عبر صفحة التشخيص. |

## الأدلة

- [التثبيت والترقية والإزالة](docs/installation.md) · [استكشاف الأخطاء](docs/troubleshooting.md) · [النشر في المؤسسات](docs/enterprise-deployment.md)
- [معالجة العربية](docs/arabic.md) · [المحررات](docs/editors.md) · [الإعدادات والأحداث](docs/customization.md) · [أمثلة نخلة](docs/nakhla-integration.md)
- [بنية الحزمة](docs/architecture.md) · [الأداء](docs/performance.md) · [الاختبارات المحلية](CONTRIBUTING.md#local-verification) · [تقرير التحقق](docs/delivery.md) · [سجل التغييرات](CHANGELOG.md)

## الترخيص

تخضع الحزمة لترخيص [GPL-3.0-or-later](LICENSE). تشمل الحزمة [مصدر TinyASR بلغة Rust](third_party/tinyasr-source.tar.gz) و[تعديلات البث](third_party/tinyasr-streaming.patch) و[تعليمات بناء WASM](docs/wasm.md). تُثبّت ملفات النموذج بشكل منفصل. راجع [إشعارات الأطراف الثالثة](THIRD_PARTY_NOTICES.md) و[دليل التراخيص](docs/licensing.md) قبل توزيع الحزمة أو دمجها في تطبيق مغلق المصدر.
