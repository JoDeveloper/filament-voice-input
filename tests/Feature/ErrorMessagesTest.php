<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Lang;

it('provides actionable model and browser errors in Arabic and English', function (): void {
    foreach (['missingAsset', 'offline', 'download', 'corrupted', 'unsupported', 'languageUnsupported'] as $key) {
        $message = "filament-voice-input::messages.{$key}";
        expect(Lang::hasForLocale($message, 'en'))->toBeTrue()
            ->and(Lang::hasForLocale($message, 'ar'))->toBeTrue()
            ->and(trans($message, [], 'en'))->toMatch('/[a-z]/i')
            ->and(trans($message, [], 'ar'))->toMatch('/\p{Arabic}/u');
    }
});
