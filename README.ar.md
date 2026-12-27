# الإدخال الصوتي في Filament

[English](README.md) · [نتائج الاختبار](docs/delivery.md) · [دليل نخلة](docs/nakhla-integration.md)

تتيح الحزمة إملاء النص العربي في حقول Filament. اضغط أيقونة الميكروفون، واسمح بالوصول إليه، ثم تحدّث. يمكنك الإيقاف المؤقت أو الإلغاء. عند الإيقاف راجع النص وعدّله قبل إدراجه عند المؤشر أو إضافته إلى النص الحالي. إذا حدّدت نصًا مسبقًا يمكنك استبداله بعد التأكيد. يظهر زر للتراجع بعد الإدراج.

**النسخة المرشّحة للإصدار v0.1.0-rc.1 جاهزة للتقييم.** راجع الأسماء والمبالغ وأرقام العقود بعناية. لم يطابق النظام الحالتين العدديتين في الاختبار بالصوت الاصطناعي، ولم تُقَس الدقة بعد مع متحدثين سعوديين وخليجيين في بيئة العمل.

![مراجعة النص في التطبيق التجريبي](docs/screenshots/review.png)

## المتطلبات

الحد الأدنى لهذا الإصدار هو PHP 8.3. تشمل الاختبارات Laravel 12 مع Filament 4 أو 5، وLaravel 13 مع Filament 5. يستخدم الإصدار الرابع Livewire 3 في الاختبارات والخامس Livewire 4. يلزم اتصال آمن عبر HTTPS أو عنوان محلي مثل `127.0.0.1` ومتصفح يدعم الميكروفون وWebAssembly SIMD وAudioWorklet وWeb Workers وWeb Crypto وفك ضغط gzip. يلزم Cache Storage للاستخدام دون اتصال.

## تثبيت النسخة المرشّحة

نفّذ الأوامر التالية من مجلد مشروع Laravel لتثبيت الإصدار المحدّد مع الإبقاء على سياسة الاستقرار لبقية الحزم.

```sh
composer require 'jodeveloper/filament-voice-input:0.1.0-rc.1'
php artisan voice-input:install --publish-config --no-model
php artisan voice-input:download ar
php artisan voice-input:verify
php artisan voice-input:doctor
```

يمكن أيضًا تشغيل `php artisan voice-input:install` والموافقة على تنزيل النموذج. للتثبيت من نسخة محلية راجع [دليل التثبيت](docs/installation.md).

للشبكات المعزولة جهّز الملفين `ar.tzf.gz` و`silero_vad.onnx.gz` على جهاز متصل باستخدام `node scripts/prepare-models.mjs` من مجلد الحزمة. انقلهما من `.work/tinyasr-assets` بالآلية المعتمدة ثم نفّذ الأمر التالي على الخادم.

```sh
php artisan voice-input:install --model-path=/srv/tinyasr-assets
php artisan voice-input:verify
php artisan voice-input:doctor
```

يتحقق المثبّت من الحجم والبصمة الرقمية SHA-256 قبل التفعيل. يجب تقديم الملفين المضغوطين كما هما دون فك الضغط التلقائي في الخادم الوسيط.

## ربط لوحة نخلة

أضف الإعداد التالي إلى مزود اللوحة. عرّف صلاحية `useVoiceInput` وفق نظام الصلاحيات في التطبيق.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()
        ->language('ar')->offline()->reviewBeforeInsert()
        ->showTimer()->showWaveform()->maxDuration(180)
        ->visible(fn (): bool => auth()->user()?->can('useVoiceInput') ?? false)
        ->excludeFields(['password', 'token', 'otp', 'card_number'])
);
```

لا يظهر الميكروفون إلا في الحقول المفعّلة. للتفعيل العام استخدم `enableForAllTextareas()` أو `enableForAllTextInputs()` بعد مراجعة الحقول. استبعد أي حقل حساس صراحةً باستخدام `voiceSensitive()`. لا تعتمد على إخفاء الزر لحماية البيانات في الخادم.

```php
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;

TextInput::make('title')->label('عنوان المهمة')->voiceInput();
Textarea::make('minutes')->label('محضر الاجتماع')
    ->voiceInput()->voiceInsertMode('append')
    ->voiceReviewBeforeInsert()->voiceMaxDuration(600)
    ->voiceDictionary(['نخله' => 'نخلة']);
VoiceTextarea::make('report')->label('تقرير زيارة ميدانية')->rows(6);
Textarea::make('restricted')->voiceSensitive();
```

## اللغة والمراجعة

توجد الإعدادات في `config/filament-voice-input.php`. ضع تصحيحات المصطلحات المشتركة في `config/voice-input-dictionary.php`. يُطبّق القاموس بعد التعرف محليًا، ويتجاهل المدخلات التي تحتوي على أرقام. لا تضع فيه بيانات سرية لأن المتصفح يستلم القاموس. يُفعّل `voiceNormalizeNumbers()` تحويل شكل الأرقام وفق `transcription.number_style`. لا يحوّل المبالغ المكتوبة بالكلمات إلى قيم مالية.

الأوامر الصوتية معطلة افتراضيًا. فعّل `voiceCommands()` في الحقول المناسبة ثم قل «أمر فاصلة» أو «أمر سطر جديد». يضيف `voiceAutoPunctuation()` نقطة في نهاية بعض العبارات العربية وينظّم المسافات. يمكن استعادة النص الأصلي في نافذة المراجعة عند تغييره.

## الخصوصية والعمل دون اتصال

تجري المعالجة على الجهاز. لا ترفع الحزمة الصوت ولا تحفظ التسجيلات أو المسودات. يصل النص المدرج إلى الخادم وفق إعدادات Livewire المعتادة وقد يُرسل فورًا في الحقول التفاعلية. يحتفظ المتصفح بملفات النموذج والمحرك فقط. لتفريغ المحرك بعد الجلسة فعّل `privacy_mode`. حذف النموذج من المتصفح إجراء مستقل.

أضف `<x-filament-voice-input::diagnostics />` إلى صفحة اللوحة. اختر «تنزيل النموذج» ثم «التحقق من النموذج». بعد ظهور الجاهزية أبقِ الصفحة مفتوحة وافصل الشبكة لتجربة الإملاء. يمكن تعديل النص أو نسخه أثناء الانقطاع. أعد الاتصال ثم اضغط زر الإدراج بنفسك. لا تُرسل الحزمة إجراءات معلّقة تلقائيًا. إغلاق الصفحة يفقد النص غير المدرج، وقد يحذف المتصفح ملفات النموذج عند انخفاض المساحة.

إذا تعذّر تشغيل الميكروفون فتحقق من HTTPS ومن إذن الموقع وأغلق البرامج الأخرى التي تستخدمه. إذا فشل التحقق من النموذج فأعد تنزيله وتحقق من المساحة ومن تهيئة الخادم. عند الترقية اختر الإصدار المثبّت في سجل النماذج باستخدام `voice-input:update ar --model-version=…`. لإلغاء التثبيت احذف النسخة المحلية من المتصفحات ثم نفّذ `php artisan voice-input:remove-model ar` وأزل تسجيل الإضافة واستدعاءات الحقول قبل إزالة حزمة Composer.

## الاختبار والترخيص

راجع [تشغيل المثال](examples/demo/README.md) و[الواجهات البرمجية](docs/filament.md) و[الإعدادات والأحداث](docs/customization.md) و[دعم المتصفحات](docs/browser-support.md) و[الاختبارات](docs/benchmarks.md) و[نشر المؤسسة](docs/enterprise-deployment.md). يخضع المشروع لترخيص GPL-3.0-or-later. يتطلب دمج الحزمة مع تطبيق مملوك مثل نخلة مراجعة قانونية لتوزيع ملفات المتصفح والنموذج وإتاحة المصدر المقابل، بما في ذلك الاستخدام الداخلي. راجع [دليل التراخيص](docs/licensing.md).
