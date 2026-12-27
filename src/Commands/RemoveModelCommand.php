<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

final class RemoveModelCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:remove-model
        {language=ar : Registered language or locale}
        {--force : Remove without asking for confirmation}';

    protected $description = 'Remove a server-side TinyASR model bundle';

    public function handle(): int
    {
        $language = (string) $this->argument('language');
        if (! $this->option('force') && (! $this->input->isInteractive() || ! $this->confirm("Remove the server-side {$language} model?", false))) {
            $this->warn('Removal cancelled.');

            return self::SUCCESS;
        }

        try {
            $removed = $this->manager()->remove($language);
            $removed ? $this->info("Removed the {$language} model.") : $this->line('No installed model was found.');

            return self::SUCCESS;
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }
}
