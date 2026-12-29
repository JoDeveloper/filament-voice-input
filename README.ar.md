# الإدخال الصوتي في Filament

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![License](https://img.shields.io/packagist/l/jodeveloper/filament-voice-input?label=License&color=64748b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE)

أضف **الإملاء بالعربية والإنجليزية** إلى حقول `TextInput` و`Textarea` في Filament. يحوّل TinyASR الكلام إلى نص داخل المتصفح باستخدام WebAssembly، ويبقى الصوت على جهاز المستخدم.

[English](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.md) · [دليل الحزمة](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [سجل التغييرات](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

## تجربة مباشرة

[**جرّب الإملاء داخل الحقل**](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) · [شاهد التسجيل (١٢ ثانية)](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/#recording) · [ملاحظات إصدار v0.3.1](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

تحدّث في أيّ من الحقلين وشاهد الموجة الصوتية أثناء الإملاء. أوقف التسجيل لإدراج النص، ثم استخدم التراجع إذا أردت استعادة القيمة السابقة. يمكنك مشاهدة التسجيل دون السماح باستخدام الميكروفون.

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

اضغط على الميكروفون وابدأ الإملاء. تظهر الكلمات داخل الحقل أثناء الكلام، ويتحرك مؤشر الصوت أسفل النص مع صوتك.

- **حقل النص القصير** — اضغط على زر **الإيقاف** الأحمر لإنهاء الإملاء.
- **حقل النص متعدد الأسطر** — يمكنك إيقاف التسجيل مؤقتًا واستئنافه، ثم الضغط على **تم** أسفل الحقل.

يُدرج النص العادي مباشرةً. اضغط **إلغاء** لتجاهل المسودة أو **تراجع** لاستعادة النص السابق بعد الإدراج. تظهر مراجعة الأرقام واستبدال النص المحمي داخل النموذج نفسه. لتفعيل المراجعة دائمًا على حقل محدد، استخدم `->voiceReviewBeforeInsert()`.

يتجاوز التفعيل التلقائي حقول البريد الإلكتروني. يمكنك تفعيل الإملاء صراحةً
لحقل بريد إلكتروني مؤهّل باستخدام `->voiceInput()`. تبقى حقول كلمات المرور
ورموز الوصول والأسرار ورموز التحقق لمرة واحدة ومفاتيح API مستبعدة، وكذلك
الحقول المعطّلة والمخفية وحقول القراءة فقط.

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-ar.png" width="592" alt="الإملاء العربي داخل حقل متعدد الأسطر مع مؤشر الصوت وأزرار التحكم أسفل النص">
</p>

للإملاء **دون اتصال**، حمّل نموذج كل لغة مرة واحدة وأنت متصل بالإنترنت وأبقِ الصفحة مفتوحة. تبقى المسودة على جهازك حتى تعاود الاتصال وتختار إدراج النص في حقل Livewire.

## تعبئة عدة حقول بتسجيل واحد

يتضمن فرع `main` غير المُصدَر مكوّنًا لتعبئة الحقول صوتيًا. يستخدم التعرّف المحلي نفسه والإضافة `VoiceInputPlugin` المسجّلة للإملاء. حدّد كل حقل مسموح به وأسماءه المنطوقة باستخدام `VoiceField`، ثم أضف `VoiceToForm` إلى مخطط Filament نفسه الذي يحتوي الحقول المستهدفة.

```php
use Filament\Forms\Components\TextInput;
use JoDeveloper\FilamentVoiceInput\VoiceField;
use JoDeveloper\FilamentVoiceInput\VoiceToForm;

$schema->components([
    VoiceToForm::make()->fields([
        VoiceField::text('name')->aliases(
            en: ['name', 'product name'],
            ar: ['الاسم', 'اسم المنتج'],
        ),
        VoiceField::decimal('price')
            ->aliases(en: ['price'], ar: ['السعر', 'بسعر'])
            ->units(['riyal', 'riyals', 'SAR', 'ريال', 'ريالات']),
        VoiceField::integer('quantity')->aliases(
            en: ['quantity', 'qty'],
            ar: ['الكمية'],
        ),
    ]),
    TextInput::make('name')->required(),
    TextInput::make('price')->numeric()->minValue(0)->step(0.01),
    TextInput::make('quantity')->numeric()->integer()->minValue(1),
]);
```

سجّل بالعربية أو الإنجليزية، أو اكتب تعليمات قصيرة أو الصقها. راجع القيم المقترحة وحدّد التغييرات المراد تطبيقها. تكون القيم الموجودة غير محددة تلقائيًا، ويبقى حفظ النموذج خطوة منفصلة. تُعالَج حقول النص والأرقام الظاهرة والقابلة للتحرير والمحددة صراحةً فقط. تُتجاوز المطابقات الملتبسة والحقول الحساسة. راجع الأسماء والمبالغ المكتشفة، وأبقِ التحقق من جهة الخادم والصلاحيات مفعّلين. وتظل المعاينة المباشرة للإملاء العادي متاحة كما هي.

هذه الميزة موجودة في فرع `main` ولم تُضمّن بعد في الإصدار المنشور `v0.3.1`. حدّث إلى إصدار يتضمنها قبل استخدام هذه الأصناف. وهي جزء من الحزمة `jodeveloper/filament-voice-input` ولا تحتاج إلى حزمة أو إضافة Filament إضافية.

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
