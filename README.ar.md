# الإدخال الصوتي في Filament

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![License](https://img.shields.io/packagist/l/jodeveloper/filament-voice-input?label=License&color=64748b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE)

أضف **الإملاء بالعربية والإنجليزية** إلى حقول `TextInput` و`Textarea` في Filament. يحوّل TinyASR الكلام إلى نص داخل المتصفح باستخدام WebAssembly، ويبقى الصوت على جهاز المستخدم.

[English](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.md) · [دليل الحزمة](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [سجل التغييرات](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

## تجربة مباشرة

[**جرّب الإملاء داخل الحقل**](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) · [شاهد التسجيل (١٢ ثانية)](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/#recording) · [ملاحظات إصدار v0.3.0](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.3.0)

تحدّث في أيّ من الحقلين وشاهد الموجة الصوتية أثناء الإملاء. أوقف التسجيل لإدراج النص، ثم استخدم التراجع إذا أردت استعادة القيمة السابقة. يمكنك مشاهدة التسجيل دون السماح باستخدام الميكروفون.

## البدء السريع

استخدم [Filament 4 أو 5 مع PHP 8.3 أو أحدث](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md). يتطلب تشغيل الميكروفون اتصال HTTPS أو العمل على `localhost`.

### ١. تثبيت الحزمة والنماذج

```sh
composer require jodeveloper/filament-voice-input
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
```

وافق على التنزيل لتثبيت اللغتين. لتثبيت لغة واحدة أو ترقية نسخة سابقة، راجع [دليل التثبيت](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md).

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

اضغط على الميكروفون وابدأ الإملاء. تظهر الكلمات داخل الحقل أثناء الكلام، ويتحرك مؤشر الصوت أسفل النص مع صوتك.

- **حقل النص القصير** — اضغط على زر **الإيقاف** الأحمر لإنهاء الإملاء.
- **حقل النص متعدد الأسطر** — يمكنك إيقاف التسجيل مؤقتًا واستئنافه، ثم الضغط على **تم** أسفل الحقل.

يُدرج النص العادي مباشرةً. اضغط **إلغاء** لتجاهل المسودة أو **تراجع** لاستعادة النص السابق بعد الإدراج. تظهر مراجعة الأرقام واستبدال النص المحمي داخل النموذج نفسه. لتفعيل المراجعة دائمًا على حقل محدد، استخدم `->voiceReviewBeforeInsert()`.

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-ar.png" width="592" alt="الإملاء العربي داخل حقل متعدد الأسطر مع مؤشر الصوت وأزرار التحكم أسفل النص">
</p>

للإملاء **دون اتصال**، حمّل نموذج كل لغة مرة واحدة وأنت متصل بالإنترنت وأبقِ الصفحة مفتوحة. تبقى المسودة على جهازك حتى تعاود الاتصال وتختار إدراج النص في حقل Livewire.

## الأدلة

- [خيارات الحقول والصلاحيات](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/filament.md)
- [اللهجات العربية ومراجعة الأرقام](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/arabic.md)
- [التخزين للعمل دون اتصال](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/offline.md) و[الخصوصية](https://github.com/JoDeveloper/filament-voice-input/blob/main/PRIVACY.md)
- [استكشاف الأخطاء وإصلاحها](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/troubleshooting.md)

## الترخيص

[GPL-3.0-or-later](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE) · [إشعارات الأطراف الثالثة](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) · [مصدر TinyASR وتعليمات البناء](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/wasm.md)
