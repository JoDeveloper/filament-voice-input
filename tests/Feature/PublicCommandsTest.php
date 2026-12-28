<?php

declare(strict_types=1);

use Illuminate\Support\Facades\File;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;

beforeEach(function (): void {
    $this->voiceInputBaseUrl = '/voice-input-public-tests-'.bin2hex(random_bytes(5));
    config(['filament-voice-input.assets.base_url' => $this->voiceInputBaseUrl]);
});

afterEach(function (): void {
    File::deleteDirectory((new VoiceInputPaths)->assetRoot());
    foreach (['filament-voice-input.php', 'voice-input-dictionary.php'] as $file) {
        $path = config_path($file);
        if (is_file($path)) {
            File::delete($path);
        }
    }
});

it('publishes engine assets idempotently and can prepare a host without a model', function (): void {
    $this->artisan('voice-input:install', [
        '--no-model' => true,
    ])->assertExitCode(0);

    $this->artisan('voice-input:install', [
        '--no-model' => true,
    ])->assertExitCode(0);

    $paths = new VoiceInputPaths;
    foreach (['manifest.json', 'voice-input.js', 'tinyasr-worker.js', 'capture-worklet.js', 'voice-input.css', 'tinyasr.wasm', 'tinyasr-relaxed.wasm'] as $file) {
        expect(is_file($paths->assetRoot().'/'.$file))->toBeTrue();
    }
});

it('publishes configuration and refuses to overwrite it without force', function (): void {
    $this->artisan('voice-input:install', [
        '--no-model' => true,
        '--publish-config' => true,
        '--force' => true,
    ])->assertExitCode(0);

    $this->artisan('voice-input:install', [
        '--no-model' => true,
        '--publish-config' => true,
    ])->assertExitCode(1);
    expect(is_file(config_path('filament-voice-input.php')))->toBeTrue();
});

it('reports model and integrity failures through verify and doctor', function (): void {
    $this->artisan('voice-input:install', [
        '--no-model' => true,
    ])->assertExitCode(0);

    $this->artisan('voice-input:verify', ['language' => 'ar'])->assertExitCode(1);
    $this->artisan('voice-input:doctor')->assertExitCode(1);

    $paths = new VoiceInputPaths;
    file_put_contents($paths->assetRoot().'/voice-input.js', 'tampered');
    $this->artisan('voice-input:verify')->assertExitCode(1);
});

it('lists the pinned registry and handles idempotent model removal', function (): void {
    $this->artisan('voice-input:models')
        ->expectsOutputToContain('ar')
        ->assertExitCode(0);

    $this->artisan('voice-input:remove-model', [
        '--force' => true,
    ])->assertExitCode(0);
    $this->artisan('voice-input:remove-model', [
        '--force' => true,
    ])->assertExitCode(0);
});

it('rejects unsupported downloads and unpinned updates before touching assets', function (): void {
    $this->artisan('voice-input:download', [
        'language' => 'xx',
    ])->assertExitCode(1);

    $this->artisan('voice-input:update', [
        'language' => 'ar',
        '--model-version' => 'unverified-version',
    ])->assertExitCode(1);

    expect(is_dir((new VoiceInputPaths)->assetRoot()))->toBeFalse();
});
