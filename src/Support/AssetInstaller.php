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

        $targetDirectory = $this->paths->assetRoot();
        if (! is_dir($targetDirectory) && ! mkdir($targetDirectory, 0755, true) && ! is_dir($targetDirectory)) {
            throw new RuntimeException("Unable to create public asset directory [{$targetDirectory}].");
        }

        $published = [];
        $entries = scandir($sourceDirectory);
        if ($entries === false) {
            throw new RuntimeException("Unable to inspect package asset directory [{$sourceDirectory}].");
        }

        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || $entry === 'models') {
                continue;
            }

            $source = $sourceDirectory.'/'.$entry;
            $target = $targetDirectory.'/'.$entry;
            if (is_link($target)) {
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

    private function copyDirectory(string $source, string $target, bool $force): void
    {
        if (! is_dir($target) && ! mkdir($target, 0755, true) && ! is_dir($target)) {
            throw new RuntimeException("Unable to create asset directory [{$target}].");
        }

        foreach (scandir($source) ?: [] as $entry) {
            if ($entry === '.' || $entry === '..') {
                continue;
            }
            $from = $source.'/'.$entry;
            $to = $target.'/'.$entry;
            if (is_dir($from)) {
                $this->copyDirectory($from, $to, $force);
            } elseif ($force || ! is_file($to) || hash_file('sha256', $from) === hash_file('sha256', $to)) {
                if (! copy($from, $to)) {
                    throw new RuntimeException("Unable to publish asset [{$entry}].");
                }
            } else {
                throw new RuntimeException("Published asset [{$to}] differs. Pass --force to replace it.");
            }
        }
    }
}
