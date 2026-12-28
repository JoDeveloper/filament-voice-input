<?php

declare(strict_types=1);

use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use JoDeveloper\FilamentVoiceInput\Support\ModelManager;
use JoDeveloper\FilamentVoiceInput\Support\ModelRegistry;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;

beforeEach(function (): void {
    $this->voiceInputBaseUrl = '/voice-input-command-tests-'.bin2hex(random_bytes(5));
    config(['filament-voice-input.assets.base_url' => $this->voiceInputBaseUrl]);
});

afterEach(function (): void {
    $paths = new VoiceInputPaths;
    File::deleteDirectory($paths->assetRoot());
});

it('installs engine assets and the verified Arabic model from a local path', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    $registry = new ModelRegistry;
    $paths = new VoiceInputPaths;
    $manager = new ModelManager($registry, $paths);
    expect(is_dir($source))->toBeTrue();
    expect($registry->has('ar'))->toBeTrue()
        ->and($registry->has('unknown'))->toBeFalse()
        ->and($manager->isInstalled('ar-SA'))->toBeFalse();

    $this->artisan('voice-input:install', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $version = $registry->get('ar')['version'];
    expect($manager->isInstalled('ar-SA'))->toBeTrue()
        ->and(is_file($paths->modelFile('ar', $version, 'ar.tzf.gz')))->toBeTrue()
        ->and(is_file($paths->modelFile('ar', $version, 'silero_vad.onnx.gz')))->toBeTrue();
});

it('runs the published asset and model verification command', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    expect(is_dir($source))->toBeTrue();

    $this->artisan('voice-input:install', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $this->artisan('voice-input:doctor')->assertExitCode(0);
    $this->artisan('voice-input:verify')->assertExitCode(0);
});

it('requires an explicit pinned version for updates and removes a model safely', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    expect(is_dir($source))->toBeTrue();

    $this->artisan('voice-input:install', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $this->artisan('voice-input:update', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(1);

    $version = (new ModelRegistry)->get('ar')['version'];
    $ignore = (new VoiceInputPaths)->assetRoot().'/.gitignore';
    File::delete($ignore);
    $this->artisan('voice-input:update', [
        '--model-version' => $version,
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    expect(is_file($ignore))->toBeTrue();
    $this->artisan('voice-input:remove-model', [
        '--force' => true,
    ])->assertExitCode(0);
    expect(is_dir((new VoiceInputPaths)->modelRoot('ar', $version)))->toBeFalse();
});

it('retains unrelated server model versions after a forced replacement', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    $this->artisan('voice-input:install', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $paths = new VoiceInputPaths;
    $version = (new ModelRegistry)->get('ar')['version'];
    $oldVersion = 'old-server-version';
    $oldDirectory = $paths->modelRoot('ar', $oldVersion);
    File::ensureDirectoryExists($oldDirectory);
    file_put_contents($oldDirectory.'/application-note.txt', 'retain this version');
    $this->artisan('voice-input:update', [
        '--model-version' => $version,
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    expect(is_file($oldDirectory.'/application-note.txt'))->toBeTrue()
        ->and(file_get_contents($oldDirectory.'/application-note.txt'))->toBe('retain this version');
});

it('refuses to replace a model tree containing application-managed files', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    $this->artisan('voice-input:install', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $paths = new VoiceInputPaths;
    $version = (new ModelRegistry)->get('ar')['version'];
    $custom = $paths->modelRoot('ar', $version).'/application-note.txt';
    file_put_contents($custom, 'retain this file');

    $this->artisan('voice-input:update', [
        '--model-version' => $version,
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(1);
    expect(file_get_contents($custom))->toBe('retain this file');
});

it('downloads both pinned files through the HTTP client and verifies them', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    expect(is_file($source.'/ar.tzf.gz'))->toBeTrue()
        ->and(is_file($source.'/silero_vad.onnx.gz'))->toBeTrue();

    Http::fake(function (Request $request) use ($source) {
        $file = str_contains($request->url(), 'silero_vad.onnx.gz')
            ? $source.'/silero_vad.onnx.gz'
            : $source.'/ar.tzf.gz';

        return Http::response(file_get_contents($file), 200);
    });

    $this->artisan('voice-input:download', [
        'language' => 'ar',
        '--force' => true,
    ])->assertExitCode(0);

    expect(is_file((new VoiceInputPaths)->assetRoot().'/.gitignore'))->toBeTrue();
    Http::assertSentCount(2);
    Http::assertSent(fn (Request $request): bool => str_contains($request->url(), '39021c5372df3d311c9968583c60331e03ab097b'));
});

it('does not follow a symlink when replacing an installed model', function (): void {
    $registry = new ModelRegistry;
    $version = $registry->get('ar')['version'];
    $paths = new VoiceInputPaths;
    $external = sys_get_temp_dir().'/voice-input-external-'.bin2hex(random_bytes(5));
    File::ensureDirectoryExists($external);
    file_put_contents($external.'/keep.txt', 'keep');
    File::ensureDirectoryExists(dirname($paths->modelRoot('ar', $version)));
    symlink($external, $paths->modelRoot('ar', $version));

    try {
        $this->artisan('voice-input:install', [
            '--model-path' => dirname(__DIR__, 2).'/.work/tinyasr-assets',
            '--force' => true,
        ])->assertExitCode(1);
        expect(file_get_contents($external.'/keep.txt'))->toBe('keep');
    } finally {
        @unlink($paths->modelRoot('ar', $version));
        File::deleteDirectory($external);
    }
});

it('rejects a symlinked model lock before modifying the installed model', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    $this->artisan('voice-input:install', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $paths = new VoiceInputPaths;
    $version = (new ModelRegistry)->get('ar')['version'];
    $target = $paths->modelRoot('ar', $version);
    $lock = dirname($target).'/.'.basename($target).'.lock';
    $external = sys_get_temp_dir().'/voice-input-lock-'.bin2hex(random_bytes(5));
    file_put_contents($external, 'untouched');
    unlink($lock);
    symlink($external, $lock);

    try {
        $this->artisan('voice-input:update', [
            '--model-version' => $version,
            '--model-path' => $source,
            '--force' => true,
        ])->assertExitCode(1);
        expect(file_get_contents($external))->toBe('untouched');
    } finally {
        @unlink($lock);
        @unlink($external);
    }
});

it('cleans staged downloads when a later pinned asset fails', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    Http::fakeSequence()
        ->push(file_get_contents($source.'/ar.tzf.gz'), 200)
        ->push([], 503);

    $this->artisan('voice-input:download', [
        'language' => 'ar',
        '--force' => true,
    ])->assertExitCode(1);

    $version = (new ModelRegistry)->get('ar')['version'];
    expect(is_dir((new VoiceInputPaths)->modelRoot('ar', $version)))->toBeFalse();
});

it('preserves unexpected files in a model directory on removal and reinstall', function (): void {
    $paths = new VoiceInputPaths;
    $model = $paths->modelRoot('ar', (new ModelRegistry)->revision());
    File::ensureDirectoryExists($model);
    file_put_contents($model.'/keep.txt', 'keep');
    $this->artisan('voice-input:remove-model', ['--force' => true])->assertExitCode(1);
    $this->artisan('voice-input:install', [
        '--model-path' => dirname(__DIR__, 2).'/.work/tinyasr-assets',
        '--force' => true,
    ])->assertExitCode(1);
    expect(file_get_contents($model.'/keep.txt'))->toBe('keep');
});

it('applies a host registry in the command and browser without exposing upstream URLs', function (): void {
    $registry = new ModelRegistry;
    $manifest = $registry->manifest();
    $manifest['models']['ar']['languages'][] = 'ar-example';
    $path = tempnam(sys_get_temp_dir(), 'voice-manifest-');
    try {
        file_put_contents($path, json_encode($manifest, JSON_THROW_ON_ERROR));
        app()->instance(ModelRegistry::class, new ModelRegistry($path));
        $html = view('filament-voice-input::assets')->render();
        expect($html)->toContain('ar-example')->not->toContain('raw.githubusercontent.com');
        $this->artisan('voice-input:models')->assertExitCode(0);
    } finally {
        unlink($path);
    }
});

it('honors an English configured default and only installs explicitly selected bundles', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    $manifest = (new ModelRegistry)->manifest();
    config([
        'filament-voice-input.language' => 'en',
        'filament-voice-input.languages' => ['en'],
    ]);

    $this->artisan('voice-input:install', [
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $paths = new VoiceInputPaths;
    $version = $manifest['models']['en']['version'];
    expect(is_dir($paths->modelRoot('en', $version)))->toBeTrue()
        ->and(is_dir($paths->modelRoot('ar', $version)))->toBeFalse();

    $this->artisan('voice-input:verify', ['language' => 'en-US'])->assertExitCode(0);
    $this->artisan('voice-input:doctor')->assertExitCode(0);
    $this->artisan('voice-input:verify', ['--all' => true])->assertExitCode(1);
    $this->artisan('voice-input:remove-model', [
        '--language' => ['en'],
        '--force' => true,
    ])->assertExitCode(0);

    config([
        'filament-voice-input.language' => 'ar',
        'filament-voice-input.languages' => ['ar', 'en'],
    ]);
    $this->artisan('voice-input:install', [
        '--language' => ['ar', 'en'],
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);

    $this->artisan('voice-input:verify', ['--all' => true])->assertExitCode(0);
    expect(is_file($paths->modelRoot('en', $version).'/en-ru-uk.tzf.gz'))->toBeTrue()
        ->and(is_dir($paths->modelRoot('ar', $version)))->toBeTrue()
        ->and(is_dir($paths->modelRoot('en', $version)))->toBeTrue();
});

it('targets English bundles across download, update, verify, models and removal commands', function (): void {
    $source = dirname(__DIR__, 2).'/.work/tinyasr-assets';
    $manifest = (new ModelRegistry)->manifest();
    config(['filament-voice-input.language' => 'en']);

    $this->artisan('voice-input:install', [
        '--no-model' => true,
    ])->assertExitCode(0);

    Http::fake(function (Request $request) use ($source) {
        $file = str_contains($request->url(), 'silero_vad.onnx.gz')
            ? $source.'/silero_vad.onnx.gz'
            : $source.'/en-ru-uk.tzf.gz';

        return Http::response(file_get_contents($file), 200);
    });

    $this->artisan('voice-input:download', [
        '--language' => ['en'],
        '--force' => true,
    ])->assertExitCode(0);
    Http::assertSentCount(2);

    $version = $manifest['models']['en']['version'];
    $this->artisan('voice-input:verify', [
        '--language' => ['en'],
    ])->assertExitCode(0);
    $this->artisan('voice-input:models', [
        '--language' => ['en'],
    ])->expectsOutputToContain('en')->assertExitCode(0);
    $this->artisan('voice-input:update', [
        '--language' => ['en'],
        '--model-version' => $version,
        '--model-path' => $source,
        '--force' => true,
    ])->assertExitCode(0);
    $this->artisan('voice-input:remove-model', [
        '--language' => ['en'],
        '--force' => true,
    ])->assertExitCode(0);

    expect(is_dir((new VoiceInputPaths)->modelRoot('en', $version)))->toBeFalse();
});
