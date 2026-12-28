<?php

declare(strict_types=1);

use Filament\Facades\Filament;
use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Panel;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

function panelApiOptions(Field $field): array
{
    $field->container(Schema::make()->statePath('data'));
    $raw = $field->getExtraAttributes()['data-voice-input'] ?? null;

    return $raw === null
        ? []
        : json_decode(htmlspecialchars_decode($raw, ENT_QUOTES), true, 512, JSON_THROW_ON_ERROR);
}

it('exposes all panel defaults through the fluent plugin API', function (): void {
    $plugin = VoiceInputPlugin::make()
        ->language('ar-SA')
        ->offline(false)
        ->showWaveform(false)
        ->showTimer(false)
        ->reviewBeforeInsert(false)
        ->maxDuration(0)
        ->excludeFields(['secret', 'data.billing'])
        ->visible(true);

    $panel = Panel::make()->id('configured')->plugin($plugin);
    $plugin->boot($panel);
    expect($panel->getPlugins()['filament-voice-input'])->toBe($plugin)
        ->and($plugin->getId())->toBe('filament-voice-input')
        ->and($plugin->defaults())->toMatchArray([
            'language' => 'ar-SA',
            'offline' => false,
            'showWaveform' => false,
            'showTimer' => false,
            'reviewBeforeInsert' => false,
            'maxDuration' => 1,
        ]);
});

it('exposes multiple panel languages without changing single language semantics', function (): void {
    $plugin = VoiceInputPlugin::make()
        ->language('en')
        ->languages(['ar', 'en']);

    $panel = Panel::make()->id('multilingual')->plugin($plugin);
    $plugin->boot($panel);
    Filament::setCurrentPanel($panel);

    $field = Textarea::make('notes')->voiceInput();
    $options = panelApiOptions($field);

    expect($plugin->defaults())->toMatchArray([
        'language' => 'en',
        'languages' => ['ar', 'en'],
    ])
        ->and($options['language'])->toBe('en')
        ->and($options['languages'])->toBe(['ar', 'en']);
});

it('automatically activates only the configured field types in one panel', function (): void {
    $panel = Panel::make()->id('panel-api-textareas')
        ->plugin(VoiceInputPlugin::make()->enableForAllTextareas());
    Filament::setCurrentPanel($panel);

    $textarea = Textarea::make('notes');
    $input = TextInput::make('title');
    expect(panelApiOptions($textarea)['enabled'])->toBeTrue()
        ->and(panelApiOptions($input))->toBe([]);
});

it('automatically activates text inputs and accepts explicit opt in on all fields', function (): void {
    $panel = Panel::make()->id('panel-api-inputs')
        ->plugin(VoiceInputPlugin::make()->enableForAllTextInputs());
    Filament::setCurrentPanel($panel);

    $input = TextInput::make('title');
    $textarea = Textarea::make('notes')->voiceInput();
    expect(panelApiOptions($input)['enabled'])->toBeTrue()
        ->and(panelApiOptions($textarea)['enabled'])->toBeTrue();
});

it('applies field and state-path exclusions before panel activation', function (): void {
    $panel = Panel::make()->id('panel-api-exclusions')
        ->plugin(VoiceInputPlugin::make()->enableForAllTextareas()->excludeFields(['secret', 'data.billing']));
    Filament::setCurrentPanel($panel);

    $secret = Textarea::make('secret');
    $billing = Textarea::make('billing')->statePath('billing');
    $safe = Textarea::make('notes');
    expect(panelApiOptions($secret))->toBe([])
        ->and(panelApiOptions($billing))->toBe([])
        ->and(panelApiOptions($safe)['enabled'])->toBeTrue();
});

it('fails closed on a panel visibility exception and supports resource defaults', function (): void {
    $panel = Panel::make()->id('panel-api-permission')
        ->plugin(VoiceInputPlugin::make()->visible(fn (): bool => throw new RuntimeException('denied')));
    Filament::setCurrentPanel($panel);

    $field = Textarea::make('notes')->voiceInput();
    $field->container(Schema::make()->statePath('data'));
    expect(VoiceInputStore::options($field)->toArray($field)['enabled'])->toBeFalse();

    $fields = VoiceInputPlugin::forResource(['maxDuration' => 61, 'showWaveform' => false], fn (): array => [
        Textarea::make('report')->voiceInput(),
        VoiceTextarea::make('notes')->voiceMaxDuration(55),
    ]);
    foreach ($fields as $item) {
        $item->container(Schema::make()->statePath('data'));
    }
    expect(VoiceInputStore::options($fields[0])->maxDuration)->toBe(61)
        ->and(VoiceInputStore::options($fields[0])->showWaveform)->toBeFalse()
        ->and(VoiceInputStore::options($fields[1])->maxDuration)->toBe(55);
});
