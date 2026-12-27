<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

final class ModelsCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:models';

    protected $description = 'List pinned and installed TinyASR models';

    public function handle(): int
    {
        $installed = $this->manager()->installed();
        $rows = [];
        foreach ($this->registry()->all() as $id => $model) {
            $rows[] = [
                $id,
                (string) ($model['version'] ?? $this->registry()->revision()),
                implode(', ', array_slice($model['languages'] ?? [], 0, 4)),
                ! empty($installed[$id]['installed']) ? 'installed and verified' : 'not installed',
            ];
        }
        $this->table(['ID', 'PINNED REVISION', 'LANGUAGES', 'STATUS'], $rows);

        return self::SUCCESS;
    }
}
