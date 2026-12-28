<?php

declare(strict_types=1);

namespace Demo\Tests\Feature;

use Demo\Filament\Pages\VoiceToFormDemo;
use Demo\Tests\TestCase;
use Livewire\Livewire;

final class VoiceToFormDemoTest extends TestCase
{
    public function test_the_english_voice_to_form_demo_is_served(): void
    {
        $response = $this->get('/voice-to-form');

        $response->assertSuccessful();
        $response->assertSee('data-voice-to-form-example', false);
        $response->assertSee('Add a product named iPhone 15', false);
    }

    public function test_the_arabic_voice_to_form_demo_is_rtl(): void
    {
        $response = $this->get('/voice-to-form?lang=ar');

        $response->assertSuccessful();
        $response->assertSee('تعبئة النموذج بالصوت', false);
        $response->assertSee('dir="rtl"', false);
        $response->assertSee('أضف منتج اسمه آيفون 15', false);
    }

    public function test_saved_values_are_only_exposed_in_the_demo_session(): void
    {
        Livewire::test(VoiceToFormDemo::class)
            ->set('data.name', 'iPhone 15')
            ->set('data.price', '3500')
            ->set('data.quantity', '20')
            ->set('data.notes', 'New phone')
            ->call('save')
            ->assertSet('saved.name', 'iPhone 15')
            ->assertSet('saved.price', '3500')
            ->assertSet('saved.quantity', '20')
            ->assertSet('saved.notes', 'New phone')
            ->assertSee('Values saved in this session');
    }
}
