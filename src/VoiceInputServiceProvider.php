<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput;

use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Illuminate\Support\ServiceProvider;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextInput;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputMacros;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputOptions;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;

final class VoiceInputServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/../config/filament-voice-input.php', 'filament-voice-input');
        $this->mergeConfigFrom(__DIR__.'/../config/voice-input-dictionary.php', 'voice-input-dictionary');
    }

    public function boot(): void
    {
        $root = dirname(__DIR__);
        $this->loadTranslationsFrom($root.'/resources/lang', 'filament-voice-input');
        $this->loadViewsFrom($root.'/resources/views', 'filament-voice-input');
        VoiceInputMacros::register();
        foreach ([TextInput::class, Textarea::class] as $class) {
            $class::configureUsing(static function (Field $field): void {
                if ($field instanceof VoiceTextInput || $field instanceof VoiceTextarea || VoiceInputStore::isPresentationRegistered($field)) {
                    return;
                }

                if (VoiceInputPlugin::current()?->automatic($field)) {
                    // Filament applies fluent setters later. An explicit voiceInput() can replace this condition.
                    VoiceInputStore::options($field)->enabled = VoiceInputOptions::allowsAutomaticInput(...);
                    VoiceInputStore::registerPresentation($field);
                }
            });
        }
        if ($this->app->runningInConsole()) {
            $this->publishes([
                $root.'/config/filament-voice-input.php' => config_path('filament-voice-input.php'),
                $root.'/config/voice-input-dictionary.php' => config_path('voice-input-dictionary.php'),
            ], 'voice-input-config');
            $this->publishes([$root.'/resources/lang' => lang_path('vendor/filament-voice-input')], 'voice-input-translations');
            $this->commands([
                Commands\InstallCommand::class, Commands\ModelsCommand::class, Commands\DownloadCommand::class,
                Commands\VerifyCommand::class, Commands\DoctorCommand::class, Commands\UpdateCommand::class,
                Commands\RemoveModelCommand::class,
            ]);
        }
    }
}
