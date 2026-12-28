<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

final class RemoveModelCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:remove-model
        {language? : Registered language or locale (legacy positional form)}
        {--language=* : Registered language or locale. Repeat for multiple bundles}
        {--force : Remove without asking for confirmation}';

    protected $description = 'Remove a server-side TinyASR model bundle';

    public function handle(): int
    {
        try {
            $languages = $this->requestedLanguages($this->argument('language'));
            $label = $this->languageLabel($languages);
            if (! $this->option('force') && (! $this->input->isInteractive() || ! $this->confirm("Remove the server-side {$label} model bundle(s)?", false))) {
                $this->warn('Removal cancelled.');

                return self::SUCCESS;
            }

            foreach ($languages as $language) {
                $removed = $this->manager()->remove($language);
                $removed ? $this->info("Removed the {$language} model.") : $this->line("No installed {$language} model was found.");
            }

            return self::SUCCESS;
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }
}
