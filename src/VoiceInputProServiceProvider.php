<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInputPro;

use Filament\Support\Assets\Css;
use Filament\Support\Assets\Js;
use Filament\Support\Facades\FilamentAsset;
use Illuminate\Support\ServiceProvider;

final class VoiceInputProServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        $root = dirname(__DIR__);
        $this->loadViewsFrom($root.'/resources/views', 'filament-voice-input-pro');
        $this->loadTranslationsFrom($root.'/resources/lang', 'filament-voice-input-pro');

        FilamentAsset::register([
            Js::make('voice-to-form', $root.'/dist/voice-to-form.js')->loadedOnRequest(),
            Css::make('live-transcription', $root.'/resources/css/preview.css')->loadedOnRequest(),
            Css::make('voice-to-form', $root.'/resources/css/voice-to-form.css')->loadedOnRequest(),
        ], package: 'jodeveloper/filament-voice-input-pro');
    }
}
