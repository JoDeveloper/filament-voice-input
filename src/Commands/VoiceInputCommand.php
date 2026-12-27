<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

use Illuminate\Console\Command;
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
