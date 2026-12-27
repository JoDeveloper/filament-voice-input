<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

use InvalidArgumentException;

final class UpdateCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:update
        {language=ar : Registered language or locale}
        {--model-version= : Explicit manifest version to install}
        {--model-path= : Directory containing the explicitly selected assets}
        {--force : Replace the selected model}';

    protected $description = 'Install an explicitly selected compatible TinyASR model revision';

    public function handle(): int
    {
        try {
            $id = $this->registry()->idForLanguage((string) $this->argument('language'));
            $model = $this->registry()->get($id);
            $version = (string) ($model['version'] ?? $this->registry()->revision());
            $selected = $this->option('model-version');
            if (! is_string($selected) || $selected === '') {
                throw new InvalidArgumentException('An explicit --model-version from the pinned manifest is required.');
            }
            if ($selected !== $version) {
                throw new InvalidArgumentException("Version [{$selected}] is not present in the pinned manifest. Refusing an unverified update.");
            }

            $source = $this->option('model-path');
            $result = is_string($source) && $source !== ''
                ? $this->manager()->installFromDirectory((string) $this->argument('language'), $source, (bool) $this->option('force'))
                : $this->manager()->download((string) $this->argument('language'), (bool) $this->option('force'));
            $this->info("Installed selected model {$result['id']} ({$result['version']}).");

            return self::SUCCESS;
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }
}
