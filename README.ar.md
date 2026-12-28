# الإدخال الصوتي في Filament

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Total Packagist downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagist.org%2Fpackages%2Fjodeveloper%2Ffilament-voice-input%2Fstats.json&query=%24.downloads.total&label=Downloads&color=2563eb)](https://packagist.org/packages/jodeveloper/filament-voice-input/stats)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![License](https://img.shields.io/packagist/l/jodeveloper/filament-voice-input?label=License&color=64748b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE)

أضف **الإملاء بالعربية والإنجليزية** إلى حقول `TextInput` و`Textarea` في Filament. يحوّل TinyASR الكلام إلى نص داخل المتصفح باستخدام WebAssembly، ويبقى الصوت على جهاز المستخدم.

في الإصدار المجاني القادم يظهر النص بعد **إيقاف** التسجيل أو الضغط على **تم**.
تضيف حزمة **Pro** المدفوعة والمنفصلة عرض النص أثناء التحدث وتعبئة عدة حقول من
تسجيل واحد بالعربية أو الإنجليزية. ما زالت حزمة Pro قيد التطوير.

[English](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.md) · [دليل الحزمة](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [سجل التغييرات](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

## تجربة مباشرة

[**جرّب الإملاء داخل الحقل**](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) · [شاهد التسجيل (١٢ ثانية)](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/#recording) · [ملاحظات إصدار v0.3.1](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

يعرض الفيديو النسخ المباشر الذي كان متاحًا في الإصدارات السابقة حتى v0.3.1.
يمكنك مشاهدته دون السماح باستخدام الميكروفون.

## البدء السريع

استخدم [Filament 4 أو 5 مع PHP 8.3 أو أحدث](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md). يتطلب تشغيل الميكروفون اتصال HTTPS أو العمل على `localhost`.

### ١. تثبيت الحزمة والنماذج

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.1'
php artisan voice-input:install --language=ar --language=en --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

تثبّت هذه الأوامر اللغتين دون سؤال تفاعلي. للعربية وحدها، استخدم
[أوامر تثبيت العربية فقط](#تثبيت-العربية-فقط). تعمل الإعدادات الافتراضية دون
نشر ملف إعدادات أو إضافة مزوّد خدمة أو كتابة JavaScript مخصّص.

### ٢. تسجيل الإضافة

استورد `VoiceInputPlugin` في ملف مزوّد اللوحة، ثم استدعِ `plugin()` داخل الدالة `panel()`.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(VoiceInputPlugin::make());
```

### ٣. تفعيل الإملاء في حقل

فعّل الميكروفون باستخدام `->voiceInput()`. يمكنك إضافة `->voiceLanguages()` ليختار المستخدم اللغة قبل كل تسجيل.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en', 'ar-Gulf', 'ar-SD']);
```

اللغة الافتراضية هي العربية العامة، وتشترك مع الخليجية والسودانية في نموذج واحد. للإنجليزية نموذج مستقل. يمكنك ضبط [لغة الإملاء](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/languages.md) بمعزل عن لغة واجهة Laravel.

## الإملاء داخل الحقل

اضغط على الميكروفون وابدأ الإملاء. يتحرك مؤشر الصوت أسفل النص مع صوتك. بعد
الإيقاف أو الضغط على **تم** يظهر النص النهائي لإدراجه أو مراجعته.

- **حقل النص القصير** — اضغط على زر **الإيقاف** الأحمر لإنهاء الإملاء.
- **حقل النص متعدد الأسطر** — يمكنك إيقاف التسجيل مؤقتًا واستئنافه، ثم الضغط على **تم** أسفل الحقل.

يُدرج النص العادي بعد انتهاء التعرّف. اضغط **إلغاء** لتجاهل المسودة أو
**تراجع** لاستعادة النص السابق بعد الإدراج. تظهر مراجعة الأرقام واستبدال النص
المحمي داخل النموذج نفسه. لتفعيل المراجعة دائمًا على حقل محدد، استخدم
`->voiceReviewBeforeInsert()`.

يتجاوز التفعيل التلقائي حقول البريد الإلكتروني. يمكنك تفعيل الإملاء صراحةً
لحقل بريد إلكتروني مؤهّل باستخدام `->voiceInput()`. تبقى حقول كلمات المرور
ورموز الوصول والأسرار ورموز التحقق لمرة واحدة ومفاتيح API مستبعدة، وكذلك
الحقول المعطّلة والمخفية وحقول القراءة فقط.

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-ar.png" width="592" alt="الإملاء العربي داخل حقل متعدد الأسطر مع مؤشر الصوت وأزرار التحكم أسفل النص">
</p>

للإملاء **دون اتصال**، حمّل نموذج كل لغة مرة واحدة وأنت متصل بالإنترنت وأبقِ الصفحة مفتوحة. تبقى المسودة على جهازك حتى تعاود الاتصال وتختار إدراج النص في حقل Livewire.

## التثبيت والنشر

### تثبيت العربية فقط

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.1'
php artisan voice-input:install --language=ar --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

استخدم `->voiceInput()` دون قائمة اختيار اللغة. العربية هي اللغة الافتراضية.

### الترقية من v0.3.0

لم تتغيّر النماذج. حدّث الحزمة في مشروعك واحفظ التغييرات في ملفّي
`composer.json` و`composer.lock` معًا.

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.1'
```

على خادم **توجد فيه النماذج السابقة في مساراتها الصحيحة**، حدّث ملفات المتصفح.
**يتخطّى الخيار `--no-model` تنزيل النماذج وتثبيتها بالكامل.** يحتاج الإملاء
إلى نماذج مثبّتة مسبقًا أو مستعادة من نسخة محفوظة.

```sh
php artisan voice-input:install --no-model --force --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

للتحقق من اللغتين، استخدم `php artisan voice-input:verify --all` و
`php artisan voice-input:doctor --all`. احتفظ بإعدادات التطبيق الحالية.

### النشر في بيئة الإنتاج والتثبيت دون اتصال

تنشئ الحزمة ملف `.gitignore` داخل `public/vendor/filament-voice-input`
يتجاهل نفسه والملفات المولّدة والنماذج، حتى بعد تبديل فروع Git. اترك ملف
`.gitignore` في جذر التطبيق كما هو.

عند النشر في مجلد إصدار جديد، احتفظ [بنسخة من ملفات النماذج بعد التحقّق منها](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#preserve-models-across-deployments)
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

### استعادة نموذج مفقود أو تالف

إذا كانت ملفات التشغيل مفقودة، أعد نشرها بأمر الترقية أعلاه. على خادم متصل
بالشبكة، افحص النماذج المثبّتة ثم أعد تنزيل النموذج المتأثر. استبدل `ar` بـ
`en` لإصلاح الإنجليزية. على خادم معزول، أعد التثبيت باستخدام `--model-path`.

```sh
php artisan voice-input:models
php artisan voice-input:download ar --retries=3 --force
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

راجع [دليل التثبيت](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md) لتجهيز الملفات وفحص الخادم واستعادة ذاكرة المتصفح المؤقتة.

## الأدلة

- [خيارات الحقول والصلاحيات](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/filament.md)
- [اللهجات العربية ومراجعة الأرقام](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/arabic.md)
- [التخزين للعمل دون اتصال](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/offline.md) و[الخصوصية](https://github.com/JoDeveloper/filament-voice-input/blob/main/PRIVACY.md)
- [استكشاف الأخطاء وإصلاحها](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/troubleshooting.md)

## الترخيص

[GPL-3.0-or-later](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE) · [إشعارات الأطراف الثالثة](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) · [مصدر TinyASR وتعليمات البناء](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/wasm.md)
