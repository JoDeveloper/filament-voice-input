<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInputPro;

use Filament\Contracts\Plugin;
use Filament\Panel;
use Filament\View\PanelsRenderHook;
use Illuminate\Contracts\View\View;
use Illuminate\Support\HtmlString;

final class VoiceInputProPlugin implements Plugin
{
    public static function make(): self
    {
        return new self;
    }

    public function getId(): string
    {
        return 'filament-voice-input-pro';
    }

    public function register(Panel $panel): void
    {
        // Body content follows the active panel even when the browser retains scripts during SPA navigation.
        $panel->renderHook(PanelsRenderHook::BODY_START, static fn (): HtmlString => new HtmlString('<template data-voice-input-pro></template>'));
        $panel->renderHook(PanelsRenderHook::HEAD_END, static fn (): View => view('filament-voice-input-pro::assets'));
    }

    public function boot(Panel $panel): void {}
}
