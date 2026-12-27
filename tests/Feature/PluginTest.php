<?php

declare(strict_types=1);

use Filament\Facades\Filament;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Panel;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;
use JoDeveloper\FilamentVoiceInput\VoiceInputServiceProvider;

function voiceOptionsForField($field): array
{
    $field->container(Schema::make()->statePath('data'));
    $raw = $field->getExtraAttributes()['data-voice-input'] ?? '{}';

    return json_decode(htmlspecialchars_decode($raw, ENT_QUOTES), true, 512, JSON_THROW_ON_ERROR);
}

it('registers the service provider and localized assets', function () {
    expect(app()->getProvider(VoiceInputServiceProvider::class))->not->toBeNull()
        ->and(trans('filament-voice-input::messages.start', [], 'ar'))->toBe('إملاء صوتي')
        ->and(trans('filament-voice-input::messages.start', [], 'en'))->toBe('Voice input')
        ->and(array_keys(trans('filament-voice-input::messages', [], 'ar')))->toBe(array_keys(trans('filament-voice-input::messages', [], 'en')))
        ->and(VoiceInputServiceProvider::pathsToPublish(null, 'voice-input-config'))->toHaveCount(2);
});

it('scopes opt-in activation to the correct panel and respects field conditions', function () {
    $first = Panel::make()->id('first')->plugin(VoiceInputPlugin::make()->enableForAllTextareas()->excludeFields(['billing']));
    $second = Panel::make()->id('second')->plugin(VoiceInputPlugin::make()->enableForAllTextInputs()->visible(fn () => false));
    Filament::setCurrentPanel($first);
    expect(voiceOptionsForField(Textarea::make('notes'))['enabled'])->toBeTrue()
        ->and(voiceOptionsForField(TextInput::make('title')))->toBe([])
        ->and(voiceOptionsForField(Textarea::make('notes')->voiceInput(false)))->toBe([])
        ->and(voiceOptionsForField(Textarea::make('billing')->voiceInput()))->toBe([]);
    Filament::setCurrentPanel($second);
    expect(voiceOptionsForField(Textarea::make('notes')))->toBe([])
        ->and(voiceOptionsForField(TextInput::make('title')->voiceInput()))->toBe([]);
});

it('combines published defaults, panel settings, resource scope and explicit field overrides', function () {
    config(['filament-voice-input.recording.max_duration' => 45]);
    expect(VoiceInputStore::options(TextInput::make('task'))->maxDuration)->toBe(45);
    Filament::setCurrentPanel(Panel::make()->id('demo')->plugin(VoiceInputPlugin::make()->maxDuration(70)));
    $fields = VoiceInputPlugin::forResource(['maxDuration' => 65], fn () => [
        Textarea::make('report')->voiceInput(),
        VoiceTextarea::make('notes')->language('ar-SA')->offline()->voiceMaxDuration(55),
    ]);
    expect(voiceOptionsForField($fields[0])['maxDuration'])->toBe(65)
        ->and(voiceOptionsForField($fields[1])['maxDuration'])->toBe(55)
        ->and(voiceOptionsForField($fields[1])['language'])->toBe('ar-SA')
        ->and(voiceOptionsForField(Textarea::make('after')->voiceInput())['maxDuration'])->toBe(70);
});

it('fails closed on unsafe fields and permission errors', function () {
    foreach ([
        TextInput::make('password')->password(), TextInput::make('card_number'),
        TextInput::make('data')->type('file'), Textarea::make('details')->readOnly(),
        TextInput::make('key')->autocomplete('one-time-code'), TextInput::make('ref')->disabled(),
        Textarea::make('otp'), Textarea::make('secret'), Textarea::make('title')->hidden(),
        Textarea::make('text')->voiceSensitive(),
    ] as $field) {
        expect(voiceOptionsForField($field->voiceInput()))->toBe([]);
    }
    expect(voiceOptionsForField(Textarea::make('notes')->voiceInput(fn () => throw new RuntimeException)))->toBe([]);
});

it('preserves markup settings and evaluates closures with the cloned field', function () {
    $field = TextInput::make('heading')->extraAttributes(['data-preserved' => 'yes'])->voiceInput(fn ($component) => $component->getName() === 'heading')->voiceLanguage(fn () => 'ar-Gulf')->voiceTooltip('"><unsafe>');
    $clone = clone $field;
    expect(voiceOptionsForField($clone)['language'])->toBe('ar-Gulf')
        ->and($clone->getExtraAttributes()['data-preserved'])->toBe('yes')
        ->and($clone->getExtraAttributes()['data-voice-input'])->not->toContain('<unsafe>');
});
