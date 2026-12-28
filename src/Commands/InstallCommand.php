<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

use JoDeveloper\FilamentVoiceInput\Support\AssetInstaller;
use RuntimeException;

final class InstallCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:install
        {--language=* : Registered language or locale to install. Repeat for multiple bundles}
        {--model-path= : A directory containing the pinned model files}
        {--no-model : Publish engine assets without installing a model}
        {--force : Replace differing published assets}
        {--publish-config : Publish the package configuration file}
        ';

    protected $description = 'Install local TinyASR engine assets and selected TinyASR model bundles';

    public function handle(): int
    {
        try {
            $published = (new AssetInstaller($this->paths()))->publish((bool) $this->option('force'));
            $this->info('Published '.count($published).' voice input asset(s).');

            if ($this->option('publish-config')) {
                $this->publishConfig();
            }

            if ($this->option('no-model')) {
                $this->warn('Model installation skipped.');

                return self::SUCCESS;
            }

            $languages = $this->requestedLanguages();
            $label = $this->languageLabel($languages);

            $source = $this->option('model-path');
            if (is_string($source) && $source !== '') {
                foreach ($languages as $language) {
                    $result = $this->manager()->installFromDirectory($language, $source, (bool) $this->option('force'));
                    $this->info("Installed {$result['id']} model {$result['version']}.");
                }

                return self::SUCCESS;
            }

            if ($this->input->isInteractive() && ! $this->confirm("Download the pinned {$label} model bundle(s) now?", true)) {
                $this->warn("Model installation skipped. Run voice-input:download --language={$languages[0]} when network access is available.");

                return self::SUCCESS;
            }

            foreach ($languages as $language) {
                $result = $this->manager()->download($language, (bool) $this->option('force'));
                $this->info("Installed {$result['id']} model {$result['version']}.");
            }

            return self::SUCCESS;
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }

    private function publishConfig(): void
    {
        if (! function_exists('config_path')) {
            throw new RuntimeException('Laravel config_path() is unavailable.');
        }

        $target = config_path('filament-voice-input.php');
        if (! is_dir(dirname($target))) {
            mkdir(dirname($target), 0755, true);
        }
        if (is_file($target) && ! $this->option('force')) {
            throw new RuntimeException("Configuration already exists at {$target}. Pass --force to replace it.");
        }
        if (! copy($this->paths()->packageConfig(), $target)) {
            throw new RuntimeException("Unable to publish configuration to {$target}.");
        }
        $this->info('Published configuration.');
    }
}
