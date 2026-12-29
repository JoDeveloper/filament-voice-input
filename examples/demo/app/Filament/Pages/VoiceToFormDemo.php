<?php

declare(strict_types=1);

namespace Demo\Filament\Pages;

use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\VoiceField;
use JoDeveloper\FilamentVoiceInput\VoiceToForm;
use Livewire\Attributes\Locked;

final class VoiceToFormDemo extends Page
{
    protected static ?string $slug = 'voice-to-form';

    protected static bool $shouldRegisterNavigation = false;

    protected string $view = 'voice-to-form';

    /** @var array<string, mixed> */
    public array $data = [];

    /** @var array<string, mixed> */
    public array $saved = [];

    #[Locked]
    public string $language = 'en';

    public function mount(): void
    {
        $this->language = strtolower((string) request()->query('lang', 'en')) === 'ar' ? 'ar' : 'en';
        $this->setLocale();
        $this->form->fill(['name' => '', 'price' => '', 'quantity' => '', 'notes' => '']);
    }

    public function hydrate(): void
    {
        $this->setLocale();
    }

    public function getHeading(): ?string
    {
        return null;
    }

    public function getTitle(): string
    {
        return $this->text('New product', 'إضافة منتج');
    }

    public function form(Schema $schema): Schema
    {
        return $schema
            ->statePath('data')
            ->components([
                VoiceToForm::make()
                    ->fields([
                        VoiceField::text('name')->aliases(
                            en: ['name', 'product name', 'named', 'called'],
                            ar: ['الاسم', 'اسمه', 'اسم المنتج', 'اسم', 'منتج', 'المنتج', 'منتج اسمه', 'المنتج اسمه', 'منتجا اسمه'],
                        ),
                        VoiceField::decimal('price')
                            ->aliases(en: ['price', 'priced at'], ar: ['السعر', 'سعر', 'بسعر', 'سعره'])
                            ->units(['ريال', 'ريالات', 'riyals', 'riyal', 'SAR']),
                        VoiceField::integer('quantity')->aliases(en: ['quantity', 'qty'], ar: ['الكمية', 'كمية']),
                        VoiceField::text('notes')->aliases(en: ['notes'], ar: ['ملاحظات', 'الملاحظات']),
                    ]),
                Grid::make(['default' => 1, 'md' => 2])
                    ->schema([
                        TextInput::make('name')
                            ->label($this->text('Product name', 'اسم المنتج'))
                            ->required()
                            ->extraInputAttributes(['data-voice-form-target' => 'name']),
                        TextInput::make('price')
                            ->label($this->text('Price', 'السعر'))
                            ->numeric()
                            ->step(0.01)
                            ->minValue(0)
                            ->suffix($this->text('SAR', 'ريال'))
                            ->required()
                            ->extraInputAttributes(['data-voice-form-target' => 'price']),
                        TextInput::make('quantity')
                            ->label($this->text('Quantity', 'الكمية'))
                            ->numeric()
                            ->integer()
                            ->minValue(1)
                            ->required()
                            ->extraInputAttributes(['data-voice-form-target' => 'quantity']),
                        Textarea::make('notes')
                            ->label($this->text('Notes', 'ملاحظات'))
                            ->rows(3)
                            ->extraInputAttributes(['data-voice-form-target' => 'notes']),
                    ])
                    ->columnSpanFull(),
            ]);
    }

    public function save(): void
    {
        $state = $this->form->getState();
        $this->saved = [
            'name' => (string) ($state['name'] ?? ''),
            'price' => (string) ($state['price'] ?? ''),
            'quantity' => (string) ($state['quantity'] ?? ''),
            'notes' => (string) ($state['notes'] ?? ''),
        ];

        Notification::make()
            ->title($this->text('Saved for this demo session', 'تم الحفظ في جلسة التجربة'))
            ->body($this->text('No database record was created.', 'لم يتم إنشاء سجل في قاعدة البيانات.'))
            ->success()
            ->send();
    }

    public function example(): string
    {
        return $this->language === 'ar'
            ? 'المنتج اسمه Blue Rose السعر ٢٠ والكمية ٣ وملاحظات هاتف جديد'
            : 'أضف منتج iPhone 15 Pro بسعر ٣٥٠٠ والكمية ١ وملاحظات هاتف جديد';
    }

    public function isArabic(): bool
    {
        return $this->language === 'ar';
    }

    private function setLocale(): void
    {
        app()->setLocale($this->language);
    }

    private function text(string $english, string $arabic): string
    {
        return $this->language === 'ar' ? $arabic : $english;
    }
}
