<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Forms\Components;

use Filament\Forms\Components\TextInput;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;

class VoiceTextInput extends TextInput
{
    public function language(string|\Closure $language): static
    {
        VoiceInputStore::options($this)->language = $language;

        return $this;
    }

    /** @param  array<int, string>  $languages */
    public function languages(array $languages): static
    {
        VoiceInputStore::options($this)->languages = array_values($languages);

        return $this;
    }

    public function offline(bool $enabled = true): static
    {
        VoiceInputStore::options($this)->offline = $enabled;

        return $this;
    }

    protected function setUp(): void
    {
        parent::setUp();
        VoiceInputStore::registerPresentation($this);
    }
}
