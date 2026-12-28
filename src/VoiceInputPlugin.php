<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput;

use Closure;
use Filament\Contracts\Plugin;
use Filament\Facades\Filament;
use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Panel;
use Filament\View\PanelsRenderHook;
use Illuminate\Contracts\View\View;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;

final class VoiceInputPlugin implements Plugin
{
    private array $defaults = [];

    private array $excluded = [];

    private bool $textareas = false;

    private bool $inputs = false;

    private bool|Closure $permission = true;

    public static function make(): self
    {
        return new self;
    }

    public function getId(): string
    {
        return 'filament-voice-input';
    }

    public function register(Panel $panel): void
    {
        $panel->renderHook(PanelsRenderHook::HEAD_END, static fn (): View => view('filament-voice-input::assets'));
    }

    public function boot(Panel $panel): void {}

    public static function current(): ?self
    {
        $plugin = Filament::getCurrentPanel()?->getPlugins()['filament-voice-input'] ?? null;

        return $plugin instanceof self ? $plugin : null;
    }

    public function language(string $language): self
    {
        $this->defaults['language'] = $language;

        return $this;
    }

    /**
     * Advertise the language choices shown by the browser dialog.
     *
     * `language()` remains the single-language default. Calling this method
     * only adds the available choices and does not silently change that
     * default.
     *
     * @param  array<int, string>  $languages
     */
    public function languages(array $languages): self
    {
        $this->defaults['languages'] = array_values($languages);

        return $this;
    }

    public function offline(bool $enabled = true): self
    {
        $this->defaults['offline'] = $enabled;

        return $this;
    }

    public function enableForAllTextareas(bool $enabled = true): self
    {
        $this->textareas = $enabled;

        return $this;
    }

    public function enableForAllTextInputs(bool $enabled = true): self
    {
        $this->inputs = $enabled;

        return $this;
    }

    public function showWaveform(bool $enabled = true): self
    {
        $this->defaults['showWaveform'] = $enabled;

        return $this;
    }

    public function showTimer(bool $enabled = true): self
    {
        $this->defaults['showTimer'] = $enabled;

        return $this;
    }

    public function reviewBeforeInsert(bool $enabled = true): self
    {
        $this->defaults['reviewBeforeInsert'] = $enabled;

        return $this;
    }

    public function maxDuration(int $seconds): self
    {
        $this->defaults['maxDuration'] = max(1, $seconds);

        return $this;
    }

    public function excludeFields(array $names): self
    {
        $this->excluded = $names;

        return $this;
    }

    public function visible(bool|Closure $condition): self
    {
        $this->permission = $condition;

        return $this;
    }

    public function defaults(): array
    {
        return $this->defaults;
    }

    /** Scope defaults to the fields constructed by one resource schema. */
    public static function forResource(array $defaults, Closure $build): mixed
    {
        $apply = static function (Field $field) use ($defaults): void {
            VoiceInputStore::options($field)->apply($defaults);
        };

        return Textarea::configureUsing($apply, static fn () => TextInput::configureUsing($apply, $build));
    }

    public function automatic(Field $field): bool
    {
        return $field instanceof Textarea ? $this->textareas : $this->inputs;
    }

    public function allows(Field $field): bool
    {
        return ! in_array($field->getName(), $this->excluded, true)
            && ! in_array($field->getStatePath(), $this->excluded, true)
            && (bool) $field->evaluate($this->permission);
    }
}
