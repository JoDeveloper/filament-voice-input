<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

final class VerifyCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:verify
        {language? : Verify one model bundle only (legacy positional form)}
        {--language=* : Verify selected language bundles. Repeat for multiple bundles}
        {--all : Verify every model bundle in the pinned registry}';

    protected $description = 'Verify published engine assets and model checksums';

    public function handle(): int
    {
        $result = $this->verifier()->verifyPublished();
        $this->printChecks($result['checks']);

        try {
            $languages = $this->option('all')
                ? []
                : $this->requestedLanguages($this->argument('language'));
            $ids = $this->option('all')
                ? array_keys($this->registry()->all())
                : $this->registry()->idsForLanguages($languages);

            foreach ($ids as $id) {
                $model = $this->verifier()->verifyModel($id);
                $this->printChecks($model['checks']);
                $result['ok'] = $result['ok'] && $model['ok'];
            }
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());
            $result['ok'] = false;
        }

        return $result['ok'] ? self::SUCCESS : self::FAILURE;
    }
}
