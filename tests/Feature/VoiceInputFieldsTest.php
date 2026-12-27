<?php

declare(strict_types=1);

use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextInput;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputMacros;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;

it('registers the fluent macros on the supported Filament fields', function (): void {
    VoiceInputMacros::register();

    $field = TextInput::make('title')
        ->voiceInput()
        ->voiceLanguage('ar')
        ->voiceOffline()
        ->voiceInsertMode('append')
        ->voiceMaxDuration(90)
        ->voiceShowWaveform(false);

    expect($field)->toBeInstanceOf(TextInput::class)
        ->and(VoiceInputStore::options($field)->language)->toBe('ar')
        ->and(VoiceInputStore::options($field)->offline)->toBeTrue()
        ->and(VoiceInputStore::options($field)->insertMode)->toBe('append')
        ->and(VoiceInputStore::options($field)->maxDuration)->toBe(90)
        ->and(VoiceInputStore::options($field)->showWaveform)->toBeFalse();
});

it('keeps the macro chain available on textareas', function (): void {
    VoiceInputMacros::register();

    $field = Textarea::make('notes')->voiceInput()->voiceReviewBeforeInsert();

    expect($field)->toBeInstanceOf(Textarea::class)
        ->and(VoiceInputStore::isPresentationRegistered($field))->toBeTrue();
});

it('provides dedicated components that opt into voice input', function (): void {
    expect(VoiceInputStore::isPresentationRegistered(VoiceTextarea::make('description')))->toBeTrue()
        ->and(VoiceInputStore::isPresentationRegistered(VoiceTextInput::make('title')))->toBeTrue();
});

it('rejects unsupported insertion modes', function (): void {
    VoiceInputMacros::register();

    expect(fn (): mixed => TextInput::make('title')->voiceInsertMode('unsafe'))
        ->toThrow(InvalidArgumentException::class);
});
