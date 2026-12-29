<?php

declare(strict_types=1);

namespace Demo\Filament\Pages;

use Filament\Actions\Action;
use Filament\Forms\Components\Builder;
use Filament\Forms\Components\Builder\Block;
use Filament\Forms\Components\Repeater;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Tabs;
use Filament\Schemas\Components\Tabs\Tab;
use Filament\Schemas\Components\Wizard;
use Filament\Schemas\Components\Wizard\Step;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextInput;

final class VoiceInputDemo extends Page
{
    protected static ?string $title = 'تجربة الإدخال الصوتي';

    protected static ?string $slug = 'voice-input';

    protected static string|\BackedEnum|null $navigationIcon = 'heroicon-o-microphone';

    protected static bool $shouldRegisterNavigation = false;

    protected string $view = 'voice-input-demo';

    /** @var array<string, mixed> */
    public array $data = [];

    public function mount(): void
    {
        app()->setLocale('ar');

        $this->form->fill([
            'title' => 'زيارة مزرعة النخيل',
            'description' => 'تمت زيارة المزرعة والتأكد من سلامة أشجار النخيل.',
            'notes' => 'أضف ملاحظاتك هنا باستخدام الإملاء الصوتي المحلي.',
            'comments' => '',
            'rejection_reasons' => '',
            'meeting_minutes' => '',
            'multilingual_notes' => '',
            'field_report' => '',
            'recommendations' => '',
            'multiline' => '',
            'read_only' => 'هذا الحقل للعرض فقط ولا يقبل الإدخال الصوتي.',
            'sensitive' => 'بيانات حساسة مستبعدة من الإملاء الصوتي.',
            'items' => [
                ['text' => 'المزرعة الأولى'],
                ['text' => 'المزرعة الثانية'],
            ],
            'wizard' => [
                'summary' => '',
                'recommendation' => '',
            ],
            'advanced_items' => [
                [
                    'heading' => 'مجموعة الزيارة',
                    'children' => [
                        ['text' => 'فحص الأشجار المثمرة'],
                    ],
                ],
            ],
            'advanced_blocks' => [],
            'advanced_summary' => '',
            'advanced_next_steps' => '',
        ]);
    }

    public function form(Schema $schema): Schema
    {
        return $schema
            ->statePath('data')
            ->components([
                Section::make('حقول الإدخال الأساسية')
                    ->description('هذه الحقول تستخدم محرك TinyASR المحلي داخل المتصفح. لا يتم رفع الصوت إلى الخادم.')
                    ->icon('heroicon-o-pencil-square')
                    ->schema([
                        Grid::make(['default' => 1, 'md' => 2])
                            ->schema([
                                TextInput::make('title')
                                    ->label('عنوان المهمة')
                                    ->required()
                                    ->voiceInput()
                                    ->voiceLanguage('ar')
                                    ->voiceReviewBeforeInsert(false)
                                    ->voiceInsertMode('cursor')
                                    ->voiceTooltip('إملاء عنوان المهمة'),
                                Textarea::make('description')
                                    ->label('وصف المهمة')
                                    ->rows(3)
                                    ->required()
                                    ->voiceInput()
                                    ->voiceLanguage('ar')
                                    ->voiceReviewBeforeInsert(false)
                                    ->voiceShowWaveform(),
                                Textarea::make('notes')
                                    ->label('الملاحظات')
                                    ->rows(3)
                                    ->voiceInput()
                                    ->voiceLanguage('ar')
                                    ->voiceOffline()
                                    ->voiceAutoPunctuation(),
                                Textarea::make('comments')
                                    ->label('التعليقات')
                                    ->rows(3)
                                    ->voiceInput()
                                    ->voiceInsertMode('append'),
                                Textarea::make('rejection_reasons')
                                    ->label('أسباب الرفض')
                                    ->rows(3)
                                    ->voiceInput()
                                    ->voiceConfirmBeforeReplace(),
                                Textarea::make('meeting_minutes')
                                    ->label('محضر الاجتماع')
                                    ->rows(4)
                                    ->voiceInput()
                                    ->voiceMaxDuration(600)
                                    ->voiceReviewBeforeInsert(),
                                Textarea::make('multilingual_notes')
                                    ->label('ملاحظات بالعربية أو الإنجليزية')
                                    ->helperText('تحدّث بالعربية والإنجليزية في التسجيل نفسه، ثم أوقف التسجيل لإدراج النص كاملًا.')
                                    ->extraInputAttributes(['dir' => 'auto'])
                                    ->rows(4)
                                    ->voiceInput()
                                    ->voiceLanguages(['ar', 'en'])
                                    ->voiceReviewBeforeInsert(),
                                Textarea::make('field_report')
                                    ->label('تقرير زيارة ميدانية')
                                    ->helperText('تحدّث بالعربية والإنجليزية في التسجيل نفسه، ثم أوقف التسجيل لمراجعة النص كاملًا.')
                                    ->voiceLanguages(['ar', 'en'])
                                    ->rows(4)
                                    ->voiceInput()
                                    ->voiceShowTimer()
                                    ->voiceShowWaveform(),
                                Textarea::make('recommendations')
                                    ->label('التوصيات')
                                    ->rows(3)
                                    ->voiceInput()
                                    ->voiceDictionary([
                                        'نخله' => 'نخلة',
                                        'المركز الوطني للنخيل والتمور' => 'المركز الوطني للنخيل والتمور',
                                    ]),
                            ]),
                        Textarea::make('multiline')
                            ->label('نص متعدد الأسطر')
                            ->rows(6)
                            ->voiceInput()
                            ->voiceInsertMode('newLine')
                            ->voiceShortcut('Alt+M')
                            ->columnSpanFull(),
                    ])
                    ->footerActions([
                        Action::make('save')
                            ->label('حفظ تجريبي')
                            ->icon('heroicon-o-check')
                            ->color('primary')
                            ->submit('save'),
                    ])
                    ->columnSpanFull(),
                Section::make('الحقول المتداخلة')
                    ->description('تستمر هوية الحقل عند إعادة رسم Livewire داخل Repeater وداخل خطوات Wizard.')
                    ->icon('heroicon-o-squares-2x2')
                    ->schema([
                        Repeater::make('items')
                            ->label('حقل داخل Repeater')
                            ->addActionLabel('إضافة حقل')
                            ->reorderableWithButtons()
                            ->schema([
                                TextInput::make('text')
                                    ->label('النص')
                                    ->voiceInput()
                                    ->voiceLanguage('ar')
                                    ->voiceInsertMode('cursor'),
                            ])
                            ->columns(1)
                            ->columnSpanFull(),
                        Wizard::make([
                            Step::make('ملخص')
                                ->icon('heroicon-o-document-text')
                                ->schema([
                                    Textarea::make('wizard.summary')
                                        ->label('حقل داخل Wizard')
                                        ->rows(3)
                                        ->voiceInput()
                                        ->voiceReviewBeforeInsert(),
                                ]),
                            Step::make('توصية')
                                ->icon('heroicon-o-light-bulb')
                                ->schema([
                                    Textarea::make('wizard.recommendation')
                                        ->label('التوصية الصوتية')
                                        ->rows(3)
                                        ->voiceInput()
                                        ->voiceInsertMode('append'),
                                ]),
                        ])
                            ->skippable()
                            ->columnSpanFull(),
                    ])
                    ->columnSpanFull(),
                Section::make('الاستثناءات الأمنية')
                    ->description('الحقول للعرض فقط والحقول الحساسة لا تتلقى زر الميكروفون.')
                    ->icon('heroicon-o-shield-check')
                    ->schema([
                        Textarea::make('read_only')
                            ->label('حقل غير قابل للتعديل')
                            ->rows(2)
                            ->readOnly()
                            ->voiceInput(false)
                            ->extraInputAttributes(['data-voice-sensitive' => 'true']),
                        Textarea::make('sensitive')
                            ->label('حقل حساس مستبعد')
                            ->rows(2)
                            ->disabled()
                            ->voiceInput(false)
                            ->extraInputAttributes(['data-voice-sensitive' => 'true']),
                    ])
                    ->columns(2)
                    ->columnSpanFull(),
                Section::make('حالات متقدمة')
                    ->description('اختبارات الحقول داخل Repeater متداخل وBuilder وTabs وشريحة جانبية.')
                    ->icon('heroicon-o-beaker')
                    ->collapsible()
                    ->collapsed()
                    ->headerActions([
                        Action::make('advancedSlideOver')
                            ->label('فتح الشريحة الجانبية')
                            ->icon('heroicon-o-arrow-left')
                            ->color('gray')
                            ->slideOver()
                            ->modalHeading('ملاحظة في شريحة جانبية')
                            ->form([
                                VoiceTextarea::make('slide_note')
                                    ->label('ملاحظة جانبية')
                                    ->rows(5)
                                    ->voiceLanguage('ar')
                                    ->voiceReviewBeforeInsert(),
                            ])
                            ->action(function (array $data): void {
                                $this->data['advanced_next_steps'] = $data['slide_note'] ?? '';
                                $this->form->fill($this->data);

                                Notification::make()
                                    ->title('تمت إضافة الملاحظة الجانبية')
                                    ->success()
                                    ->send();
                            }),
                    ])
                    ->schema([
                        Repeater::make('advanced_items')
                            ->label('مجموعات داخل Repeater متداخل')
                            ->addActionLabel('إضافة مجموعة')
                            ->schema([
                                VoiceTextInput::make('heading')
                                    ->label('عنوان المجموعة')
                                    ->voiceLanguage('ar')
                                    ->voiceInsertMode('cursor'),
                                Repeater::make('children')
                                    ->label('بنود المجموعة')
                                    ->addActionLabel('إضافة بند')
                                    ->schema([
                                        VoiceTextarea::make('text')
                                            ->label('بند صوتي')
                                            ->rows(2)
                                            ->voiceLanguage('ar')
                                            ->voiceInsertMode('cursor'),
                                    ])
                                    ->columns(1),
                            ])
                            ->columns(1)
                            ->columnSpanFull(),
                        Builder::make('advanced_blocks')
                            ->label('محتوى Builder')
                            ->addActionLabel('إضافة كتلة')
                            ->blocks([
                                Block::make('paragraph')
                                    ->label('فقرة صوتية')
                                    ->icon('heroicon-o-document-text')
                                    ->schema([
                                        VoiceTextarea::make('body')
                                            ->label('نص الفقرة')
                                            ->rows(3)
                                            ->voiceLanguage('ar')
                                            ->voiceReviewBeforeInsert(),
                                    ]),
                                Block::make('heading')
                                    ->label('عنوان صوتي')
                                    ->icon('heroicon-o-h1')
                                    ->schema([
                                        VoiceTextInput::make('text')
                                            ->label('العنوان')
                                            ->voiceLanguage('ar'),
                                    ]),
                            ])
                            ->columnSpanFull(),
                        Tabs::make('advanced_tabs')
                            ->tabs([
                                Tab::make('ملخص متقدم')
                                    ->icon('heroicon-o-document-text')
                                    ->schema([
                                        VoiceTextarea::make('advanced_summary')
                                            ->label('ملخص داخل Tabs')
                                            ->rows(3)
                                            ->voiceLanguage('ar'),
                                    ]),
                                Tab::make('توصيات متقدمة')
                                    ->icon('heroicon-o-light-bulb')
                                    ->schema([
                                        VoiceTextarea::make('advanced_next_steps')
                                            ->label('توصيات داخل Tabs')
                                            ->rows(3)
                                            ->voiceLanguage('ar'),
                                    ]),
                            ])
                            ->columnSpanFull(),
                    ])
                    ->columnSpanFull(),
            ]);
    }

    /**
     * The diagnostics component owns model and microphone controls. This action
     * demonstrates a real Filament modal form containing a voice-enabled field.
     *
     * @return array<int, Action>
     */
    protected function getHeaderActions(): array
    {
        return [
            Action::make('modalField')
                ->label('حقل داخل نافذة منبثقة')
                ->icon('heroicon-o-window')
                ->color('gray')
                ->modalHeading('ملاحظة صوتية مؤقتة')
                ->form([
                    Textarea::make('modal_note')
                        ->label('الملاحظة')
                        ->rows(5)
                        ->voiceInput()
                        ->voiceLanguage('ar')
                        ->voiceReviewBeforeInsert(),
                ])
                ->action(function (array $data): void {
                    $this->data['comments'] = trim(implode("\n", array_filter([
                        $this->data['comments'] ?? '',
                        $data['modal_note'] ?? '',
                    ])));

                    $this->form->fill($this->data);

                    Notification::make()
                        ->title('تمت إضافة الملاحظة إلى التعليقات')
                        ->success()
                        ->send();
                }),
        ];
    }

    public function save(): void
    {
        $this->form->validate();

        Notification::make()
            ->title('تم حفظ البيانات التجريبية')
            ->body('لم يتم إنشاء سجل في قاعدة بيانات.')
            ->success()
            ->send();
    }
}
