<?php

declare(strict_types=1);

namespace Demo\Providers;

use Demo\Filament\Pages\VoiceToFormDemo;
use Filament\FontProviders\LocalFontProvider;
use Filament\Http\Middleware\DispatchServingFilamentEvent;
use Filament\Panel;
use Filament\PanelProvider;
use Filament\Support\Colors\Color;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;
use JoDeveloper\FilamentVoiceInputPro\VoiceInputProPlugin;

final class VoiceToFormPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->default()
            ->id('voice-to-form')
            ->path('')
            ->brandName('Voice Input Pro')
            ->font('IBM Plex Sans Arabic', url: '/arabic/face.css', provider: LocalFontProvider::class)
            ->colors(['primary' => Color::Emerald])
            ->navigation(false)
            ->topbar(false)
            ->pages([VoiceToFormDemo::class])
            ->middleware(['web', DispatchServingFilamentEvent::class])
            ->plugin(
                VoiceInputPlugin::make()
                    ->language('en')
                    ->languages(['en', 'ar'])
                    ->offline()
                    ->showWaveform()
                    ->showTimer()
                    ->reviewBeforeInsert()
                    ->maxDuration(180),
            )
            ->plugin(VoiceInputProPlugin::make());
    }
}
