<?php

declare(strict_types=1);

namespace Demo\Tests\Feature;

use Demo\Filament\Pages\VoiceInputDemo;
use Demo\Tests\TestCase;
use Livewire\Livewire;

final class VoiceInputDemoTest extends TestCase
{
    public function test_the_arabic_demo_page_is_served_by_filament(): void
    {
        $response = $this->get('/voice-input');

        $response->assertSuccessful();
        $response->assertSee('تجربة الإدخال الصوتي');
        $response->assertSee('data-voice-diagnostics', false);
    }

    public function test_the_demo_keeps_sensitive_and_read_only_fields_out_of_voice_input(): void
    {
        $response = $this->get('/voice-input');

        $response->assertSuccessful();
        $response->assertSee('data-voice-input', false);
        $response->assertSee('data-voice-sensitive="true"', false);
        $response->assertSee('حقل حساس مستبعد');
        $response->assertSee('حقل غير قابل للتعديل');
    }

    public function test_livewire_validation_is_exercised_without_persistence(): void
    {
        Livewire::test(VoiceInputDemo::class)
            ->set('data.title', '')
            ->set('data.description', '')
            ->call('save')
            ->assertHasErrors(['data.title', 'data.description']);
    }
}
