<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

use InvalidArgumentException;
use JoDeveloper\FilamentVoiceInput\Support\AssetInstaller;

final class UpdateCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:update
        {language? : Registered language or locale (legacy positional form)}
        {--language=* : Registered language or locale. Repeat for multiple bundles}
        {--model-version= : Explicit manifest version to install}
        {--model-path= : Directory containing the explicitly selected assets}
        {--force : Replace the selected model}';

    protected $description = 'Install an explicitly selected compatible TinyASR model revision';

    public function handle(): int
    {
        try {
            $selected = $this->option('model-version');
            if (! is_string($selected) || $selected === '') {
                throw new InvalidArgumentException('An explicit --model-version from the pinned manifest is required.');
            }

            $languages = $this->requestedLanguages($this->argument('language'));
            foreach ($languages as $language) {
                $id = $this->registry()->idForLanguage($language);
                $model = $this->registry()->get($id);
                $version = (string) ($model['version'] ?? $this->registry()->revision());
                if ($selected !== $version) {
                    throw new InvalidArgumentException("Version [{$selected}] is not present in the pinned {$id} manifest. Refusing an unverified update.");
                }

                (new AssetInstaller($this->paths()))->ensureGitignore();
                $source = $this->option('model-path');
                $result = is_string($source) && $source !== ''
                    ? $this->manager()->installFromDirectory($language, $source, (bool) $this->option('force'))
                    : $this->manager()->download($language, (bool) $this->option('force'));
                $this->info("Installed selected model {$result['id']} ({$result['version']}).");
            }

            return self::SUCCESS;
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }
}
