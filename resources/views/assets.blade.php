@if (config('filament-voice-input.enabled'))
    @php($package = 'jodeveloper/filament-voice-input-pro')
    <link rel="stylesheet" href="{{ \Filament\Support\Facades\FilamentAsset::getStyleHref('live-transcription', $package) }}">
    <link rel="stylesheet" href="{{ \Filament\Support\Facades\FilamentAsset::getStyleHref('voice-to-form', $package) }}">
    <script defer data-navigate-once src="{{ \Filament\Support\Facades\FilamentAsset::getScriptSrc('voice-to-form', $package) }}"></script>
@endif
