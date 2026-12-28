<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use RuntimeException;

final class VoiceInputPaths
{
    public function __construct(private readonly ?string $publicDirectory = null) {}

    public function packageRoot(): string
    {
        return dirname(__DIR__, 2);
    }

    public function packageDist(): string
    {
        return $this->packageRoot().'/dist';
    }

    public function packageConfig(): string
    {
        return $this->packageRoot().'/config/filament-voice-input.php';
    }

    public function publicDirectory(): string
    {
        if ($this->publicDirectory !== null) {
            return rtrim($this->publicDirectory, '/');
        }

        try {
            if (function_exists('public_path')) {
                return rtrim((string) public_path(), '/');
            }
        } catch (\Throwable) {
            // The helper can be loaded before an application container exists.
        }

        try {
            if (function_exists('base_path')) {
                return rtrim((string) base_path('public'), '/');
            }
        } catch (\Throwable) {
            // Fall through to the package-local development directory.
        }

        return $this->packageRoot().'/.voice-input-public';
    }

    public function baseUrl(): string
    {
        $configured = '/vendor/filament-voice-input';
        try {
            if (function_exists('config')) {
                $configured = config('filament-voice-input.assets.base_url', $configured);
            }
        } catch (\Throwable) {
            // The package can be inspected outside a booted Laravel app.
        }

        if (preg_match('#^(?:[a-z][a-z0-9+.-]*:|//)#i', (string) $configured) === 1) {
            throw new RuntimeException('Voice input assets must use a same-origin absolute path.');
        }

        if (! preg_match('#^/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*/?$#D', (string) $configured) || str_contains((string) $configured, '..') || str_contains((string) $configured, '?') || str_contains((string) $configured, '#')) {
            throw new RuntimeException('Voice input asset base URL may not contain path traversal segments.');
        }

        return '/'.trim((string) $configured, '/');
    }

    public function assetRoot(): string
    {
        $baseUrl = $this->baseUrl();

        return $this->publicDirectory().$baseUrl;
    }

    public function assertWritableAssetPath(): void
    {
        $path = $this->publicDirectory();
        foreach (explode('/', trim($this->baseUrl(), '/')) as $segment) {
            $path .= '/'.$segment;
            if (is_link($path)) {
                throw new RuntimeException("Refusing to modify a symlinked asset path [{$path}].");
            }
        }
    }

    public function modelRoot(string $id, string $version): string
    {
        $this->assertSafeSegment($id);
        $this->assertSafeSegment($version);

        return $this->assetRoot().'/models/'.$id.'/'.$version;
    }

    public function modelFile(string $id, string $version, string $file): string
    {
        $this->assertSafeSegment($file);

        return $this->modelRoot($id, $version).'/'.$file;
    }

    public function manifestFile(): string
    {
        return $this->assetRoot().'/manifest.json';
    }

    private function assertSafeSegment(string $segment): void
    {
        if ($segment === '' || $segment === '.' || $segment === '..' || str_contains($segment, '/') || str_contains($segment, '\\')) {
            throw new RuntimeException('Unsafe voice input asset path segment.');
        }
    }
}
