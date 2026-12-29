<?php

declare(strict_types=1);

namespace JoDeveloper\FilamentVoiceInput\Tests\Feature;

use Filament\Actions\Action;
use Filament\Actions\ActionGroup;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Component;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Contracts\HasSchemas;
use Filament\Schemas\Schema;
use Filament\Support\Contracts\TranslatableContentDriver;
use JoDeveloper\FilamentVoiceInput\Tests\TestCase;
use JoDeveloper\FilamentVoiceInput\VoiceField;
use JoDeveloper\FilamentVoiceInput\VoiceToForm;
use Livewire\Component as LivewireComponent;
use PHPUnit\Framework\Attributes\Test;

final class VoiceToFormTest extends TestCase
{
    #[Test]
    public function it_validates_and_serializes_voice_field_declarations(): void
    {
        $component = VoiceToForm::make()->fields([
            VoiceField::text('name')
                ->label('Product name')
                ->aliases(en: ['name', 'product name'], ar: ['الاسم']),
            VoiceField::decimal('price')
                ->aliases(en: ['price'], ar: ['السعر'])
                ->units(['riyals', 'ريال']),
        ]);

        self::assertSame('name', $component->getFieldDefinitions()[0]->getKey());
        self::assertSame('text', $component->getFieldDefinitions()[0]->getType());
        self::assertSame('Product name', $component->getFieldDefinitions()[0]->getLabel());
        self::assertSame(['en' => ['price'], 'ar' => ['السعر']], $component->getFieldDefinitions()[1]->getAliases());
        self::assertSame(['riyals', 'ريال'], $component->getFieldDefinitions()[1]->getUnits());
        self::assertSame([], $component->getVoiceFields());
    }

    #[Test]
    public function it_rejects_invalid_and_duplicate_declarations(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        VoiceField::text('data..name');
    }

    #[Test]
    public function it_rejects_non_string_phrases(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        VoiceField::text('name')->aliases(en: ['name', 1]);
    }

    #[Test]
    public function it_rejects_non_field_declarations(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        VoiceToForm::make()->fields([VoiceField::text('name'), 'price']);
    }

    #[Test]
    public function it_rejects_duplicate_keys(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        VoiceToForm::make()->fields([
            VoiceField::text('name'),
            VoiceField::text('name'),
        ]);
    }

    #[Test]
    public function it_resolves_visible_editable_text_and_numeric_fields_without_exposing_state(): void
    {
        config(['filament-voice-input.enabled' => true]);

        $name = TextInput::make('name')->label('Product name');
        $price = TextInput::make('price')->numeric()->label('Price');
        $voice = VoiceToForm::make()->fields([
            VoiceField::text('name')->aliases(en: ['name'], ar: ['الاسم']),
            VoiceField::decimal('price')->aliases(en: ['price'], ar: ['السعر'])->units(['riyals']),
        ]);

        $this->schema([$name, $price, $voice]);
        $fields = $voice->getVoiceFields();

        self::assertCount(2, $fields);
        self::assertSame(['name', 'Product name', 'text', 'name'], [
            $fields[0]['key'],
            $fields[0]['label'],
            $fields[0]['type'],
            $fields[0]['path'],
        ]);
        self::assertSame('number', $price->getType());
        self::assertSame('price', $fields[1]['key']);
        self::assertSame('decimal', $fields[1]['type']);
        self::assertSame(['riyals'], $fields[1]['units']);
        self::assertArrayNotHasKey('state', $fields[0]);
        self::assertArrayNotHasKey('value', $fields[0]);
    }

    #[Test]
    public function it_rejects_wrong_types_hidden_parents_opted_out_and_ambiguous_targets(): void
    {
        config(['filament-voice-input.enabled' => true]);

        $normal = TextInput::make('normal');
        $email = TextInput::make('email')->email();
        $disabled = TextInput::make('disabled')->voiceDisabled();
        $hiddenParent = Section::make([
            TextInput::make('hidden_child'),
        ])->hidden();
        $firstName = TextInput::make('duplicate')->statePath('first.duplicate');
        $secondName = TextInput::make('duplicate')->statePath('second.duplicate');
        $voice = VoiceToForm::make()->fields([
            VoiceField::text('normal'),
            VoiceField::text('email'),
            VoiceField::text('disabled'),
            VoiceField::text('hidden_child'),
            VoiceField::text('duplicate'),
        ]);

        $this->schema([$normal, $email, $disabled, $hiddenParent, $firstName, $secondName, $voice]);
        $fields = $voice->getVoiceFields();

        self::assertSame(['normal'], array_column($fields, 'key'));
    }

    #[Test]
    public function it_respects_sensitive_and_disabled_fields_and_does_not_render_unbound_controls(): void
    {
        $voice = VoiceToForm::make()->fields(array_map(VoiceField::text(...), [
            'title', 'secret', 'custom', 'readonly', 'opted_out', 'auth', 'code', 'token', 'password',
        ]));
        $this->schema([
            $voice,
            TextInput::make('title'),
            TextInput::make('secret'),
            TextInput::make('custom')->voiceSensitive(),
            TextInput::make('readonly')->readOnly(),
            TextInput::make('opted_out')->voiceInput(false),
            TextInput::make('auth')->voiceInput(fn () => throw new \RuntimeException('denied')),
            TextInput::make('code')->autocomplete('one-time-code'),
            TextInput::make('token'),
            TextInput::make('password')->password(),
        ]);

        self::assertSame(['title'], array_column($voice->getVoiceFields(), 'key'));
        config(['filament-voice-input.enabled' => false]);
        self::assertSame([], $voice->getVoiceFields());
        self::assertStringNotContainsString('data-vtf-draft', $voice->toHtml());
    }

    #[Test]
    public function it_renders_localized_labels_with_escaped_aliases_and_no_wire_binding_on_the_draft(): void
    {
        app()->setLocale('ar');
        $voice = VoiceToForm::make()->fields([
            VoiceField::text('title')->label('اسم المنتج')->aliases(en: ['<script>bad()</script>'], ar: ['الاسم']),
        ]);
        $this->schema([$voice, TextInput::make('title')]);
        self::assertSame('اسم المنتج', $voice->getVoiceFields()[0]['label']);
        $html = $voice->toHtml();
        self::assertStringContainsString('dir="rtl"', $html);
        self::assertStringContainsString('data-vtf-draft', $html);
        self::assertStringNotContainsString('<script>bad()', $html);
        self::assertStringNotContainsString('wire:model', $html);
    }

    /**
     * Attach components to a real Filament schema so target resolution uses
     * the same container and state-path APIs as the rendered form.
     *
     * @param  array<int, Component>  $components
     */
    private function schema(array $components): Schema
    {
        $livewire = new class extends LivewireComponent implements HasSchemas
        {
            public function makeFilamentTranslatableContentDriver(): ?TranslatableContentDriver
            {
                return null;
            }

            public function getOldSchemaState(string $statePath): mixed
            {
                return null;
            }

            public function getSchemaComponent(string $key, bool $withHidden = false, array $skipComponentsChildContainersWhileSearching = []): Component|Action|ActionGroup|null
            {
                return null;
            }

            public function getSchema(string $name): ?Schema
            {
                return null;
            }

            public function currentlyValidatingSchema(?Schema $schema): void {}

            public function getDefaultTestingSchemaName(): ?string
            {
                return null;
            }
        };

        $schema = Schema::make($livewire)->components($components);
        $schema->getComponents(withHidden: true);

        return $schema;
    }
}
