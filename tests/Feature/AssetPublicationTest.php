<?php

declare(strict_types=1);

use Illuminate\Support\Facades\File;
use JoDeveloper\FilamentVoiceInput\Support\AssetInstaller;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;

it('refuses to publish through a redirected asset path even when forced', function (string $redirect): void {
    $root = sys_get_temp_dir().'/voice-publish-'.bin2hex(random_bytes(8));
    $paths = new VoiceInputPaths($root.'/public');
    $link = $root.'/public/'.$redirect;
    $destination = $root.'/host';
    File::ensureDirectoryExists(dirname($link));
    File::ensureDirectoryExists($destination);
    file_put_contents($destination.'/voice-input.js', 'host content');
    try {
        if (! @symlink(str_ends_with($redirect, '.js') ? $destination.'/voice-input.js' : $destination, $link)) {
            $this->markTestSkipped('Creating symlinks is unavailable.');
        }
        expect(fn () => (new AssetInstaller($paths))->publish(true))
            ->toThrow(RuntimeException::class, 'symlink');
        expect(file_get_contents($destination.'/voice-input.js'))->toBe('host content')
            ->and(scandir($destination))->toBe(['.', '..', 'voice-input.js']);
    } finally {
        if (is_link($link)) {
            unlink($link);
        }
        File::deleteDirectory($root);
    }
})->with(['vendor', 'vendor/filament-voice-input', 'vendor/filament-voice-input/voice-input.js']);
