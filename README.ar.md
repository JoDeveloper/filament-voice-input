# الإدخال الصوتي في Filament

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)

عبّئ عدة حقول في Filament من تسجيل واحد، أو أملِ النص في حقل `TextInput` أو `Textarea` بالعربية أو الإنجليزية أو بكلتيهما في التسجيل نفسه. عند تفعيل نموذجي اللغتين وتثبيتهما، يتعرّف TinyASR عليهما معًا دون قائمة لاختيار اللغة. يبقى الصوت على جهازك.

[**جرّب الإملاء في حقل واحد**](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/#dictation) · [جرّب تعبئة النموذج بالصوت](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) · [دليل الحزمة](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [English](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.md)

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-ar.png" width="592" alt="الإملاء بالعربية داخل حقل متعدد الأسطر مع مؤشر الصوت وأزرار التحكم">
</p>

## البدء السريع

تحتاج إلى [PHP 8.3 أو أحدث وFilament 4 أو 5](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md). يتطلب تشغيل الميكروفون استخدام HTTPS أو `localhost`.

### ١. ثبّت الحزمة ونماذج التعرّف على الكلام

شغّل الأوامر التالية من المجلد الرئيسي لمشروع Laravel. يثبّت Composer الحزمة،
ثم ينشر Artisan ملفات المتصفح وينزّل نموذجَي العربية والإنجليزية وملفات كاشف
الصوت TinyLID للتعرّف على الأسماء الإنجليزية القصيرة ضمن الكلام العربي.

```sh
composer require 'jodeveloper/filament-voice-input:^0.6.3'
php artisan voice-input:install --language=ar --language=en --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

إذا كنت تحتاج إلى العربية أو الإنجليزية فقط، فاتّبع [خطوات تثبيت لغة واحدة](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.ar.md#تثبيت-لغة-واحدة).

### ٢. سجّل الإضافة في اللوحة

استورد `VoiceInputPlugin` في ملف مزوّد اللوحة، ثم أضفها إلى `$panel` داخل الدالة `panel()`.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(VoiceInputPlugin::make());
```

### ٣. فعّل الإملاء في الحقل

أضف `->voiceInput()` إلى الحقل في مخطط النموذج. لاستخدام العربية والإنجليزية في التسجيل نفسه، فعّل اللغتين في الإضافة أو الحقل وثبّت حزمتَي النماذج. مثال ذلك

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en']);
```

لتفعيل اللغتين في اللوحة كلها، استخدم `VoiceInputPlugin::make()->languages(['ar', 'en'])` وثبّت النموذجين. تظهر العربية والإنجليزية معًا أثناء الكلام دون تبديل اللغة أو التوقف عند أسماء المنتجات. قد تتأخر المعاينة قليلًا وتتغير بعض الكلمات مع استمرارك في الحديث.

## خيارات الحقل

| المطلوب | أضف بعد `->voiceInput()` |
| --- | --- |
| اختيار الإنجليزية لغةً افتراضية | `->voiceLanguage('en')` |
| مراجعة كل مسودة قبل إدراجها | `->voiceReviewBeforeInsert()` |
| إضافة النص إلى نهاية المحتوى الحالي | `->voiceInsertMode('append')` |

في الإعداد الافتراضي، تبدأ الحقول بالعربية وحدها عند حذف `->voiceLanguages()`. فعّل `ar` و`en` في اللوحة أو الحقل وثبّت حزمتَي النموذج لاستخدام اللغتين معًا. يشرح [دليل اللغات](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/languages.md) الرجوع إلى النموذج المتاح ومراجعة النص.

يُدرج النص العادي عند انتهاء التسجيل. تظهر خطوة للمراجعة عند وجود أرقام أو عند استبدال نص يتطلب تأكيدًا.

تستبعد [إعدادات الحقول](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/filament.md) الحقول الحساسة والمخفية والمعطّلة وحقول القراءة فقط. يتخطّى التفعيل التلقائي حقول البريد الإلكتروني، ويمكن تفعيل الإملاء فيها يدويًا إذا كانت مؤهلة.

## تعبئة عدة حقول بالصوت

جرّب تعبئة النموذج [بالعربية](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) أو [بالإنجليزية](https://filament-voice-input-demo.jodeveloper8.workers.dev/) دون ميكروفون. اختر **استخدم المثال** ثم **مراجعة الحقول**. راجع اسم المنتج والسعر والكمية والملاحظات، ثم اختر **تطبيق المحدد**. لاستبدال قيمة موجودة، حدّد الحقل بنفسك.

**تعبئة النموذج بالصوت.** تظهر القيم التي يتعرّف عليها المتصفح في الحقول الفارغة المناسبة أثناء الكلام. يمكن ظهور العربية والإنجليزية معًا، بما في ذلك أسماء المنتجات الإنجليزية القصيرة داخل جملة عربية. قد تتغير المعاينة مع استمرار التعرّف. أوقف التسجيل لمراجعة الاقتراحات المكتملة، ثم اختر **تطبيق المحدد** لتحديث Livewire. تبقى القيم الموجودة محمية حتى تختار استبدالها. عند الإلغاء، تُمحى معاينة الصوت وتبقى تعديلاتك اليدوية.

جرّب قول «الاسم Blue Rose السعر عشرون والكمية ثلاثة» أو «أضف منتج اسمه iPhone 15 Pro بسعر ٣٥٠٠ والكمية ١». يشرح [دليل تعبئة النموذج بالصوت](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/voice-to-form.ar.md) كيفية مراجعة الحقول وتطبيقها.

**الإملاء في حقل واحد.** جرّب «جرب Zoom ثم Teams من فضلك» أو «أريد شراء iPhone 15 Pro باللون الأسود» في [العرض المباشر](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/#dictation). لاحظ ظهور اللغتين أثناء التسجيل وراجع الأسماء والأرقام في النص النهائي.

## النشر والعمل دون اتصال

- **النشر في مجلد جديد** — يتجاهل Git الملفات المولّدة في `public/vendor/filament-voice-input`. [استعد النماذج أو ثبّتها](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.ar.md#النشر-في-مجلد-جديد) قبل تشغيل الإصدار الجديد. استخدم `--model-path` للتثبيت من نسخة محلية.
- **الترقية** — [رقِّ إلى v0.6.3](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.ar.md#الترقية-إلى-v063). يستخدم الإملاء باللغتين في الحقل المفرد وتعبئة النموذج حزمتَي النماذج نفسيهما المتاحتين منذ v0.5.0.
- **الإملاء دون اتصال** — [حمّل نموذج كل لغة](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/offline.md) أثناء الاتصال بالإنترنت وأبقِ الصفحة مفتوحة. أعِد الاتصال قبل إدراج المسودة في حقل Livewire.

[استعادة النماذج المفقودة](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.ar.md#استعادة-نموذج-مفقود-أو-تالف) · [حل المشكلات](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/troubleshooting.md) · [الخصوصية](https://github.com/JoDeveloper/filament-voice-input/blob/main/PRIVACY.md) · [سجل التغييرات](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

---

[ترخيص GPL-3.0-or-later](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE) · [إشعارات الأطراف الثالثة](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) · [مصدر TinyASR وتعليمات البناء](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/wasm.md)
