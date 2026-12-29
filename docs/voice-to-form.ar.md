# تعبئة عدة حقول بالصوت

[البدء السريع](../README.ar.md#البدء-السريع) · [تشغيل المثال محليًا](../examples/demo/README.md) · [English](voice-to-form.md)

تتوفّر هذه الميزة في فرع `main` فقط. إذا كنت تستخدم الإصدار `v0.3.1` فلن تجد فيه المكوّن `VoiceToForm`. يستخدم المكوّن إضافة `VoiceInputPlugin` نفسها.

## جرّب إدخال منتج

قل الجملة التالية أو الصقها في المسودة، ثم اضغط **مراجعة الحقول**.

> أضف منتج اسمه آيفون 15 بسعر ٣٥٠٠ ريال والكمية ٢٠ وملاحظات هاتف جديد

| اسم المنتج | السعر | الكمية | الملاحظات |
| --- | --- | --- | --- |
| آيفون 15 | 3500 | 20 | هاتف جديد |

## إعداد النموذج

استورد الأصناف في أعلى الملف. ضع `VoiceToForm` والحقول التي سيعبّئها في مخطط النموذج نفسه. تحدّد `aliases()` العبارات التي تسبق قيمة كل حقل.

```php
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Textarea;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\VoiceField;
use JoDeveloper\FilamentVoiceInput\VoiceToForm;

public function form(Schema $schema): Schema
{
    return $schema
        ->statePath('data')
        ->components([
            VoiceToForm::make()->fields([
                VoiceField::text('name')->aliases(
                    en: ['name', 'product name', 'named'],
                    ar: ['الاسم', 'اسم المنتج', 'اسمه'],
                ),
                VoiceField::decimal('price')
                    ->aliases(en: ['price', 'priced at'], ar: ['السعر', 'بسعر'])
                    ->units(['riyal', 'riyals', 'SAR', 'ريال', 'ريالات']),
                VoiceField::integer('quantity')->aliases(
                    en: ['quantity', 'qty'],
                    ar: ['الكمية', 'كمية'],
                ),
                VoiceField::text('notes')->aliases(en: ['notes'], ar: ['ملاحظات']),
            ]),
            TextInput::make('name')->required(),
            TextInput::make('price')->numeric()->minValue(0)->step(0.01),
            TextInput::make('quantity')->numeric()->integer()->minValue(1),
            Textarea::make('notes')->rows(3),
        ]);
}
```

## مراجعة القيم وحفظها

1. راجع الأسماء والمبالغ. يعرض المكوّن الحقول التي عرّفتها وكانت ظاهرة وقابلة للتعديل. يتجاوز الحقول الحساسة والمستبعدة وأي تطابق ملتبس.
2. حدّد القيم المطلوبة واضغط **تطبيق المحدد**. لاستبدال قيمة موجودة، اختر الحقل بنفسك. إذا تغيّر النموذج بعد المراجعة، أعد المراجعة قبل التطبيق.
3. احفظ النموذج كالمعتاد. تبقى مسؤولية التحقق من البيانات والصلاحيات على الخادم.
