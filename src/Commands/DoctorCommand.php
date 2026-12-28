<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

final class DoctorCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:doctor
        {--language=* : Check selected language bundles. Repeat for multiple bundles}
        {--all : Check every model bundle in the pinned registry}';

    protected $description = 'Check server-side voice input installation';

    public function handle(): int
    {
        try {
            return $this->diagnose();
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }

    private function diagnose(): int
    {
        $failures = 0;
        $checks = [
            ['configuration file', $this->paths()->packageConfig()],
            ['published asset directory', $this->paths()->assetRoot()],
            ['model manifest', dirname(__DIR__, 2).'/resources/models.json'],
            ['translations', dirname(__DIR__, 2).'/resources/lang'],
        ];

        foreach (['ar', 'en'] as $locale) {
            foreach (['messages', 'diagnostics'] as $group) {
                $name = "{$locale}/{$group}.php";
                $checks[] = ["translation {$name}", dirname(__DIR__, 2).'/resources/lang/'.$name];
                $override = lang_path('vendor/filament-voice-input/'.$name);
                if (file_exists($override)) {
                    $checks[] = ["published translation {$name}", $override];
                }
            }
        }
        if (! config('filament-voice-input.enabled')) {
            $this->warn('Voice input is disabled in the application configuration.');
        }
        $this->line('  INFO runtime path '.$this->paths()->baseUrl());
        $this->line('  INFO published directory '.(is_writable($this->paths()->assetRoot()) ? 'writable' : 'read-only for this user'));
        if (! extension_loaded('openssl')) {
            $this->warn('OpenSSL is unavailable. Check HTTPS downloads or use --model-path.');
        }
        foreach ($checks as [$name, $path]) {
            $exists = is_readable($path);
            $exists ? $this->line("  <info>PASS</info> {$name}: {$path}") : $this->error("  FAIL {$name}: {$path}");
            $failures += $exists ? 0 : 1;
        }

        $assets = $this->verifier()->verifyPublished();
        $this->printChecks($assets['checks']);
        $failures += $assets['ok'] ? 0 : 1;

        $this->line('  INFO browser support, secure context, microphone permission, cache quota and network status are browser diagnostics.');
        $installed = $this->manager()->installed();
        $ids = $this->option('all')
            ? array_keys($this->registry()->all())
            : $this->registry()->idsForLanguages($this->requestedLanguages());
        foreach ($ids as $id) {
            $model = $installed[$id] ?? null;
            if (is_array($model) && ! empty($model['installed'])) {
                $this->line("  <info>PASS</info> {$id} model: installed and verified");
            } else {
                $this->warn("  {$id} model: not installed or failed verification");
                $failures++;
            }
        }

        return $failures === 0 ? self::SUCCESS : self::FAILURE;
    }
}
