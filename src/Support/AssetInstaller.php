<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use RuntimeException;

final class AssetInstaller
{
    public function __construct(private readonly VoiceInputPaths $paths) {}

    /** @return array<int, string> */
    public function publish(bool $force = false): array
    {
        $sourceDirectory = $this->paths->packageDist();
        if (! is_dir($sourceDirectory)) {
            throw new RuntimeException("Package asset directory [{$sourceDirectory}] does not exist. Run npm run build first.");
        }

        $this->ensureGitignore();

        return $this->copyDirectory($sourceDirectory, $this->paths->assetRoot(), $force);
    }

    /** Keep published assets and models out of the application's repository. */
    public function ensureGitignore(): void
    {
        $this->paths->assertWritableAssetPath();
        $directory = $this->paths->assetRoot();
        if (! is_dir($directory) && ! mkdir($directory, 0755, true) && ! is_dir($directory)) {
            throw new RuntimeException("Unable to create voice input asset directory [{$directory}].");
        }

        $path = $directory.'/.gitignore';
        if (is_link($path)) {
            throw new RuntimeException("Refusing to modify symlinked asset ignore file [{$path}].");
        }

        $existing = is_file($path) ? file_get_contents($path) : '';
        if ($existing === false) {
            throw new RuntimeException("Unable to read asset ignore file [{$path}].");
        }
        // A custom asset URL may point at a directory shared with the application.
        $rules = '*';
        if ($this->paths->baseUrl() !== '/vendor/filament-voice-input') {
            $assets = array_diff(scandir($this->paths->packageDist()) ?: [], ['.', '..']);
            $rules = implode("\n", ['/.gitignore', '/models/', ...array_map(fn ($file) => '/'.$file, $assets)]);
        }

        $block = "# Managed by jodeveloper/filament-voice-input\n".$rules;
        if (str_ends_with(rtrim($existing), $block)) {
            return;
        }

        $contents = ($existing === '' ? '' : "\n").$block."\n";
        if (file_put_contents($path, $contents, FILE_APPEND | LOCK_EX) !== strlen($contents)) {
            throw new RuntimeException("Unable to write asset ignore file [{$path}].");
        }
    }

    /** @return array<int, string> */
    private function copyDirectory(string $sourceDirectory, string $targetDirectory, bool $force): array
    {
        if (! is_dir($targetDirectory) && ! mkdir($targetDirectory, 0755, true) && ! is_dir($targetDirectory)) {
            throw new RuntimeException("Unable to create public asset directory [{$targetDirectory}].");
        }

        $published = [];
        $entries = scandir($sourceDirectory);
        if ($entries === false) {
            throw new RuntimeException("Unable to inspect package asset directory [{$sourceDirectory}].");
        }

        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || ($entry === 'models' && $sourceDirectory === $this->paths->packageDist())) {
                continue;
            }

            $source = $sourceDirectory.'/'.$entry;
            $target = $targetDirectory.'/'.$entry;
            if (is_link($source) || is_link($target)) {
                throw new RuntimeException("Refusing to replace a symlinked asset [{$target}].");
            }
            if (is_dir($source)) {
                $this->copyDirectory($source, $target, $force);
                $published[] = $entry.'/';
            } elseif (is_file($source)) {
                if (! $force && is_file($target) && hash_file('sha256', $source) !== hash_file('sha256', $target)) {
                    throw new RuntimeException("Published asset [{$target}] differs. Pass --force to replace it.");
                }
                if (! copy($source, $target)) {
                    throw new RuntimeException("Unable to publish asset [{$entry}].");
                }
                $published[] = $entry;
            }
        }

        return $published;
    }
}
