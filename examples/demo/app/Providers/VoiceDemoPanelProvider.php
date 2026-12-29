<?php

declare(strict_types=1);

namespace Demo\Providers;

use Demo\Filament\Pages\VoiceInputDemo;
use Demo\Filament\Pages\VoiceToFormDemo;
use Demo\Fixtures\VoiceFixtureDatabase;
use Demo\Fixtures\VoiceFixtureResource;
use Filament\FontProviders\LocalFontProvider;
use Filament\Http\Middleware\DispatchServingFilamentEvent;
use Filament\Panel;
use Filament\PanelProvider;
use Filament\Support\Colors\Color;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

final class VoiceDemoPanelProvider extends PanelProvider
{
    public function boot(): void
    {
        // The resource fixtures are intentionally request-local and never
        // create a database file. They exist only for browser integration
        // coverage of public Filament resource APIs.
        VoiceFixtureDatabase::prepare();
    }

    public function panel(Panel $panel): Panel
    {
        return $panel
            ->default()
            ->id('voice')
            ->path('')
            ->brandName('Filament Voice Input')
            ->font('IBM Plex Sans Arabic', url: '/arabic/face.css', provider: LocalFontProvider::class)
            ->colors(['primary' => Color::Emerald])
            ->navigation(false)
            ->topbar(true)
            ->pages([VoiceInputDemo::class, VoiceToFormDemo::class])
            ->resources([VoiceFixtureResource::class])
            ->middleware(['web', DispatchServingFilamentEvent::class])
            ->plugin(
                VoiceInputPlugin::make()
                    ->language('ar')
                    ->offline()
                    ->showWaveform()
                    ->showTimer()
                    ->reviewBeforeInsert()
                    ->maxDuration(180),
            );
    }
}
