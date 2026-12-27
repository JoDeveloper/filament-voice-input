<?php

declare(strict_types=1);

namespace Demo\Fixtures\VoiceFixtureResource\RelationManagers;

use Filament\Actions\CreateAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\Textarea;
use Filament\Resources\RelationManagers\RelationManager;
use Filament\Schemas\Schema;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;

final class VoiceFixtureNotesRelationManager extends RelationManager
{
    protected static string $relationship = 'notes';

    protected static ?string $title = 'ملاحظات العلاقة';

    public function form(Schema $schema): Schema
    {
        return $schema->components([
            Textarea::make('body')
                ->label('نص الملاحظة')
                ->rows(4)
                ->required()
                ->voiceInput()
                ->voiceLanguage('ar'),
        ]);
    }

    public function table(Table $table): Table
    {
        return $table
            ->recordTitleAttribute('body')
            ->columns([
                TextColumn::make('body')->label('الملاحظة')->searchable(),
            ])
            ->headerActions([
                CreateAction::make()->label('إضافة ملاحظة'),
            ])
            ->recordActions([
                EditAction::make()->label('تحرير الملاحظة'),
            ]);
    }
}
