<?php

declare(strict_types=1);

use Filament\Facades\Filament;
use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Panel;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextInput;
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

it('checks automatic email exclusions when the final field is rendered', function (): void {
    Filament::setCurrentPanel(Panel::make()->id('automatic')->plugin(
        VoiceInputPlugin::make()->enableForAllTextInputs()->enableForAllTextareas()
    ));

    $plain = TextInput::make('contact');
    $clone = clone $plain;
    $clone->type(fn (): string => 'email');

    foreach ([
        $clone,
        TextInput::make('contact')->email(),
        TextInput::make('contact')->email(fn (): bool => true)->type('text'),
        TextInput::make('contact')->type('email'),
        TextInput::make('contact')->autocomplete('email'),
        TextInput::make('email'),
        TextInput::make('billingEmail'),
        TextInput::make('contact')->statePath('accounts.0.email'),
        Textarea::make('contact')->autocomplete('work email'),
    ] as $email) {
        expect(panelApiOptions($email))->toBe([]);
    }

    expect(panelApiOptions($plain)['enabled'])->toBeTrue()
        ->and(panelApiOptions(TextInput::make('email_subject')->email(false))['enabled'])->toBeTrue()
        ->and(panelApiOptions(TextInput::make('contact')->type('tel'))['enabled'])->toBeTrue();

    $plain->type('email');
    expect(panelApiOptions($plain))->toBe([]);
    $plain->type('text');
    expect(panelApiOptions($plain)['enabled'])->toBeTrue();
});

it('honors explicit email opt-in and field overrides on an automatic panel', function (): void {
    Filament::setCurrentPanel(Panel::make()->id('explicit')->plugin(
        VoiceInputPlugin::make()->enableForAllTextInputs()->enableForAllTextareas()
    ));

    $field = TextInput::make('contact')->voiceInput(fn (): bool => true)->email()->voiceLanguage('en');
    expect(panelApiOptions($field))->toMatchArray(['enabled' => true, 'language' => 'en'])
        ->and(panelApiOptions(TextInput::make('email')->type('email')->voiceInput())['enabled'])->toBeTrue()
        ->and(panelApiOptions(VoiceTextInput::make('contact')->email())['enabled'])->toBeTrue()
        ->and(panelApiOptions(VoiceTextarea::make('email'))['enabled'])->toBeTrue()
        ->and(panelApiOptions(TextInput::make('title')->voiceInput(false)))->toBe([])
        ->and(panelApiOptions(TextInput::make('title')->voiceDisabled()))->toBe([]);
});

it('blocks protected fields even when a field explicitly requests voice input', function (): void {
    Filament::setCurrentPanel(Panel::make()->id('protected')->plugin(
        VoiceInputPlugin::make()->enableForAllTextInputs()->enableForAllTextareas()
    ));

    foreach ([
        TextInput::make('login')->password(),
        TextInput::make('login')->password(fn (): bool => true)->type('text'),
        TextInput::make('login')->type('password'),
        TextInput::make('login')->type(fn (): string => 'password'),
        TextInput::make('login')->autocomplete('current-password'),
        TextInput::make('code')->autocomplete('one-time-code'),
        TextInput::make('code')->autocomplete('otp'),
        Textarea::make('notes')->autocomplete('token'),
        TextInput::make('password_confirmation'),
        TextInput::make('apiKey')->statePath('credentials.value'),
        TextInput::make('login')->statePath('accounts.0.api_key'),
        TextInput::make('otp'),
        Textarea::make('access_token'),
        Textarea::make('client_secret'),
        Textarea::make('notes')->voiceSensitive(),
        TextInput::make('name')->disabled(fn (): bool => true),
        TextInput::make('name')->readOnly(),
        Textarea::make('notes')->hidden(),
        Textarea::make('notes')->readOnly(fn (): bool => true),
    ] as $field) {
        expect(panelApiOptions($field))->toBe([])
            ->and(panelApiOptions($field->voiceInput()))->toBe([]);
    }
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
