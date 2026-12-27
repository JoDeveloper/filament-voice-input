<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Support;

use Filament\Forms\Components\Field;
use WeakMap;

/** @internal */
final class VoiceInputStore
{
    /** @var WeakMap<object, VoiceInputOptions> */
    private static ?WeakMap $options = null;

    /** @var WeakMap<object, bool> */
    private static ?WeakMap $presentations = null;

    public static function options(Field $field): VoiceInputOptions
    {
        self::$options ??= new WeakMap;

        return self::$options[$field] ??= new VoiceInputOptions;
    }

    public static function isPresentationRegistered(Field $field): bool
    {
        self::$presentations ??= new WeakMap;

        return self::$presentations[$field] ?? false;
    }

    public static function registerPresentation(Field $field): void
    {
        self::$presentations ??= new WeakMap;
        if (self::$presentations[$field] ?? false) {
            return;
        }
        self::$presentations[$field] = true;

        // `extraAttributes()` is rendered by Filament on the input wrapper for
        // both TextInput and Textarea. Capturing this options object keeps the
        // configuration attached when Filament clones a field in a repeater.
        $options = self::options($field);
        $field->extraAttributes(static function (Field $component) use ($options): array {
            return self::wrapperAttributes($component, $options);
        }, merge: true);
    }

    /** @return array<string, string> */
    public static function wrapperAttributes(Field $field, ?VoiceInputOptions $options = null): array
    {
        $config = ($options ?? self::options($field))->toArray($field);
        if (! $config['enabled']) {
            return [];
        }

        return [
            'data-voice-input' => self::escapeAttribute(json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT)),
        ];
    }

    private static function escapeAttribute(?string $value): string
    {
        return htmlspecialchars($value ?? '{}', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}
