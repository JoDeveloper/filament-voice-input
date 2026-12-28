<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

use JoDeveloper\FilamentVoiceInput\Support\AssetInstaller;

final class DownloadCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:download
        {language? : Registered language or locale (legacy positional form)}
        {--language=* : Registered language or locale. Repeat for multiple bundles}
        {--force : Replace an existing model}
        {--retries=3 : Maximum download attempts}';

    protected $description = 'Download and verify a pinned TinyASR model';

    public function handle(): int
    {
        try {
            $languages = $this->requestedLanguages($this->argument('language'));
            (new AssetInstaller($this->paths()))->ensureGitignore();
            foreach ($languages as $language) {
                $this->line("Downloading the pinned TinyASR model for {$language}...");
                $result = $this->manager()->download($language, (bool) $this->option('force'), max(1, (int) $this->option('retries')));
                $this->info("Installed and verified {$result['id']} ({$result['version']}).");
            }

            return self::SUCCESS;
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }
}
