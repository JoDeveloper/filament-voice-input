<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use InvalidArgumentException;
use RuntimeException;

/**
 * Reads the checked-in model manifest. The manifest is deliberately data-only so
 * an application can inspect model metadata without making a network request.
 */
final class ModelRegistry
{
    /** @var array<string, mixed> */
    private array $manifest;

    public function __construct(?string $manifestPath = null)
    {
        $manifestPath ??= dirname(__DIR__, 2).'/resources/models.json';

        if (! is_file($manifestPath)) {
            throw new RuntimeException("TinyASR model manifest was not found at {$manifestPath}.");
        }

        $decoded = json_decode((string) file_get_contents($manifestPath), true, 512, JSON_THROW_ON_ERROR);

        if (! is_array($decoded) || ! isset($decoded['models']) || ! is_array($decoded['models'])) {
            throw new RuntimeException('The TinyASR model manifest is invalid.');
        }

        $this->manifest = $decoded;
    }

    /** @return array<string, mixed> */
    public function manifest(): array
    {
        return $this->manifest;
    }

    /** @return array<string, array<string, mixed>> */
    public function all(): array
    {
        /** @var array<string, array<string, mixed>> $models */
        $models = $this->manifest['models'];

        return $models;
    }

    /** @return array<string, mixed> */
    public function get(string $id): array
    {
        $model = $this->manifest['models'][$id] ?? null;

        if (! is_array($model)) {
            throw new InvalidArgumentException("Unknown TinyASR model [{$id}].");
        }

        return $model;
    }

    public function has(string $id): bool
    {
        return isset($this->manifest['models'][$id]) && is_array($this->manifest['models'][$id]);
    }

    /**
     * Return the model bundle IDs selected by a list of language tags.
     *
     * Regional aliases that resolve to the same bundle are collapsed while
     * preserving the order in which the caller requested them.
     *
     * @param  array<int, string>  $languages
     * @return array<int, string>
     */
    public function idsForLanguages(array $languages): array
    {
        $ids = [];

        foreach ($languages as $language) {
            $id = $this->idForLanguage($language);
            if (! in_array($id, $ids, true)) {
                $ids[] = $id;
            }
        }

        return $ids;
    }

    /**
     * Return the locale identifiers declared by one model bundle.
     *
     * @return array<int, string>
     */
    public function languagesForModel(string $id): array
    {
        $languages = $this->get($id)['languages'] ?? [];
        if (! is_array($languages)) {
            return [];
        }

        return array_values(array_filter($languages, static fn (mixed $language): bool => is_string($language) && trim($language) !== ''));
    }

    /**
     * TinyASR model IDs are bundles, while locale values select a language in
     * that bundle. Arabic regional locales therefore resolve to the ar bundle.
     */
    public function idForLanguage(string $language): string
    {
        $language = $this->normalizeLanguage($language);

        // A caller may already have a bundle ID. This is useful for scripts
        // that consume `voice-input:models` output and is backwards compatible
        // with manifests whose IDs are also listed as language tags.
        if ($this->has($language)) {
            return $language;
        }

        foreach ($this->all() as $id => $model) {
            foreach ($this->languagesForModel($id) as $supported) {
                if (strtolower((string) $supported) === $language) {
                    return $id;
                }
            }
        }

        $baseLanguage = explode('-', $language, 2)[0];

        foreach ($this->all() as $id => $model) {
            foreach ($this->languagesForModel($id) as $supported) {
                if (strtolower(explode('-', (string) $supported, 2)[0]) === $baseLanguage) {
                    return $id;
                }
            }
        }

        throw new InvalidArgumentException("No TinyASR model is registered for language [{$language}].");
    }

    public function normalizeLanguage(string $language): string
    {
        $language = strtolower(str_replace('_', '-', trim($language)));

        if ($language === '' || preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $language) !== 1) {
            throw new InvalidArgumentException("Invalid TinyASR language [{$language}].");
        }

        return $language;
    }

    public function revision(): string
    {
        return (string) ($this->manifest['revision'] ?? '');
    }
}
