<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput;

use Filament\Forms\Components\Field;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Component;
use InvalidArgumentException;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputStore;
use Throwable;

/**
 * A schema component that exposes explicitly declared text fields to the
 * browser voice-to-form controller.
 *
 * This component only serializes server-declared metadata. It never reads or
 * serializes field state and it never accepts a client-provided state path.
 */
final class VoiceToForm extends Component
{
    protected string $view = 'filament-voice-input::voice-to-form';

    /** @var array<int, VoiceField> */
    private array $voiceFieldDefinitions = [];

    public static function make(): static
    {
        $static = app(self::class);
        $static->configure();

        return $static;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->columnSpanFull();
    }

    /**
     * @param  array<int, VoiceField>  $fields
     */
    public function fields(array $fields): static
    {
        $this->voiceFieldDefinitions = self::validateDefinitions($fields);

        return $this;
    }

    /**
     * @param  array<int, mixed>  $fields
     * @return list<VoiceField>
     */
    private static function validateDefinitions(array $fields): array
    {
        $definitions = [];
        $keys = [];

        foreach ($fields as $field) {
            if (! $field instanceof VoiceField) {
                throw new InvalidArgumentException('VoiceToForm fields must contain only VoiceField declarations.');
            }

            if (isset($keys[$field->getKey()])) {
                throw new InvalidArgumentException("VoiceToForm field [{$field->getKey()}] is declared more than once.");
            }

            $keys[$field->getKey()] = true;
            $definitions[] = $field;
        }

        return $definitions;
    }

    /** @return array<int, VoiceField> */
    public function getFieldDefinitions(): array
    {
        return $this->voiceFieldDefinitions;
    }

    /**
     * Resolve declarations to visible, editable fields in the containing
     * Filament schema. The return value is deliberately made only of plain
     * scalar metadata for the Blade view and browser bundle.
     *
     * @return array<int, array{key: string, label: string, type: 'text'|'decimal'|'integer', aliases: array{en: array<int, string>, ar: array<int, string>}, units: array<int, string>, id: string, path: string}>
     */
    public function getVoiceFields(): array
    {
        if (! $this->hasContainer()) {
            return [];
        }

        try {
            // Keep resolution inside the schema that owns this component. A
            // form may contain several independent schemas on one Livewire
            // page, and a declaration must never bind to a field in another
            // schema.
            $fields = $this->getContainer()->getFlatFields(withHidden: true, withAbsoluteKeys: true);
        } catch (Throwable) {
            // A component can be inspected before Filament attaches it to a
            // schema. Fail closed instead of exposing guessed bindings.
            return [];
        }

        $targets = [];
        $targetCounts = [];

        foreach ($this->voiceFieldDefinitions as $definition) {
            $target = $this->resolveTarget($definition, $fields);

            $targets[] = [$definition, $target];
            if ($target instanceof Field) {
                $targetCounts[spl_object_id($target)] = ($targetCounts[spl_object_id($target)] ?? 0) + 1;
            }
        }

        $resolved = [];

        foreach ($targets as [$definition, $target]) {
            if (! $target instanceof Field || ($targetCounts[spl_object_id($target)] ?? 0) !== 1) {
                // A declaration that resolves to more than one target is
                // ambiguous. Fail closed instead of picking a nested field by
                // array order.
                continue;
            }

            try {
                $id = $target->getId();
                $path = $target->getStatePath();

                // Filament sanitizes these values, but keep the browser boundary
                // explicit when a custom component supplies an unusual identifier.
                if (! is_string($id) || ! self::isSafePath($id) || ! is_string($path) || ! self::isSafePath($path)) {
                    continue;
                }

                $label = $target->getLabel();
                if ($label instanceof \Stringable) {
                    $label = (string) $label;
                }
                $label = is_string($label) ? trim(strip_tags($label)) : '';

                $resolved[] = [
                    'key' => $definition->getKey(),
                    'label' => $definition->getLabel($label),
                    'type' => $definition->getType(),
                    'aliases' => $definition->getAliases(),
                    'units' => $definition->getUnits(),
                    'id' => $id,
                    'path' => $path,
                ];
            } catch (Throwable) {
                continue;
            }
        }

        return $resolved;
    }

    /**
     * @param  array<int, Field>  $fields
     */
    private function resolveTarget(VoiceField $definition, array $fields): ?Field
    {
        $candidates = [];

        foreach ($fields as $field) {
            if (! ($field instanceof TextInput || $field instanceof Textarea)) {
                continue;
            }

            if (! $this->matchesDeclaration($definition, $field)
                || ! $this->isEligible($definition, $field)) {
                continue;
            }

            $candidates[] = $field;
        }

        return count($candidates) === 1 ? $candidates[0] : null;
    }

    private function matchesDeclaration(VoiceField $definition, Field $field): bool
    {
        $key = $definition->getKey();

        return $key === $field->getName()
            || $key === $field->getStatePath()
            || $key === $field->getStatePath(isAbsolute: false);
    }

    private function isEligible(VoiceField $definition, Field $field): bool
    {
        try {
            if (config('filament-voice-input.enabled', true) === false) {
                return false;
            }

            if ($field->isHidden() || $this->hasHiddenAncestor($field) || $field->isDisabled()) {
                return false;
            }

            if (method_exists($field, 'isReadOnly') && $field->isReadOnly()) {
                return false;
            }

            // The panel plugin can apply exclusions and a
            // permission closure. A missing current panel is allowed so this
            // component remains inspectable in schema/unit tests.
            if (VoiceInputPlugin::current()?->allows($field) === false) {
                return false;
            }

            // `voiceSensitive()` is stored in the same WeakMap as the field macros.
            // Reading it here avoids duplicating the macro implementation.
            $options = VoiceInputStore::options($field);
            if ($options->sensitive || ! $field->evaluate($options->enabled) || $field->evaluate($options->disabled)) {
                return false;
            }

            if ($field instanceof TextInput) {
                if ($field->isPassword()) {
                    return false;
                }

                $type = strtolower((string) $field->getType());
                // Numeric inputs are accepted for
                // decimal/integer declarations. Other specialized controls
                // such as date, file and color are outside this component.
                if ($definition->getType() === 'text' && $type !== 'text') {
                    return false;
                }
                if ($definition->getType() !== 'text' && $type !== 'number') {
                    return false;
                }
            } elseif ($definition->getType() !== 'text') {
                return false;
            }

            $autocomplete = method_exists($field, 'getAutocomplete')
                ? (string) $field->getAutocomplete()
                : '';
            if (preg_match('/(?:cc-|password|one-time-code|otp|token|secret|api[_-]?key)/i', $autocomplete)) {
                return false;
            }

            $name = $field->getName().'.'.($field->getStatePath() ?? '');

            return ! preg_match(
                '/(?:pass(?:word|code|wd)|secret|token|(?:api|private|access)[_-]?key|otp|one[_-]?time|verification[_-]?code|cvv|cvc|card[_-]?(?:number|expiry|holder)|(?:^|[._-])pin(?:$|[._-]))/i',
                $name,
            );
        } catch (Throwable) {
            return false;
        }
    }

    private static function isSafePath(string $path): bool
    {
        return $path !== '' && preg_match('/^[A-Za-z0-9_.-]+$/', $path) === 1;
    }

    private function hasHiddenAncestor(Field $field): bool
    {
        $schema = $field->getContainer();

        if ($schema->isHidden()) {
            return true;
        }

        for ($parent = $schema->getParentComponent(); $parent !== null; $parent = $parent->getContainer()->getParentComponent()) {
            if ($parent->isHidden()) {
                return true;
            }

            if ($parent->getContainer()->isHidden()) {
                return true;
            }
        }

        return false;
    }
}
