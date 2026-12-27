<x-filament-panels::page>
    <form wire:submit="save" class="mt-6">
        {{ $this->form }}
    </form>

    <x-filament-voice-input::diagnostics />
</x-filament-panels::page>
