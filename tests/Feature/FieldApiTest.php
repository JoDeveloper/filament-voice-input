<?php

declare(strict_types=1);

use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextInput;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputOptions;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;

function fieldApiOptions(Field $field): array
{
    $field->container(Schema::make()->statePath('data'));
    $raw = $field->getExtraAttributes()['data-voice-input'] ?? null;

    return $raw === null
        ? []
        : json_decode(htmlspecialchars_decode($raw, ENT_QUOTES), true, 512, JSON_THROW_ON_ERROR);
}

it('checks the effective enabled state including sensitivity and conditional overrides', function (): void {
    $field = TextInput::make('public_notes')->container(Schema::make()->statePath('data'));
    $options = new VoiceInputOptions;
    expect($options->isEnabled($field))->toBeTrue();
    $options->apply(['enabled' => fn (): bool => false]);
    expect($options->isEnabled($field))->toBeFalse();
    $options->apply(['enabled' => true, 'sensitive' => true]);
    expect($options->isEnabled($field))->toBeFalse();
    expect(fn () => $options->apply(['missing_option' => true]))->toThrow(InvalidArgumentException::class);
});

it('keeps ordinary dictation inline by default and supports explicit review', function (): void {
    $field = TextInput::make('title')->voiceInput();
    $options = fieldApiOptions($field);

    expect($options['reviewBeforeInsert'])->toBeFalse()
        ->and($options['confirmBeforeReplace'])->toBeTrue();

    expect(fieldApiOptions(TextInput::make('title')->voiceInput()->voiceReviewBeforeInsert()))
        ->toMatchArray([
            'reviewBeforeInsert' => true,
            'confirmBeforeReplace' => true,
        ]);
});

it('serializes every public field option and preserves the fluent chain', function (): void {
    $field = TextInput::make('report')
        ->extraAttributes(['data-preserved' => 'yes'])
        ->voiceInput(fn (Field $component): bool => $component->getName() === 'report')
        ->voiceLanguage(fn (): string => 'en')
        ->voiceLanguages(['ar', 'en'])
        ->voiceOffline(false)
        ->voiceAutoPunctuation()
        ->voiceArabicNormalization(false)
        ->voiceNormalizeNumbers()
        ->voiceInsertMode('replaceSelection')
        ->voiceMaxDuration(47)
        ->voiceAutoStopSilence(4)
        ->voiceShowTimer(false)
        ->voiceShowWaveform(false)
        ->voiceReviewBeforeInsert(false)
        ->voiceConfirmBeforeReplace(false)
        ->voiceIcon('heroicon-o-microphone')
        ->voiceColor('primary')
        ->voiceTooltip('إملاء التقرير')
        ->voiceDisabled(false)
        ->voiceDictionary(['نخله' => 'نخلة'])
        ->voiceCommands()
        ->voiceShortcut('Alt+M')
        ->voiceDebug();

    $options = fieldApiOptions($field);

    expect($options)
        ->toHaveKeys([
            'enabled', 'language', 'languages', 'offline', 'engine',
            'autoPunctuation', 'arabicNormalization', 'normalizeNumbers',
            'insertMode', 'maxDuration', 'autoStopSilence', 'showTimer',
            'showWaveform', 'reviewBeforeInsert', 'confirmBeforeReplace',
            'icon', 'iconSvg', 'color', 'tooltip', 'dictionary', 'commands',
            'commandPrefix', 'numberStyle', 'shortcut', 'debug',
            'noiseSuppression', 'echoCancellation', 'autoGainControl',
            'idleTimeout', 'privacyMode', 'preload', 'fieldId', 'statePath',
            'name', 'hardExcluded',
        ])
        ->and($options['enabled'])->toBeTrue()
        ->and($options['language'])->toBe('en')
        ->and($options['languages'])->toBe(['ar', 'en'])
        ->and($options['offline'])->toBeFalse()
        ->and($options['autoPunctuation'])->toBeTrue()
        ->and($options['arabicNormalization'])->toBeFalse()
        ->and($options['normalizeNumbers'])->toBeTrue()
        ->and($options['insertMode'])->toBe('replaceSelection')
        ->and($options['maxDuration'])->toBe(47)
        ->and($options['autoStopSilence'])->toBe(4)
        ->and($options['showTimer'])->toBeFalse()
        ->and($options['showWaveform'])->toBeFalse()
        ->and($options['reviewBeforeInsert'])->toBeFalse()
        ->and($options['confirmBeforeReplace'])->toBeFalse()
        ->and($options['color'])->toBe('primary')
        ->and($options['tooltip'])->toBe('إملاء التقرير')
        ->and($options['dictionary'])->toBe(['نخله' => 'نخلة'])
        ->and($options['commands'])->toBeTrue()
        ->and($options['shortcut'])->toBe('Alt+M')
        ->and($options['debug'])->toBeTrue()
        ->and($field->getExtraAttributes()['data-preserved'])->toBe('yes');
});

it('clamps duration values and rejects unknown insert modes', function (): void {
    expect(VoiceInputStore::options(TextInput::make('notes')->voiceInput()->voiceMaxDuration(0))->maxDuration)->toBe(1)
        ->and(VoiceInputStore::options(TextInput::make('notes')->voiceInput()->voiceAutoStopSilence(-5))->autoStopSilence)->toBe(0)
        ->and(fn (): mixed => TextInput::make('notes')->voiceInsertMode('unknown'))
        ->toThrow(InvalidArgumentException::class);
});

it('fails closed for a disabled condition or a condition that throws', function (): void {
    expect(fieldApiOptions(TextInput::make('notes')->voiceInput()->voiceDisabled()))->toBe([])
        ->and(fieldApiOptions(TextInput::make('notes')->voiceInput(fn (): bool => throw new RuntimeException('denied'))))->toBe([])
        ->and(fieldApiOptions(TextInput::make('notes')->voiceSensitive()->voiceInput()))->toBe([]);
});

it('supports dedicated components and their aliases', function (): void {
    $textarea = VoiceTextarea::make('description')->language('ar')->offline(false);
    $input = VoiceTextInput::make('title')->language('en')->offline(false);

    expect(fieldApiOptions($textarea)['language'])->toBe('ar')
        ->and(fieldApiOptions($textarea)['offline'])->toBeFalse()
        ->and(fieldApiOptions($input)['language'])->toBe('en')
        ->and(fieldApiOptions($input)['offline'])->toBeFalse();
});

it('supports multiple languages on dedicated components', function (): void {
    $textarea = VoiceTextarea::make('description')->languages(['ar', 'en']);
    $input = VoiceTextInput::make('title')->languages(['en', 'ar']);

    expect(fieldApiOptions($textarea)['languages'])->toBe(['ar', 'en'])
        ->and(fieldApiOptions($input)['languages'])->toBe(['en', 'ar']);
});

it('collapses old language tags in the picker and in the selected language', function (): void {
    config([
        'filament-voice-input.language' => 'AR_xx',
        'filament-voice-input.languages' => ['ar-XX', 'ar', 'en', 'en-US'],
    ]);

    expect(fieldApiOptions(TextInput::make('title')->voiceInput()))
        ->toMatchArray(['language' => 'ar', 'languages' => ['ar', 'en']])
        ->and(fieldApiOptions(Textarea::make('notes')->voiceInput()
            ->voiceLanguage(fn () => 'en_GB')->voiceLanguages(['en-US', 'en', 'ar-XX'])))
        ->toMatchArray(['language' => 'en', 'languages' => ['en', 'ar']]);
});

it('honors an English-only configured default in field options', function (): void {
    config([
        'filament-voice-input.language' => 'en',
        'filament-voice-input.languages' => ['en'],
    ]);

    expect(fieldApiOptions(TextInput::make('title')->voiceInput()))
        ->toMatchArray([
            'language' => 'en',
            'languages' => ['en'],
        ]);
});

it('evaluates field closures against a cloned component', function (): void {
    $field = TextInput::make('heading')
        ->voiceInput()
        ->voiceLanguage(fn (Field $component): string => $component->getName() ?? '')
        ->voiceTooltip('"><unsafe>');
    $clone = clone $field;

    expect(fieldApiOptions($clone)['language'])->toBe('heading')
        ->and($clone->getExtraAttributes()['data-voice-input'])->not->toContain('<unsafe>');
});

it('does not expose a presentation for an unconfigured normal field', function (): void {
    $field = TextInput::make('plain');

    expect(fieldApiOptions($field))->toBe([])
        ->and(VoiceInputStore::isPresentationRegistered($field))->toBeFalse();
});
