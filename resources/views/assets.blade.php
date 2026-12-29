@if (config('filament-voice-input.enabled'))
    @php
        $paths = new \JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;
        $base = $paths->baseUrl();
        $manifest = json_decode(file_get_contents($paths->packageDist().'/manifest.json'), true, 512, JSON_THROW_ON_ERROR);
        $manifest['models'] = array_map(static function (array $bundle): array {
            unset($bundle['model']['url'], $bundle['vad']['url'], $bundle['lid']['url']);
            return $bundle;
        }, app(\JoDeveloper\FilamentVoiceInput\Support\ModelRegistry::class)->all());
        $locale = str_starts_with(app()->getLocale(), 'en') ? 'en' : 'ar';
        $messages = trans('filament-voice-input::messages', [], $locale);
        $defaults = get_object_vars(new \JoDeveloper\FilamentVoiceInput\Support\VoiceInputOptions);
        unset($defaults['dictionary'], $defaults['enabled'], $defaults['disabled'], $defaults['sensitive']);
        $controls = array_map(static fn (string $name) => \Filament\Support\generate_icon_html('heroicon-'.$name)?->toHtml(), [
            'stop' => 's-stop',
            'pause' => 's-pause',
            'resume' => 's-play',
            'cancel' => 'o-x-mark',
            'done' => 'o-check',
        ]);
        $client = ['icons' => $controls, 'baseUrl' => $base, 'defaults' => $defaults + ['dictionary' => (object) []], 'manifest' => $manifest, 'locale' => $locale, 'messages' => $messages];
    @endphp
    <link rel="stylesheet" integrity="sha256-{{ base64_encode(hex2bin($manifest['assets']['css']['sha256'])) }}" href="{{ $base }}/voice-input.css?v={{ $manifest['assets']['css']['sha256'] }}">
    <script type="application/json" data-voice-config>{!! \Illuminate\Support\Js::encode($client) !!}</script>
    <script defer data-navigate-once integrity="sha256-{{ base64_encode(hex2bin($manifest['assets']['js']['sha256'])) }}" src="{{ $base }}/voice-input.js?v={{ $manifest['assets']['js']['sha256'] }}"></script>
@endif
