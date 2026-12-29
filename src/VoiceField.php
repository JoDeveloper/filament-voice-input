<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput;

use InvalidArgumentException;

/**
 * A declaration describing one safe target for voice-to-form extraction.
 *
 * The key is only used to match a declaration to an existing Filament field.
 * It is never used as a client-controlled wire binding or state path.
 */
final class VoiceField
{
    /** @var array{en: array<int, string>, ar: array<int, string>} */
    private array $aliases = ['en' => [], 'ar' => []];

    /** @var array<int, string> */
    private array $units = [];

    private ?string $label = null;

    private function __construct(
        private readonly string $key,
        private readonly string $type,
    ) {}

    public static function text(string $key): static
    {
        return new self(self::validateKey($key), 'text');
    }

    public static function decimal(string $key): static
    {
        return new self(self::validateKey($key), 'decimal');
    }

    public static function integer(string $key): static
    {
        return new self(self::validateKey($key), 'integer');
    }

    /**
     * Add exact phrases used to identify the field in English and Arabic.
     *
     * @param  array<int, string>  $en
     * @param  array<int, string>  $ar
     */
    public function aliases(array $en = [], array $ar = []): static
    {
        $this->aliases = [
            'en' => self::normalizePhrases($en, 'English aliases'),
            'ar' => self::normalizePhrases($ar, 'Arabic aliases'),
        ];

        return $this;
    }

    /**
     * Add optional units accepted after numeric values.
     *
     * @param  array<int, string>  $units
     */
    public function units(array $units): static
    {
        $this->units = self::normalizePhrases($units, 'Units');

        return $this;
    }

    public function label(string $label): static
    {
        $label = trim($label);

        if ($label === '') {
            throw new InvalidArgumentException('Voice field labels must not be empty.');
        }

        $this->label = $label;

        return $this;
    }

    public function getKey(): string
    {
        return $this->key;
    }

    /** @return 'text'|'decimal'|'integer' */
    public function getType(): string
    {
        return $this->type;
    }

    public function getLabel(string $fallback = ''): string
    {
        if ($this->label !== null) {
            return $this->label;
        }

        if ($fallback !== '') {
            return $fallback;
        }

        $label = str_replace(['_', '-'], ' ', $this->key);
        $label = preg_replace('/\s+/u', ' ', $label) ?? $label;

        return ucfirst($label);
    }

    /** @return array{en: array<int, string>, ar: array<int, string>} */
    public function getAliases(): array
    {
        return $this->aliases;
    }

    /** @return array<int, string> */
    public function getUnits(): array
    {
        return $this->units;
    }

    /**
     * @param  array<int, mixed>  $phrases
     * @return list<string>
     */
    private static function normalizePhrases(array $phrases, string $description): array
    {
        $normalized = [];

        foreach ($phrases as $phrase) {
            if (! is_string($phrase)) {
                throw new InvalidArgumentException("{$description} must contain strings.");
            }

            $phrase = trim((string) preg_replace('/\s+/u', ' ', $phrase));

            if ($phrase === '') {
                throw new InvalidArgumentException("{$description} must not contain empty phrases.");
            }

            if (mb_strlen($phrase) > 120) {
                throw new InvalidArgumentException("{$description} must be at most 120 characters per phrase.");
            }

            if (! in_array($phrase, $normalized, true)) {
                $normalized[] = $phrase;
            }
        }

        return $normalized;
    }

    private static function validateKey(string $key): string
    {
        $key = trim($key);

        // State paths may be nested, but must remain plain server-declared
        // identifiers. In particular, no brackets, wildcards or HTML/JS
        // delimiters are accepted here.
        if ($key === '' || ! preg_match('/^[A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*)*$/', $key)) {
            throw new InvalidArgumentException("Invalid voice field key [{$key}].");
        }

        return $key;
    }
}
