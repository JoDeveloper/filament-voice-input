<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

use Illuminate\Console\Command;
use InvalidArgumentException;
use JoDeveloper\FilamentVoiceInput\Support\AssetVerifier;
use JoDeveloper\FilamentVoiceInput\Support\ModelManager;
use JoDeveloper\FilamentVoiceInput\Support\ModelRegistry;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;

abstract class VoiceInputCommand extends Command
{
    protected function registry(): ModelRegistry
    {
        return app(ModelRegistry::class);
    }

    protected function paths(): VoiceInputPaths
    {
        return new VoiceInputPaths;
    }

    protected function manager(): ModelManager
    {
        return new ModelManager($this->registry(), $this->paths());
    }

    protected function verifier(): AssetVerifier
    {
        return new AssetVerifier($this->paths(), $this->registry());
    }

    /**
     * Resolve the application's configured default without making a model
     * choice from the complete registry. This keeps Arabic as the package
     * default while allowing a host configured for English to stay English.
     */
    protected function configuredLanguage(): string
    {
        $language = config('filament-voice-input.language');
        if (is_string($language) && trim($language) !== '') {
            return trim($language);
        }

        $languages = config('filament-voice-input.languages', []);
        if (is_array($languages)) {
            foreach ($languages as $language) {
                if (is_string($language) && trim($language) !== '') {
                    return trim($language);
                }
            }
        }

        return 'ar';
    }

    /**
     * Resolve positional and repeatable `--language` selectors.
     *
     * The returned values retain the caller's locale spelling for readable
     * command output, while duplicate regional aliases are collapsed by their
     * resolved model bundle ID.
     *
     * @return array<int, string>
     */
    protected function requestedLanguages(?string $argument = null, bool $useConfiguredDefault = true): array
    {
        $values = [];
        $option = $this->option('language');

        if (is_array($option)) {
            $values = $option;
        } elseif (is_string($option) && trim($option) !== '') {
            $values = [$option];
        }

        if (is_string($argument) && trim($argument) !== '') {
            $values[] = $argument;
        }

        if ($values === [] && $useConfiguredDefault) {
            $values[] = $this->configuredLanguage();
        }

        $languages = [];
        $ids = [];
        foreach ($values as $value) {
            if (! is_string($value) || trim($value) === '') {
                throw new InvalidArgumentException('Every language selector must be a non-empty string.');
            }

            $value = trim($value);
            $id = $this->registry()->idForLanguage($value);
            if (! in_array($id, $ids, true)) {
                $ids[] = $id;
                $languages[] = $value;
            }
        }

        return $languages;
    }

    /** @param  array<int, string>  $languages */
    protected function languageLabel(array $languages): string
    {
        return implode(', ', $languages);
    }

    protected function printChecks(array $checks): void
    {
        foreach ($checks as $check) {
            $name = (string) ($check['name'] ?? 'asset');
            $ok = (bool) ($check['ok'] ?? false);
            $message = (string) ($check['message'] ?? '');
            $ok ? $this->line("  <info>PASS</info> {$name} {$message}") : $this->error("  FAIL {$name} {$message}");
        }
    }
}
