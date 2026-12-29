<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use Closure;
use Illuminate\Support\Facades\Http;
use RuntimeException;

final class ModelManager
{
    /** @var Closure(string): string|null */
    private readonly ?Closure $downloader;

    /**
     * @param  (Closure(string): string)|null  $downloader
     */
    public function __construct(
        private readonly ModelRegistry $registry,
        private readonly VoiceInputPaths $paths,
        ?Closure $downloader = null,
    ) {
        $this->downloader = $downloader;
    }

    /**
     * Install a verified model bundle from its manifest's compressed assets.
     * The source files are copied atomically.
     */
    public function installFromDirectory(string $language, string $directory, bool $force = false): array
    {
        $id = $this->registry->idForLanguage($language);
        $model = $this->registry->get($id);
        $version = (string) ($model['version'] ?? $this->registry->revision());
        $directory = rtrim($directory, '/');

        if (! is_dir($directory)) {
            throw new RuntimeException("Model source directory [{$directory}] does not exist.");
        }

        $files = [];
        foreach ($this->assetKeys($model) as $key) {
            $metadata = $model[$key] ?? null;
            if (! is_array($metadata) || ! is_string($metadata['file'] ?? null)) {
                throw new RuntimeException("Model manifest entry [{$key}] is invalid.");
            }

            $source = $directory.'/'.$metadata['file'];
            if (! is_file($source)) {
                throw new RuntimeException("Model source file [{$source}] does not exist.");
            }

            $files[$key] = [$source, $metadata];
        }

        return $this->installFiles($id, $version, $files, $force);
    }

    /**
     * Download the pinned files. A downloader may be supplied by tests or by
     * an air-gapped integration. No latest or branch URL is ever constructed.
     *
     * @return array{model: string, vad: string, lid?: string, version: string, id: string}
     */
    public function download(string $language, bool $force = false, int $retries = 3): array
    {
        $id = $this->registry->idForLanguage($language);
        $model = $this->registry->get($id);
        $version = (string) ($model['version'] ?? $this->registry->revision());
        if (! $force && $this->isInstalled($language)) {
            return $this->installedPaths($id, $version);
        }
        $files = [];
        $temporaryPaths = [];

        try {
            foreach ($this->assetKeys($model) as $key) {
                $metadata = $model[$key] ?? null;
                if (! is_array($metadata) || ! is_string($metadata['url'] ?? null)) {
                    throw new RuntimeException("Model manifest entry [{$key}] has no pinned URL.");
                }

                $bytes = $this->fetch((string) $metadata['url'], $retries);
                $temporary = tempnam(sys_get_temp_dir(), 'voice-input-model-');
                if ($temporary === false) {
                    throw new RuntimeException("Unable to stage downloaded {$key} asset.");
                }
                $temporaryPaths[] = $temporary;
                if (file_put_contents($temporary, $bytes, LOCK_EX) !== strlen($bytes)) {
                    throw new RuntimeException("Unable to stage downloaded {$key} asset.");
                }

                $files[$key] = [$temporary, $metadata];
            }

            return $this->installFiles($id, $version, $files, $force);
        } finally {
            foreach ($temporaryPaths as $temporary) {
                if (is_file($temporary)) {
                    @unlink($temporary);
                }
            }
        }
    }

    /** @return array{model: string, vad: string, lid?: string, version: string, id: string} */
    private function installFiles(string $id, string $version, array $files, bool $force = false): array
    {
        $targetDirectory = $this->paths->modelRoot($id, $version);
        $this->assertModelDirectory($id, $targetDirectory);

        return $this->withModelLock($targetDirectory, fn (): array => $this->installFilesLocked($id, $version, $files, $force, $targetDirectory));
    }

    /** @return array{model: string, vad: string, lid?: string, version: string, id: string} */
    private function installFilesLocked(string $id, string $version, array $files, bool $force, string $targetDirectory): array
    {
        $this->assertModelDirectory($id, $targetDirectory);
        $targetExists = $this->pathExists($targetDirectory);
        if ($targetExists && is_link($targetDirectory)) {
            throw new RuntimeException("Refusing to replace symlinked model directory [{$targetDirectory}].");
        }
        if ($targetExists && ! is_dir($targetDirectory)) {
            throw new RuntimeException("Refusing to replace non-directory model path [{$targetDirectory}].");
        }
        if (! $force && is_dir($targetDirectory)) {
            $verification = (new AssetVerifier($this->paths, $this->registry))->verifyModel($id);
            if ($verification['ok']) {
                return $this->installedPaths($id, $version);
            }

            throw new RuntimeException("Model [{$id}] is already installed but failed verification. Use --force to replace it.");
        }

        $staging = dirname($targetDirectory).'/.'.basename($targetDirectory).'.partial-'.bin2hex(random_bytes(6));
        if (! is_dir($staging) && ! mkdir($staging, 0755, true) && ! is_dir($staging)) {
            throw new RuntimeException("Unable to create model staging directory [{$staging}].");
        }

        $backup = null;

        try {
            foreach ($files as [$source, $metadata]) {
                $file = (string) $metadata['file'];
                $target = $staging.'/'.$file;
                if (! copy($source, $target)) {
                    throw new RuntimeException("Unable to stage model file [{$file}].");
                }

                $actualBytes = filesize($target);
                $actualHash = hash_file('sha256', $target);
                if (isset($metadata['bytes']) && $actualBytes !== (int) $metadata['bytes']) {
                    throw new RuntimeException("Size verification failed for [{$file}].");
                }
                if (isset($metadata['sha256']) && strtolower((string) $metadata['sha256']) !== strtolower((string) $actualHash)) {
                    throw new RuntimeException("SHA-256 verification failed for [{$file}].");
                }
            }

            if ($targetExists) {
                $backup = dirname($targetDirectory).'/.'.basename($targetDirectory).'.previous-'.bin2hex(random_bytes(6));
                if (! rename($targetDirectory, $backup)) {
                    throw new RuntimeException("Unable to stage the previous model directory [{$targetDirectory}].");
                }
            }
            if (! rename($staging, $targetDirectory)) {
                if ($backup !== null && $this->pathExists($backup) && ! $this->pathExists($targetDirectory)) {
                    @rename($backup, $targetDirectory);
                }
                throw new RuntimeException("Unable to activate model directory [{$targetDirectory}].");
            }

            // Keep the old tree. It may contain application-managed files,
            // and server-side cleanup is intentionally explicit.
            if ($backup !== null && $this->pathExists($backup)) {
                try {
                    // A same-version backup with only package-owned files
                    // can be removed. Unknown entries or links remain
                    // untouched for an administrator to review.
                    $this->assertModelDirectory($id, $backup);
                    $this->removeDirectory($backup);
                } catch (\Throwable) {
                    // Preserve a backup when its contents are not safe to
                    // classify as package-owned.
                }
            }

            return $this->installedPaths($id, $version);
        } catch (\Throwable $exception) {
            if ($this->pathExists($staging)) {
                try {
                    $this->removeDirectory($staging);
                } catch (\Throwable) {
                    // Preserve the original activation error.
                }
            }
            if ($backup !== null && $this->pathExists($backup) && ! $this->pathExists($targetDirectory)) {
                @rename($backup, $targetDirectory);
            }
            throw $exception;
        }
    }

    public function isInstalled(string $language): bool
    {
        $id = $this->registry->idForLanguage($language);

        return (new AssetVerifier($this->paths, $this->registry))->verifyModel($id)['ok'];
    }

    /** @return array<string, array<string, mixed>> */
    public function installed(): array
    {
        $installed = [];
        foreach ($this->registry->all() as $id => $model) {
            $verification = (new AssetVerifier($this->paths, $this->registry))->verifyModel($id);
            $installed[$id] = [
                'version' => (string) ($model['version'] ?? $this->registry->revision()),
                'installed' => $verification['ok'],
                'checks' => $verification['checks'],
            ];
        }

        return $installed;
    }

    public function remove(string $language): bool
    {
        $id = $this->registry->idForLanguage($language);
        $model = $this->registry->get($id);
        $version = (string) ($model['version'] ?? $this->registry->revision());
        $directory = $this->paths->modelRoot($id, $version);

        if (! is_dir($directory)) {
            return false;
        }

        $this->assertModelDirectory($id, $directory);

        return $this->withModelLock($directory, function () use ($id, $directory): bool {
            // Re-check after acquiring the lock in case an install completed
            // while this command was waiting.
            if (! is_dir($directory)) {
                return false;
            }
            $this->assertModelDirectory($id, $directory);
            $this->removeDirectory($directory);

            return true;
        });
    }

    private function fetch(string $url, int $retries): string
    {
        $attempts = max(1, $retries);
        $last = null;

        for ($attempt = 1; $attempt <= $attempts; $attempt++) {
            try {
                if ($this->downloader !== null) {
                    return (string) ($this->downloader)($url);
                }

                $response = Http::timeout(120)->get($url);
                if ($response->successful()) {
                    return $response->body();
                }

                $last = new RuntimeException("Download failed with HTTP {$response->status()}.");
            } catch (\Throwable $exception) {
                $last = $exception;
            }
        }

        throw new RuntimeException("Unable to download pinned TinyASR asset from {$url}.", 0, $last);
    }

    private function assertModelDirectory(string $id, string $directory): void
    {
        $this->paths->assertWritableAssetPath();
        foreach ([$directory, dirname($directory), dirname($directory, 2)] as $path) {
            if (is_link($path)) {
                throw new RuntimeException("Refusing to modify a symlinked model path [{$path}].");
            }
        }
        if (! is_dir($directory)) {
            return;
        }
        $model = $this->registry->get($id);
        $allowed = ['.', '..', $model['model']['file'], $model['vad']['file']];
        if (isset($model['lid'])) {
            $allowed[] = $model['lid']['file'];
        }
        $entries = scandir($directory);
        if ($entries === false || array_diff($entries, $allowed)) {
            throw new RuntimeException("Unrecognized files in [{$directory}]. Move them before modifying the model.");
        }
        foreach (array_diff($entries, ['.', '..']) as $entry) {
            $file = $directory.'/'.$entry;
            if (is_link($file) || ! is_file($file)) {
                throw new RuntimeException("Refusing to modify non-regular model asset [{$file}].");
            }
        }
    }

    /** Only flat, package-owned trees can be removed. */
    private function removeDirectory(string $directory): void
    {
        if (is_link($directory) || ! is_dir($directory)) {
            throw new RuntimeException("Refusing to remove an invalid model directory [{$directory}].");
        }
        $entries = scandir($directory);
        if ($entries === false) {
            throw new RuntimeException("Unable to inspect model directory [{$directory}].");
        }
        foreach (array_diff($entries, ['.', '..']) as $entry) {
            $path = $directory.'/'.$entry;
            if (is_link($path) || ! is_file($path) || ! unlink($path)) {
                throw new RuntimeException("Unable to remove model asset [{$path}].");
            }
        }
        if (! rmdir($directory)) {
            throw new RuntimeException("Unable to remove model directory [{$directory}].");
        }
    }

    private function pathExists(string $path): bool
    {
        return file_exists($path) || is_link($path);
    }

    /** @return array{model: string, vad: string, lid?: string, version: string, id: string} */
    private function installedPaths(string $id, string $version): array
    {
        $model = $this->registry->get($id);
        $paths = ['id' => $id, 'version' => $version];
        foreach ($this->assetKeys($model) as $key) {
            $paths[$key] = $this->paths->modelFile($id, $version, (string) $model[$key]['file']);
        }

        return $paths;
    }

    /** @param array<string, mixed> $model
     * @return array<int, string>
     */
    private function assetKeys(array $model): array
    {
        return isset($model['lid']) ? ['model', 'vad', 'lid'] : ['model', 'vad'];
    }

    /** @template T of mixed
     * @param  Closure(): T  $operation
     * @return T
     */
    private function withModelLock(string $directory, Closure $operation): mixed
    {
        $lockDirectory = dirname($directory);
        if (is_link($lockDirectory)) {
            throw new RuntimeException("Refusing to lock inside a symlinked model path [{$lockDirectory}].");
        }
        if (! is_dir($lockDirectory) && ! mkdir($lockDirectory, 0755, true) && ! is_dir($lockDirectory)) {
            throw new RuntimeException("Unable to create model lock directory [{$lockDirectory}].");
        }

        $lockPath = $lockDirectory.'/.'.basename($directory).'.lock';
        if (is_link($lockPath)) {
            throw new RuntimeException("Refusing to use symlinked model lock [{$lockPath}].");
        }
        $lock = fopen($lockPath, 'c');
        if ($lock === false) {
            throw new RuntimeException("Unable to open model lock [{$lockPath}].");
        }
        if (! flock($lock, LOCK_EX)) {
            fclose($lock);
            throw new RuntimeException("Unable to acquire model lock [{$lockPath}].");
        }

        try {
            return $operation();
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }
}
