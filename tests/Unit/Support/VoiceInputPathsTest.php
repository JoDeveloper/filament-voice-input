<?php

declare(strict_types=1);

use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;

it('keeps model paths beneath the configured same-origin asset root', function (): void {
    $paths = new VoiceInputPaths('/tmp/voice-input-test');

    expect($paths->baseUrl())->toBe('/vendor/filament-voice-input')
        ->and($paths->modelFile('ar', 'revision', 'ar.tzf.gz'))
        ->toBe('/tmp/voice-input-test/vendor/filament-voice-input/models/ar/revision/ar.tzf.gz');
});

it('rejects path traversal segments', function (): void {
    $paths = new VoiceInputPaths('/tmp/voice-input-test');

    expect(fn (): string => $paths->modelRoot('../outside', 'revision'))
        ->toThrow(RuntimeException::class);
});
