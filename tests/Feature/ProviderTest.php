<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Artisan;
use JoDeveloper\FilamentVoiceInput\Support\ModelRegistry;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;

it('boots package configuration translations views and every public command', function (): void {
    expect(config('filament-voice-input.enabled'))->toBeTrue()
        ->and(config('filament-voice-input.engine'))->toBe('tinyasr')
        ->and(trans('filament-voice-input::messages.start', [], 'ar'))->toBe('إملاء صوتي')
        ->and(trans('filament-voice-input::diagnostics.diag_title', [], 'en'))->toBe('Voice dictation diagnostics')
        ->and(app(ModelRegistry::class))->toBeInstanceOf(ModelRegistry::class);

    foreach (['install', 'models', 'download', 'verify', 'doctor', 'update', 'remove-model'] as $command) {
        expect(Artisan::all())->toHaveKey("voice-input:{$command}");
    }

    $rendered = view('filament-voice-input::assets')->render();
    expect($rendered)->toContain('data-voice-config')
        ->and($rendered)->toContain('voice-input.js')
        ->and($rendered)->toContain((new VoiceInputPaths)->baseUrl());
});

it('publishes package configuration and translations through the documented tags', function (): void {
    $this->artisan('vendor:publish', ['--tag' => 'voice-input-config', '--force' => true])->assertExitCode(0);
    expect(is_file(config_path('filament-voice-input.php')))->toBeTrue()
        ->and(is_file(config_path('voice-input-dictionary.php')))->toBeTrue();

    $this->artisan('vendor:publish', ['--tag' => 'voice-input-translations', '--force' => true])->assertExitCode(0);
    expect(is_file(lang_path('vendor/filament-voice-input/ar/messages.php')))->toBeTrue()
        ->and(is_file(lang_path('vendor/filament-voice-input/en/messages.php')))->toBeTrue();
});

it('rejects external asset base URLs even when an application config attempts to allow them', function (): void {
    $previous = config('filament-voice-input.assets.base_url');
    config(['filament-voice-input.assets.base_url' => 'https://cdn.example.test/voice-input']);

    try {
        expect(fn (): string => (new VoiceInputPaths)->baseUrl())
            ->toThrow(RuntimeException::class);
    } finally {
        config(['filament-voice-input.assets.base_url' => $previous]);
    }
});
