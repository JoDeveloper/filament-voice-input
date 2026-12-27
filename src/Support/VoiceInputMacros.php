<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use Closure;
use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;

final class VoiceInputMacros
{
    public static function register(): void
    {
        foreach ([TextInput::class, Textarea::class] as $class) {
            if ($class::hasMacro('voiceInput')) {
                continue;
            }
            self::registerVoiceInput($class);
            self::registerOptions($class);
        }
    }

    /**
     * @param  class-string<Field>  $class
     *
     * @param-closure-this Field $macro
     */
    private static function bind(string $class, string $name, Closure $macro): void
    {
        $class::macro($name, $macro);
    }

    private static function registerVoiceInput(string $class): void
    {
        self::bind($class, 'voiceInput', function (bool|Closure $condition = true): object {
            VoiceInputStore::options($this)->enabled = $condition;
            VoiceInputStore::registerPresentation($this);

            return $this;
        });
    }

    private static function registerOptions(string $class): void
    {
        self::bind($class, 'voiceSensitive', function (bool $sensitive = true): object {
            VoiceInputStore::options($this)->sensitive = $sensitive;

            return $this;
        });
        self::bind($class, 'voiceLanguage', function (string|Closure $language): object {
            VoiceInputStore::options($this)->language = $language;

            return $this;
        });
        self::bind($class, 'voiceLanguages', function (array $languages): object {
            VoiceInputStore::options($this)->languages = array_values($languages);

            return $this;
        });
        self::bind($class, 'voiceOffline', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->offline = $enabled;

            return $this;
        });
        self::bind($class, 'voiceAutoPunctuation', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->autoPunctuation = $enabled;

            return $this;
        });
        self::bind($class, 'voiceArabicNormalization', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->arabicNormalization = $enabled;

            return $this;
        });
        self::bind($class, 'voiceNormalizeNumbers', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->normalizeNumbers = $enabled;

            return $this;
        });
        self::bind($class, 'voiceInsertMode', function (string $mode): object {
            if (! in_array($mode, ['append', 'prepend', 'cursor', 'replace', 'replaceSelection', 'newLine'], true)) {
                throw new \InvalidArgumentException("Unsupported voice insertion mode [{$mode}].");
            }
            VoiceInputStore::options($this)->insertMode = $mode;

            return $this;
        });
        self::bind($class, 'voiceMaxDuration', function (int $seconds): object {
            VoiceInputStore::options($this)->maxDuration = max(1, $seconds);

            return $this;
        });
        self::bind($class, 'voiceAutoStopSilence', function (int $seconds): object {
            VoiceInputStore::options($this)->autoStopSilence = max(0, $seconds);

            return $this;
        });
        self::bind($class, 'voiceShowTimer', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->showTimer = $enabled;

            return $this;
        });
        self::bind($class, 'voiceShowWaveform', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->showWaveform = $enabled;

            return $this;
        });
        self::bind($class, 'voiceReviewBeforeInsert', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->reviewBeforeInsert = $enabled;

            return $this;
        });
        self::bind($class, 'voiceConfirmBeforeReplace', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->confirmBeforeReplace = $enabled;

            return $this;
        });
        self::bind($class, 'voiceIcon', function (string $icon): object {
            VoiceInputStore::options($this)->icon = $icon;

            return $this;
        });
        self::bind($class, 'voiceColor', function (string $color): object {
            VoiceInputStore::options($this)->color = $color;

            return $this;
        });
        self::bind($class, 'voiceTooltip', function (string $tooltip): object {
            VoiceInputStore::options($this)->tooltip = $tooltip;

            return $this;
        });
        self::bind($class, 'voiceDisabled', function (bool|Closure $condition = true): object {
            VoiceInputStore::options($this)->disabled = $condition;

            return $this;
        });
        self::bind($class, 'voiceDictionary', function (array $dictionary): object {
            $options = VoiceInputStore::options($this);
            $options->dictionary = array_replace($options->dictionary, $dictionary);

            return $this;
        });
        self::bind($class, 'voiceCommands', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->commands = $enabled;

            return $this;
        });
        self::bind($class, 'voiceShortcut', function (string $shortcut): object {
            VoiceInputStore::options($this)->shortcut = $shortcut;

            return $this;
        });
        self::bind($class, 'voiceDebug', function (bool $enabled = true): object {
            VoiceInputStore::options($this)->debug = $enabled;

            return $this;
        });
    }
}
