@php
    $fields = $getVoiceFields();
    $locale = str_starts_with(app()->getLocale(), 'ar') ? 'ar' : 'en';
    $copy = trans('filament-voice-input::form', [], $locale);
    $voice = [
        'language' => $locale,
        'languages' => ['en', 'ar'],
        'arabicFieldHints' => collect($fields)
            ->whereIn('type', ['integer', 'decimal'])
            ->flatMap(fn (array $field) => [$field['label'], ...$field['aliases']['ar']])
            ->unique()->values()->all(),
        'insertMode' => 'cursor',
        'confirmBeforeReplace' => true,
        'reviewBeforeInsert' => false,
        'commands' => false,
        'autoPunctuation' => false,
        'normalizeNumbers' => false,
        'preload' => false,
    ];
@endphp
@if ($fields && ! $isDisabled() && config('filament-voice-input.enabled'))
    <fvi-voice-to-form
        {{ $getExtraAttributeBag() }}
        lang="{{ $locale }}" dir="{{ $locale === 'ar' ? 'rtl' : 'ltr' }}"
        data-fields="{{ \Illuminate\Support\Js::encode($fields) }}"
        data-messages="{{ \Illuminate\Support\Js::encode($copy) }}"
        wire:key="voice-form-{{ md5(json_encode([$fields, $locale, $getKey()])) }}"
    >
        <section wire:ignore class="vtf-panel" aria-label="{{ $copy['title'] }}">
            <div class="vtf-title">
                <x-filament::icon icon="heroicon-o-microphone" />
                <strong>{{ $copy['title'] }}</strong>
            </div>
            <p class="vtf-intro">{{ $copy['intro'] }}</p>
            <div class="vtf-hints">
                <span>{{ $copy['available'] }}</span>
                @foreach ($fields as $field)
                    <bdi>{{ $field['aliases'][$locale][0] ?? $field['aliases']['en'][0] ?? $field['aliases']['ar'][0] ?? $field['label'] }}</bdi>
                @endforeach
            </div>
            <div class="fi-input-wrp vtf-input" data-voice-input="{{ \Illuminate\Support\Js::encode($voice) }}">
                <div class="fi-input-wrp-content-ctn">
                    <textarea rows="2" data-vtf-draft dir="auto" autocomplete="off" spellcheck="false" maxlength="2000"
                        aria-label="{{ $copy['transcript'] }}" placeholder="{{ $copy['placeholder'] }}"></textarea>
                </div>
            </div>
            <p data-vtf-status role="status" aria-live="polite"></p>
            <div data-vtf-results hidden></div>
            <div class="vtf-actions">
                <button type="button" data-vtf-clear hidden>{{ $copy['clear'] }}</button>
                <button type="button" data-vtf-review disabled>{{ $copy['review'] }}</button>
                <button type="button" data-vtf-apply hidden>{{ $copy['apply'] }}</button>
            </div>
        </section>
    </fvi-voice-to-form>
@endif
