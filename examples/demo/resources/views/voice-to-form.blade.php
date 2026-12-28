<x-filament-panels::page>
    @php($ar = $this->isArabic())
    <link rel="stylesheet" href="{{ asset('demo.css') }}">
    <div class="pro-demo" dir="{{ $ar ? 'rtl' : 'ltr' }}">
        <header>
            <div class="demo-brand" dir="ltr">
                <svg viewBox="0 0 32 32" aria-hidden="true" width="32" height="32">
                    <rect width="32" height="32" rx="9" fill="#047857"/>
                    <path d="M7 15v3m4-7v10m5-15v20m5-15v10m4-6v3" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
                </svg>
                Voice Input <span>Pro</span>
            </div>
            <nav aria-label="{{ $ar ? 'لغة العرض' : 'Display language' }}" dir="ltr">
                <a href="?lang=en" lang="en" @if (! $ar) aria-current="page" @endif>English</a>
                <a href="?lang=ar" lang="ar" @if ($ar) aria-current="page" @endif>العربية</a>
            </nav>
        </header>

        <h1>{{ $this->getTitle() }}</h1>
        <form wire:submit="save" x-data>
            <div class="demo-example">
                <bdi data-voice-to-form-example>{{ $this->example() }}</bdi>
                <button type="button" x-on:click="
                    const draft = $el.form.querySelector('[data-vtf-draft]');
                    if (!draft || $el.form.querySelector('.fvi-inline')) return;
                    if (draft.value.trim()) { draft.focus(); return; }
                    draft.value = $el.previousElementSibling.textContent;
                    draft.dispatchEvent(new Event('input'));
                    $el.form.querySelector('[data-vtf-review]').click();
                ">{{ $ar ? 'جرّب المثال' : 'Try example' }}</button>
            </div>
            {{ $this->form }}
            <footer>
                <span>{{ $ar ? 'للتجربة فقط. لا تُحفظ البيانات في قاعدة بيانات.' : 'This demo saves values on this page only.' }}</span>
                <x-filament::button type="submit" icon="heroicon-o-check">
                    {{ $ar ? 'حفظ تجريبي' : 'Save demo values' }}
                </x-filament::button>
            </footer>
        </form>

        @if ($saved)
            <section data-voice-to-form-saved>
                <h2>{{ $ar ? 'القيم المحفوظة في هذه الجلسة' : 'Values saved in this session' }}</h2>
                <dl>
                    @foreach ($saved as $key => $value)
                        <div>
                            <dt>{{ $ar ? ['name' => 'اسم المنتج', 'price' => 'السعر', 'quantity' => 'الكمية', 'notes' => 'ملاحظات'][$key] : ucfirst($key) }}</dt>
                            <dd data-saved-field="{{ $key }}" dir="auto">{{ $value !== '' ? $value : '—' }}</dd>
                        </div>
                    @endforeach
                </dl>
            </section>
        @endif
    </div>
</x-filament-panels::page>
