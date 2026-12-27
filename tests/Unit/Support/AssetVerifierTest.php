<?php

declare(strict_types=1);

use JoDeveloper\FilamentVoiceInput\Support\AssetVerifier;
use JoDeveloper\FilamentVoiceInput\Support\ModelRegistry;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;

it('rejects an empty published manifest', function (): void {
    $root = sys_get_temp_dir().'/voice-input-verifier-'.bin2hex(random_bytes(5));
    mkdir($root.'/vendor/filament-voice-input', 0755, true);
    file_put_contents($root.'/vendor/filament-voice-input/manifest.json', '{}');

    try {
        $result = (new AssetVerifier(new VoiceInputPaths($root), new ModelRegistry))->verifyPublished();
        expect($result['ok'])->toBeFalse();
    } finally {
        @unlink($root.'/vendor/filament-voice-input/manifest.json');
        @rmdir($root.'/vendor/filament-voice-input');
        @rmdir($root.'/vendor');
        @rmdir($root);
    }
});

it('rejects a missing or corrupted model bundle', function (): void {
    $root = sys_get_temp_dir().'/voice-input-verifier-'.bin2hex(random_bytes(5));

    try {
        $result = (new AssetVerifier(new VoiceInputPaths($root), new ModelRegistry))->verifyModel('ar');
        expect($result['ok'])->toBeFalse();
    } finally {
        @rmdir($root);
    }
});
