<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use Closure;
use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Illuminate\Support\Str;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;
use Throwable;

/** Runtime options for one voice-enabled form field. */
final class VoiceInputOptions
{
    public bool|Closure $enabled = true;

    public bool $sensitive = false;

    public function __construct()
    {
        $config = config('filament-voice-input', []);
        foreach (['models', 'recording', 'transcription', 'ui'] as $group) {
            $this->apply($config[$group] ?? []);
        }
        $this->apply(array_intersect_key($config, array_flip(['language', 'languages', 'offline', 'engine', 'privacy_mode', 'idle_timeout', 'debug'])));
        $this->dictionary = array_replace(config('voice-input-dictionary', []), $this->dictionary);
        $this->apply(VoiceInputPlugin::current()?->defaults() ?? []);
    }

    public function apply(array $overrides): void
    {
        foreach ($overrides as $key => $value) {
            $name = Str::camel($key);
            if (! property_exists($this, $name)) {
                throw new \InvalidArgumentException("Unknown voice option [$key].");
            }

            if ($name === 'languages') {
                if (! is_array($value)) {
                    throw new \InvalidArgumentException('Voice option [languages] must be an array.');
                }

                $this->languages = $this->normalizeLanguages($value);

                continue;
            }
            $this->{$name} = $value;
        }
    }

    public string|Closure $language = 'ar';

    /** @var array<string> */
    public array $languages = ['ar'];

    public bool $offline = true;

    public string $engine = 'tinyasr';

    public bool $autoPunctuation = false;

    public bool $arabicNormalization = true;

    public bool $normalizeNumbers = false;

    public string $insertMode = 'cursor';

    public int $maxDuration = 180;

    public int $autoStopSilence = 0;

    public bool $showTimer = true;

    public bool $showWaveform = true;

    /**
     * Keep ordinary dictation inline. Fields that need a deliberate review
     * can opt in with `voiceReviewBeforeInsert()`.
     */
    public bool $reviewBeforeInsert = false;

    public bool $confirmBeforeReplace = true;

    public string|Closure $icon = 'heroicon-o-microphone';

    public string|Closure $color = 'primary';

    public string|Closure $tooltip = '';

    public bool|Closure $disabled = false;

    /** @var array<string, string> */
    public array $dictionary = [];

    public bool $commands = false;

    public string $commandPrefix = '';

    public string $numberStyle = 'western';

    public ?string $shortcut = null;

    public bool $debug = false;

    public bool $noiseSuppression = true;

    public bool $echoCancellation = true;

    public bool $autoGainControl = true;

    public int $idleTimeout = 300;

    public bool $privacyMode = false;

    public bool $preload = false;

    /** @return array<string, mixed> */
    public function toArray(Field $field): array
    {
        $language = $this->evaluate($field, $this->language, 'ar');
        if (! is_string($language) || trim($language) === '') {
            $language = $this->languages[0] ?? 'ar';
        }
        $icon = $this->evaluate($field, $this->icon, 'heroicon-o-microphone');
        $color = $this->evaluate($field, $this->color, 'primary');
        $tooltip = $this->evaluate($field, $this->tooltip, '');
        $hardExcluded = $this->isHardExcluded($field);
        // A failed authorization/condition closure must leave the microphone
        // unavailable. This is a safety boundary, so it fails closed.
        $active = (bool) $this->evaluate($field, $this->enabled, false)
            && (! (bool) $this->evaluate($field, $this->disabled, true))
            && (! $hardExcluded);

        return [
            'enabled' => $active,
            'language' => $this->recordingLanguage($language),
            'languages' => $this->normalizeLanguages($this->languages),
            'offline' => $this->offline,
            'engine' => $this->engine,
            'autoPunctuation' => $this->autoPunctuation,
            'arabicNormalization' => $this->arabicNormalization,
            'normalizeNumbers' => $this->normalizeNumbers,
            'insertMode' => $this->insertMode,
            'maxDuration' => $this->maxDuration,
            'autoStopSilence' => $this->autoStopSilence,
            'showTimer' => $this->showTimer,
            'showWaveform' => $this->showWaveform,
            'reviewBeforeInsert' => $this->reviewBeforeInsert,
            'confirmBeforeReplace' => $this->confirmBeforeReplace,
            'icon' => $icon,
            'iconSvg' => $this->iconSvg($icon),
            'color' => $color,
            'tooltip' => $tooltip,
            'dictionary' => $this->dictionary,
            'commands' => $this->commands,
            'commandPrefix' => $this->commandPrefix,
            'numberStyle' => $this->numberStyle,
            'shortcut' => $this->shortcut,
            'debug' => $this->debug,
            'noiseSuppression' => $this->noiseSuppression,
            'echoCancellation' => $this->echoCancellation,
            'autoGainControl' => $this->autoGainControl,
            'idleTimeout' => $this->idleTimeout,
            'privacyMode' => $this->privacyMode,
            'preload' => $this->preload,
            'fieldId' => $field->getId(),
            'statePath' => $field->getStatePath(),
            'name' => $field->getName(),
            'hardExcluded' => $hardExcluded,
        ];
    }

    public function isEnabled(Field $field): bool
    {
        return (bool) ($this->toArray($field)['enabled'] ?? false);
    }

    private function evaluate(Field $field, mixed $value, mixed $default): mixed
    {
        try {
            $value = $field->evaluate($value);
        } catch (Throwable) {
            return $default;
        }

        return $value ?? $default;
    }

    /** @internal Evaluated against the final component, including repeater clones. */
    public static function allowsAutomaticInput(TextInput|Textarea $component): bool
    {
        if ($component instanceof TextInput && ($component->isEmail() || $component->getType() === 'email')) {
            return false;
        }
        if (preg_match('/(?:^|\s)email$/i', trim((string) $component->getAutocomplete()))) {
            return false;
        }
        foreach ([$component->getName(), $component->getStatePath()] as $name) {
            if (preg_match('/(?:^|[._-])e[_-]?mail(?:[_-]?address)?$/i', Str::snake($name))) {
                return false;
            }
        }

        return true;
    }

    private function isHardExcluded(Field $field): bool
    {
        try {
            if ($this->sensitive || ! config('filament-voice-input.enabled') || VoiceInputPlugin::current()?->allows($field) === false) {
                return true;
            }
            if ($field->isHidden() || $field->isDisabled()) {
                return true;
            }
            if (method_exists($field, 'isReadOnly') && $field->isReadOnly()) {
                return true;
            }
            if ($field instanceof TextInput && ($field->isPassword() || ! in_array($field->getType(), ['text', 'email', 'tel', 'search', 'url'], true))) {
                return true;
            }
            if (method_exists($field, 'getAutocomplete') && preg_match('/(?:cc-|password|one-time-code|otp|token|secret|api[_-]?key)/i', (string) $field->getAutocomplete())) {
                return true;
            }
            $name = $field->getName().'.'.$field->getStatePath();

            return (bool) preg_match('/(?:pass(?:word|code|wd)|secret|token|(?:api|private|access)[_-]?key|otp|one[_-]?time|verification[_-]?code|cvv|cvc|card[_-]?(?:number|expiry|holder)|(?:^|[._-])pin(?:$|[._-]))/i', $name);
        } catch (Throwable) {
            return true;
        }
    }

    private function iconSvg(mixed $icon): ?string
    {
        if (! is_string($icon) || $icon === '') {
            return null;
        }
        try {
            return \Filament\Support\generate_icon_html($icon)?->toHtml();
        } catch (Throwable) {
            return null;
        }
    }

    private function recordingLanguage(string $language): string
    {
        $language = trim($language);
        $base = Str::before(strtolower(str_replace('_', '-', $language)), '-');

        return in_array($base, ['ar', 'en'], true) ? $base : $language;
    }

    /** @param  array<int, mixed>  $languages
     * @return array<int, string>
     */
    private function normalizeLanguages(array $languages): array
    {
        $normalized = [];

        foreach ($languages as $language) {
            if (! is_string($language) || trim($language) === '') {
                throw new \InvalidArgumentException('Voice option [languages] must contain non-empty strings.');
            }

            $language = $this->recordingLanguage($language);
            if (! in_array($language, $normalized, true)) {
                $normalized[] = $language;
            }
        }

        return $normalized;
    }
}
