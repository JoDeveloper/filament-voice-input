<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Commands;

final class VerifyCommand extends VoiceInputCommand
{
    protected $signature = 'voice-input:verify {language? : Verify one model bundle only}';

    protected $description = 'Verify published engine assets and model checksums';

    public function handle(): int
    {
        $result = $this->verifier()->verifyPublished();
        $this->printChecks($result['checks']);

        $language = $this->argument('language');
        if (is_string($language) && $language !== '') {
            try {
                $id = $this->registry()->idForLanguage($language);
                $model = $this->verifier()->verifyModel($id);
                $this->printChecks($model['checks']);
                $result['ok'] = $result['ok'] && $model['ok'];
            } catch (\Throwable $exception) {
                $this->error($exception->getMessage());
                $result['ok'] = false;
            }
        } else {
            foreach (array_keys($this->registry()->all()) as $id) {
                $model = $this->verifier()->verifyModel($id);
                $this->printChecks($model['checks']);
                $result['ok'] = $result['ok'] && $model['ok'];
            }
        }

        return $result['ok'] ? self::SUCCESS : self::FAILURE;
    }
}
