<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use Throwable;

final class AssetVerifier
{
    public function __construct(
        private readonly VoiceInputPaths $paths,
        private readonly ModelRegistry $models,
    ) {}

    /** @return array{ok: bool, checks: array<int, array<string, mixed>>} */
    public function verifyPublished(): array
    {
        $checks = [];
        $manifestPath = $this->paths->manifestFile();
        $manifest = $this->readManifest($manifestPath);

        if ($manifest === null) {
            $checks[] = ['name' => 'asset manifest', 'ok' => false, 'path' => $manifestPath, 'message' => 'missing or invalid JSON'];

            return ['ok' => false, 'checks' => $checks];
        }

        $sourceManifestPath = $this->paths->packageDist().'/manifest.json';
        $sourceManifest = $this->readManifest($sourceManifestPath);
        if ($sourceManifest === null) {
            $checks[] = ['name' => 'source asset manifest', 'ok' => false, 'path' => $sourceManifestPath, 'message' => 'missing or invalid JSON'];

            return ['ok' => false, 'checks' => $checks];
        }

        // The published manifest is data delivered to a browser, so it cannot
        // be the source of truth for its own hashes. Compare the complete
        // generated manifest to the package build output before checking files.
        $matchesSource = $this->canonicalJson($manifest) === $this->canonicalJson($sourceManifest);
        $checks[] = [
            'name' => 'asset manifest provenance',
            'ok' => $matchesSource,
            'path' => $manifestPath,
            'message' => $matchesSource ? 'matches package build manifest' : 'differs from package build manifest',
        ];
        if (! $matchesSource) {
            return ['ok' => false, 'checks' => $checks];
        }

        $assets = $manifest['assets'] ?? null;
        if (! is_array($assets) || $assets === []) {
            $checks[] = ['name' => 'asset entries', 'ok' => false, 'message' => 'manifest contains no assets'];

            return ['ok' => false, 'checks' => $checks];
        }

        foreach ($assets as $name => $asset) {
            if (! is_array($asset) || ! is_string($asset['file'] ?? null)) {
                $checks[] = ['name' => (string) $name, 'ok' => false, 'message' => 'invalid asset entry'];

                continue;
            }

            if (! isset($asset['bytes'], $asset['sha256']) || ! is_int($asset['bytes']) || ! is_string($asset['sha256'])) {
                $checks[] = ['name' => (string) $name, 'ok' => false, 'message' => 'asset entry has no integrity metadata'];

                continue;
            }

            if (str_contains($asset['file'], '..') || str_starts_with($asset['file'], '/')) {
                $checks[] = ['name' => (string) $name, 'ok' => false, 'message' => 'asset path is unsafe'];

                continue;
            }

            $file = $this->paths->assetRoot().'/'.ltrim($asset['file'], '/');
            $checks[] = $this->verifyFile((string) $name, $file, $asset);
        }

        return ['ok' => ! in_array(false, array_column($checks, 'ok'), true), 'checks' => $checks];
    }

    /** @return array{ok: bool, checks: array<int, array<string, mixed>>} */
    public function verifyModel(string $id): array
    {
        $model = $this->models->get($id);
        $version = (string) ($model['version'] ?? $this->models->revision());
        $checks = [];

        $keys = isset($model['lid']) ? ['model', 'vad', 'lid'] : ['model', 'vad'];
        foreach ($keys as $key) {
            $metadata = $model[$key] ?? null;
            if (! is_array($metadata) || ! is_string($metadata['file'] ?? null)) {
                $checks[] = ['name' => $key, 'ok' => false, 'message' => 'invalid model manifest entry'];

                continue;
            }

            $checks[] = $this->verifyFile($key, $this->paths->modelFile($id, $version, $metadata['file']), $metadata);
        }

        return ['ok' => ! in_array(false, array_column($checks, 'ok'), true), 'checks' => $checks];
    }

    /** @param array<string, mixed> $metadata */
    private function verifyFile(string $name, string $file, array $metadata): array
    {
        if (! is_file($file)) {
            return ['name' => $name, 'ok' => false, 'path' => $file, 'message' => 'missing'];
        }

        $actualBytes = filesize($file);
        $expectedBytes = isset($metadata['bytes']) ? (int) $metadata['bytes'] : null;
        $actualHash = hash_file('sha256', $file);
        $expectedHash = isset($metadata['sha256']) ? strtolower((string) $metadata['sha256']) : null;
        $ok = ($expectedBytes === null || $actualBytes === $expectedBytes)
            && ($expectedHash === null || strtolower((string) $actualHash) === $expectedHash);

        return [
            'name' => $name,
            'ok' => $ok,
            'path' => $file,
            'bytes' => $actualBytes,
            'sha256' => $actualHash,
            'message' => $ok ? 'verified' : 'checksum or size mismatch',
        ];
    }

    /** @return array<string, mixed>|null */
    private function readManifest(string $file): ?array
    {
        try {
            if (! is_file($file)) {
                return null;
            }

            $manifest = json_decode((string) file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);

            return is_array($manifest) ? $manifest : null;
        } catch (Throwable) {
            return null;
        }
    }

    /** @param array<string, mixed> $value */
    private function canonicalJson(array $value): string
    {
        $normalize = static function (mixed $item) use (&$normalize): mixed {
            if (! is_array($item)) {
                return $item;
            }

            if (array_is_list($item)) {
                return array_map($normalize, $item);
            }

            ksort($item);

            return array_map($normalize, $item);
        };

        return json_encode($normalize($value), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
    }
}
