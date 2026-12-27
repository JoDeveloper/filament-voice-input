# Nakhla integration example

This illustrative schema shows how an Arabic enterprise panel could use the package. It makes no claim of deployment or endorsement by any organization.

This package can be used by Nakhla as a reusable Filament plugin. Nakhla
specific terminology belongs in the host application's configuration, not in
the package core.

## Panel setup

```php
use Filament\Panel;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

public function panel(Panel $panel): Panel
{
    return $panel->plugins([
        VoiceInputPlugin::make()
            ->language('ar')
            ->offline()
            ->showTimer()
            ->showWaveform()
            ->reviewBeforeInsert()
            ->maxDuration(180)
            ->excludeFields([
                'password', 'password_confirmation', 'api_key', 'token',
                'secret', 'payment_card', 'otp',
            ])
            ->visible(fn (): bool => auth()->user()?->can('useVoiceInput') ?? false),
    ]);
}
```

For a panel with strict authorization, prefer the panel `visible()` closure and
repeat the permission check on sensitive resources. A field closure remains
useful when permission depends on the record:

```php
Textarea::make('meeting_minutes')
    ->label('محضر الاجتماع')
    ->voiceInput(fn (): bool => auth()->user()?->can('editMeetingMinutes') ?? false)
    ->voiceLanguage('ar')
    ->voiceReviewBeforeInsert()
    ->voiceConfirmBeforeReplace();
```

## Nakhla dictionary

Create `config/voice-input-dictionary.php` in the host application:

```php
<?php

return [
    'نخله' => 'نخلة',
    'المركز الوطني للنخيل والتمور' => 'المركز الوطني للنخيل والتمور',
    'سوسة النخيل الحمراء' => 'سوسة النخيل الحمراء',
    'الإرشاد الزراعي' => 'الإرشاد الزراعي',
    'الزيارات الميدانية' => 'الزيارات الميدانية',
    'إدارة المشاريع' => 'إدارة المشاريع',
    'مؤشرات الأداء' => 'مؤشرات الأداء',
    'محضر اجتماع' => 'محضر اجتماع',
    'برنامج التحول الرقمي' => 'برنامج التحول الرقمي',
    'NCPD' => 'NCPD',
    'KPI' => 'KPI',
];
```

These are local phrase replacements after recognition. They are not a native
TinyASR vocabulary and should never be used to silently change financial
amounts, contract numbers, or identifiers. Keep review enabled for those
fields. Field dictionaries can be narrower than the application dictionary:

```php
Textarea::make('field_report')
    ->label('تقرير زيارة ميدانية')
    ->voiceInput()
    ->voiceDictionary([
        'المزرعه' => 'المزرعة',
        'نخله' => 'نخلة',
    ]);
```

## Suggested Nakhla field policy

Enable voice input on narrative fields such as descriptions, comments,
recommendations, meeting minutes, and field reports. Keep it disabled on
authentication fields, payment and identity fields, API credentials, OTPs,
hidden state, read-only summaries, and fields whose values trigger an action.
Use a review step before saving official records.

The package inserts plain text into the existing Filament field and lets the
host application validate and submit it through its normal Livewire workflow.
It does not create a table, add a migration, persist audio, or submit an action
from speech.

## Enterprise rollout

For Nakhla's internal or air-gapped environments, follow
[enterprise deployment](enterprise-deployment.md). Publish the assets under
the Nakhla origin, install the verified Arabic model on the server, and let
users install the same revision into browser Cache Storage from an approved
internal page. Verify that the Nakhla CSP allows the locally generated worker,
AudioWorklet, and WASM module. Keep TinyASR notices and corresponding source
available with the deployment bundle.

## Acceptance checks for Nakhla

Before production rollout, test Arabic RTL and dark mode in each Nakhla panel,
create/edit pages, relation managers, repeaters, nested repeaters, wizard
steps, action modals, and slide-over forms. Confirm that cancellation keeps the
original value, insertion dispatches the expected Livewire state event, model
cache removal reports not-ready, and no audio request appears in the browser
network panel. Record benchmark results for the actual microphones and speech
styles used by Nakhla. Do not substitute the package's synthetic benchmark for
Saudi or Gulf dialect testing.

## ملخص عربي

يمكن لنظام نخلة تفعيل الإملاء في حقول الوصف والملاحظات ومحاضر الاجتماعات
والتقارير الميدانية، مع إبقائه معطّلًا في كلمات المرور والرموز وبيانات الدفع
والحقول التي تنفذ إجراءات. استخدم `visible()` للصلاحية العامة وشرطًا داخل
`voiceInput()` للصلاحية الخاصة بالسجل.

ضع مصطلحات نخلة في `config/voice-input-dictionary.php`، واعتبرها تصحيحًا محليًا
بعد التعرف لا قاموسًا داخل النموذج. أبقِ المراجعة مفعلة للأرقام والمعرّفات،
واختبر RTL والتكرارات والنوافذ المنبثقة وغياب الشبكة قبل النشر.
