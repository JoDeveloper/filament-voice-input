<!doctype html>
<html lang="{{ $locale }}" dir="{{ $rtl ? 'rtl' : 'ltr' }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>{{ $t('Voice to form', 'تعبئة النموذج بالصوت') }} · Filament Voice Input</title>
    <meta name="description" content="{{ $t('Fill a product form or dictate in one field using Arabic and English in the same recording.', 'عبّئ نموذج المنتج أو أمْلِ في حقل واحد بالعربية والإنجليزية في التسجيل نفسه.') }}">
    <link rel="icon" href="/icon.svg" type="image/svg+xml">
    <link rel="stylesheet" href="/font/face.css">
    <link rel="stylesheet" href="/demo.css">
    <script defer src="/demo.js"></script>
    @include('filament-voice-input::assets')
</head>
<body>
    <header>
        <div class="brand" dir="ltr"><span class="logo">@svg('heroicon-o-microphone')</span>Voice Input <a class="release" href="https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.7.0">v0.7.0</a></div>
        <nav>
            <a data-locale-switch href="{{ $rtl ? '/' : '/ar/' }}" lang="{{ $rtl ? 'en' : 'ar' }}">{{ $t('العربية', 'English') }}</a>
            <a href="https://github.com/JoDeveloper/filament-voice-input">GitHub @svg('heroicon-m-arrow-up-right')</a>
        </nav>
    </header>
    <main>
        <h1><span data-form-heading>{{ $t('Fill a form with your voice', 'عبّئ النموذج بصوتك') }}</span><span data-field-heading hidden>{{ $t('Dictate into one field', 'أملِ نصًا في حقل واحد') }}</span></h1>
        <p>{{ $t('Speak Arabic and English in one recording. Try an English product name in an Arabic sentence.', 'تكلّم بالعربية والإنجليزية في تسجيل واحد. جرّب ذكر اسم منتج بالإنجليزية وسط جملة عربية.') }}</p>
        <div class="toolbar">
            <div class="modes" role="group" aria-label="{{ $t('Demo mode', 'نوع التجربة') }}">
                <button type="button" id="show-form" aria-controls="voice-to-form" aria-pressed="true">@svg('heroicon-o-squares-2x2') {{ $t('Voice to form', 'تعبئة النموذج') }}</button>
                <button type="button" id="show-dictation" aria-controls="dictation" aria-pressed="false">@svg('heroicon-o-microphone') {{ $t('Single field', 'إملاء حقل واحد') }}</button>
            </div>
            <div class="row language" id="dictation-language-control" hidden role="status">
                @svg('heroicon-o-language') {{ $t('Arabic and English are recognized together.', 'يتعرّف على العربية والإنجليزية معًا.') }}
            </div>
        </div>
        <form id="voice-to-form" aria-labelledby="show-form" autocomplete="off">
            <div class="voice-column">
                <div class="demo-start">
                    <button type="button" id="start-form-recording" disabled class="demo-start-button" aria-describedby="start-form-help" aria-controls="voice-to-form">
                        @svg('heroicon-o-microphone')
                        <span>{{ $t('Start recording', 'ابدأ التسجيل لتعبئة النموذج') }}</span>
                    </button>
                    <p id="start-form-help">{{ $t('Say the product name, then price, then quantity. Try “Rose, twelve, three.” Then press Done.', 'قل اسم المنتج، ثم السعر، ثم الكمية. جرّب «ورد، عشرين، ثلاثة». ثم اضغط «تم».') }}</p>
                    <p id="form-recording-status" class="demo-recording-status" role="status" hidden>{{ $t('Recording… Press Done to apply the values automatically.', 'جارٍ التسجيل… اضغط على «تم» لتطبيق القيم تلقائيًا.') }}</p>
                </div>
                {{ $component }}
                <div class="example">
                    <div class="example-header">
                        <strong>{{ $t('Example phrase', 'مثال للإملاء') }}</strong>
                        <button type="button" id="load-example">@svg('heroicon-o-document-duplicate') {{ $t('Use example', 'استخدم المثال') }}</button>
                    </div>
                    @foreach ($examples as $lang => $text)
                        <p lang="{{ $lang }}" dir="{{ $lang === 'ar' ? 'rtl' : 'ltr' }}" data-example-locale="{{ $lang }}" @if ($lang !== $locale) hidden @endif><bdi data-phrase>{{ $text }}</bdi>
                            @if ($lang === 'en')<span class="translation" lang="en" dir="ltr">You can also say “Name Rose, price twelve, quantity three.”</span>@endif
                        </p>
                    @endforeach
                </div>
            </div>
            <div class="product">
                <div class="product-header">
                    <h2>@svg('heroicon-o-cube') {{ $t('New product', 'منتج جديد') }}</h2>
                    <button type="button" id="reset-product">@svg('heroicon-o-arrow-path') {{ $t('Reset', 'إعادة ضبط') }}</button>
                </div>
                <div class="product-grid">
                    @foreach ($targets as $target)
                        <div class="field {{ $target['type'] === 'text' ? 'wide' : '' }}">
                            <label for="{{ $target['id'] }}">{{ $target['label'] }} @if ($target['key'] === 'price')<span>({{ $t('SAR', 'ريال') }})</span>@endif <span class="preview-mark">{{ $t('Voice preview', 'معاينة صوتية') }}</span></label>
                            <div class="fi-input-wrp">
                                @if ($target['key'] === 'notes')
                                    <textarea id="{{ $target['id'] }}" wire:model="{{ $target['path'] }}" data-voice-form-target="notes" rows="3" dir="auto"></textarea>
                                @else
                                    <input id="{{ $target['id'] }}" wire:model="{{ $target['path'] }}" data-voice-form-target="{{ $target['key'] }}" dir="auto"
                                        @if ($target['type'] === 'text') type="text" @else type="number" min="{{ $target['key'] === 'price' ? 0 : 1 }}" step="{{ $target['key'] === 'price' ? '0.01' : '1' }}" @endif required>
                                @endif
                            </div>
                        </div>
                    @endforeach
                </div>
                <div class="save-row">
                    <span role="status" aria-live="polite" id="saved" hidden>{{ $t('Saved on this page only.', 'تم الحفظ في هذه الصفحة فقط.') }}</span>
                    <button type="submit">@svg('heroicon-o-check') {{ $t('Save demo values', 'حفظ تجريبي') }}</button>
                </div>
                <dl id="snapshot" hidden></dl>
            </div>
        </form>
        <section id="dictation" aria-labelledby="show-dictation" hidden>
            <div data-bilingual-examples>
                <strong>{{ $t('Tap either microphone and try saying', 'اضغط على أحد الميكروفونين وجرّب قول') }}</strong>
                <p lang="ar" dir="rtl">أريد شراء <bdi lang="en" dir="ltr">iPhone 15 Pro</bdi> باللون الأسود</p>
                <p lang="ar" dir="rtl">طلبت عطر <bdi lang="en" dir="ltr">Blue Rose</bdi> من المتجر اليوم</p>
                <p lang="ar" dir="rtl">جرب <bdi lang="en" dir="ltr">Zoom</bdi> ثم <bdi lang="en" dir="ltr">Teams</bdi> من فضلك</p>
                <small>{{ $t('Speak naturally in one recording, including short English names. Review names and numbers before inserting.', 'تكلّم بطبيعتك في تسجيل واحد، واذكر أسماء إنجليزية قصيرة. راجع الأسماء والأرقام قبل إدراجها.') }}</small>
            </div>
            <div class="field" data-voice-input="{{ $title }}">
                <label for="title">{{ $t('Task title', 'عنوان المهمة') }}</label>
                <x-filament::input.wrapper class="fi-fo-text-input">
                    <input class="fi-input" type="text" autocomplete="off" id="title" dir="auto" placeholder="{{ $t('Schedule a farm visit', 'تحديد موعد لزيارة المزرعة') }}">
                </x-filament::input.wrapper>
            </div>
            <div class="field" data-voice-input="{{ $notes }}">
                <label for="notes">{{ $t('Visit notes', 'ملاحظات الزيارة') }}</label>
                <x-filament::input.wrapper class="fi-fo-textarea">
                    <textarea id="notes" rows="4" autocomplete="off" dir="auto" placeholder="{{ $t('What should the team check?', 'ما الذي ينبغي على الفريق التحقق منه؟') }}"></textarea>
                </x-filament::input.wrapper>
            </div>
        </section>
        <div class="privacy">@svg('heroicon-o-lock-closed') <div>
                <strong>{{ $t('Audio and text stay on your device.', 'يبقى الصوت والنص على جهازك.') }}</strong>
                <p>{{ $t('The first recording downloads about 74 MB for Arabic and English. Audio and text stay on your device. Nothing is submitted.', 'يُحمّل المتصفح نحو ٧٤ ميغابايت للعربية والإنجليزية قبل أول تسجيل. يبقى الصوت والنص على جهازك، ولا تُرسل البيانات.') }}</p>
            </div></div>
        <details id="recording">
            <summary>@svg('heroicon-o-play-circle') {{ $t('Watch single-field dictation', 'شاهد الإملاء داخل حقل واحد') }} @svg('heroicon-m-chevron-down')</summary>
            <video controls playsinline poster="/poster.jpg" preload="none" aria-label="{{ $t('Inline voice input demonstration', 'عرض الإملاء داخل الحقل') }}" src="/inline.mp4">
                <track kind="captions" src="/inline.vtt" srclang="ar" label="العربية">
            </video>
            <p>{{ $t('Recorded in the Filament demo using a public speech sample. The waveform and transcript come from the local recognizer.', 'تسجيل من تطبيق Filament باستخدام عينة صوتية عامة. يولّد المحرك المحلي النص ويتحرك المؤشر مع الصوت.') }}</p>
        </details>
        <footer><a href="https://github.com/JoDeveloper/filament-voice-input/blob/v0.7.0/docs/installation{{ $rtl ? '.ar' : '' }}.md">{{ $t('Install the plugin', 'تثبيت الإضافة') }}</a>
            <a href="https://github.com/JoDeveloper/filament-voice-input/tree/v0.7.0">{{ $t('Source code', 'الكود المصدري') }}</a>
            <a href="https://github.com/JoDeveloper/filament-voice-input/blob/v0.7.0/THIRD_PARTY_NOTICES.md">{{ $t('Notices', 'الإشعارات') }}</a>
            <a href="/notices/LICENSE">GPL-3.0+</a></footer>
    </main>
</body>
</html>
