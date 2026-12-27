<?php

declare(strict_types=1);

namespace Demo\Fixtures;

use Demo\Fixtures\VoiceFixtureResource\Pages\CreateVoiceFixtureEntry;
use Demo\Fixtures\VoiceFixtureResource\Pages\EditVoiceFixtureEntry;
use Demo\Fixtures\VoiceFixtureResource\Pages\ListVoiceFixtureEntries;
use Demo\Fixtures\VoiceFixtureResource\RelationManagers\VoiceFixtureNotesRelationManager;
use Filament\Actions\Action;
use Filament\Actions\EditAction;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Resources\Pages\PageRegistration;
use Filament\Resources\Resource;
use Filament\Schemas\Schema;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Model;

final class VoiceFixtureResource extends Resource
{
    protected static ?string $model = VoiceFixtureEntry::class;

    protected static ?string $slug = 'voice-fixtures';

    protected static ?string $recordTitleAttribute = 'title';

    protected static bool $shouldRegisterNavigation = false;

    protected static ?string $modelLabel = 'سجل اختبار';

    protected static ?string $pluralModelLabel = 'سجلات اختبار الإدخال الصوتي';

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            TextInput::make('title')
                ->label('عنوان السجل')
                ->required()
                ->voiceInput()
                ->voiceLanguage('ar'),
            Textarea::make('description')
                ->label('وصف السجل')
                ->rows(3)
                ->voiceInput()
                ->voiceReviewBeforeInsert(),
            Textarea::make('notes')
                ->label('ملاحظات السجل')
                ->rows(4)
                ->voiceInput()
                ->voiceInsertMode('append'),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('title')->label('العنوان')->searchable()->sortable(),
                TextColumn::make('description')->label('الوصف')->searchable()->limit(40),
                TextColumn::make('notes')->label('الملاحظات')->limit(40),
            ])
            ->recordActions([
                EditAction::make(),
                Action::make('voiceNote')
                    ->label('ملاحظة صوتية')
                    ->icon('heroicon-o-microphone')
                    ->form([
                        Textarea::make('body')
                            ->label('الملاحظة')
                            ->rows(4)
                            ->voiceInput()
                            ->voiceReviewBeforeInsert(),
                    ])
                    ->action(static function (): void {}),
            ]);
    }

    /** @return array<int, class-string> */
    public static function getRelations(): array
    {
        return [VoiceFixtureNotesRelationManager::class];
    }

    /** @return array<string, PageRegistration> */
    public static function getPages(): array
    {
        return [
            'index' => ListVoiceFixtureEntries::route('/'),
            'create' => CreateVoiceFixtureEntry::route('/create'),
            'edit' => EditVoiceFixtureEntry::route('/{record}/edit'),
        ];
    }

    public static function getGlobalSearchResultDetails(Model $record): array
    {
        return ['الوصف' => (string) $record->getAttribute('description')];
    }
}
