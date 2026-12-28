<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

final class ModelsCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:models
        {--language=* : Restrict output to selected language bundles}';

    protected $description = 'List pinned and installed TinyASR models';

    public function handle(): int
    {
        $installed = $this->manager()->installed();
        $selected = $this->requestedLanguages(null, false);
        $ids = $selected === []
            ? array_keys($this->registry()->all())
            : $this->registry()->idsForLanguages($selected);
        $rows = [];
        foreach ($ids as $id) {
            $model = $this->registry()->get($id);
            $rows[] = [
                $id,
                (string) ($model['version'] ?? $this->registry()->revision()),
                implode(', ', array_slice($this->registry()->languagesForModel($id), 0, 4)),
                ! empty($installed[$id]['installed']) ? 'installed and verified' : 'not installed',
            ];
        }
        $this->table(['ID', 'PINNED REVISION', 'LANGUAGES', 'STATUS'], $rows);

        return self::SUCCESS;
    }
}
