<!doctype html>
<html lang="{{ $locale }}" dir="{{ $rtl ? 'rtl' : 'ltr' }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>{{ $t('Try inline dictation', 'جرّب الإملاء الصوتي') }} · Filament Voice Input</title>
    <meta name="description" content="{{ $t('Try English and Arabic dictation in a text input and a textarea with local speech recognition.', 'جرّب الإملاء بالعربية والإنجليزية داخل الحقل مع معالجة الصوت على جهازك.') }}">
    <link rel="stylesheet" href="/font/face.css">
    <link rel="stylesheet" href="/demo.css">
    <script defer src="/demo.js"></script>
    @include('filament-voice-input::assets')
</head>
<body>
    <header>
        <div class="brand"><span class="logo">@svg('heroicon-o-microphone')</span>Voice Input <a class="release" href="https://github.com/JoDeveloper/filament-voice-input">{{ $t('Free', 'مجاني') }}</a></div>
        <nav>
            <a href="{{ $rtl ? '/' : '/ar/' }}" lang="{{ $rtl ? 'en' : 'ar' }}">{{ $t('العربية', 'English') }}</a>
            <a href="https://github.com/JoDeveloper/filament-voice-input">GitHub @svg('heroicon-m-arrow-up-right')</a>
        </nav>
    </header>
    <main>
        <h1>{{ $t('Try inline dictation', 'جرّب الإملاء داخل الحقل') }}</h1>
        <p>{{ $t('Choose a language and tap a microphone. Speak, then tap Stop or Done to see your text.', 'اختر لغة الإملاء واضغط على الميكروفون. تحدّث ثم اضغط على «إيقاف» أو «تم» لرؤية النص.') }}</p>
        <section aria-label="{{ $t('Voice input demo', 'تجربة الإدخال الصوتي') }}">
            <div class="row">
                <label for="language" class="language">@svg('heroicon-o-language') {{ $t('Dictation language', 'لغة الإملاء') }}</label>
                <div class="select">
                    <select id="language">
                        <option value="en" @selected(!$rtl)>{{ $t('English', 'الإنجليزية') }}</option>
                        <option value="ar" @selected($rtl)>{{ $t('Arabic', 'العربية') }}</option>
                        <option value="ar-Gulf">{{ $t('Gulf Arabic', 'العربية الخليجية') }}</option>
                        <option value="ar-SD">{{ $t('Sudanese Arabic', 'العربية السودانية') }}</option>
                    </select>
                    @svg('heroicon-m-chevron-down')
                </div>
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
            <div class="privacy">@svg('heroicon-o-lock-closed') <div>
                <strong>{{ $t('Audio and text stay on your device.', 'يبقى الصوت والنص على جهازك.') }}</strong>
                <p>{{ $t('The first use downloads about 32–34 MB per language. Nothing is submitted.', 'يُحمّل المتصفح نحو ٣٢ إلى ٣٤ ميغابايت عند الاستخدام الأول لكل لغة. لا تُرسل بيانات الحقول.') }}</p>
            </div></div>
        </section>
        <details id="recording">
            <summary>@svg('heroicon-o-play-circle') {{ $t('Watch the demo without a microphone', 'شاهد التجربة دون استخدام الميكروفون') }} @svg('heroicon-m-chevron-down')</summary>
            <video controls playsinline poster="/poster.jpg" preload="none" aria-label="{{ $t('Inline voice input demonstration', 'عرض الإملاء داخل الحقل') }}" src="/inline.mp4">
                <track kind="captions" src="/inline.vtt" srclang="ar" label="العربية">
            </video>
            <p>{{ $t('This v0.3.0 recording shows live transcription, now a Pro feature. In the free demo above, text appears when you stop.', 'يعرض تسجيل الإصدار v0.3.0 النسخ المباشر المتاح الآن في Pro. في التجربة المجانية أعلاه يظهر النص بعد إيقاف التسجيل.') }}</p>
        </details>
        <footer><a href="https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md">{{ $t('Install the plugin', 'تثبيت الإضافة') }}</a>
            <a href="https://github.com/JoDeveloper/filament-voice-input/tree/main">{{ $t('Source code', 'الكود المصدري') }}</a>
            <a href="https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md">{{ $t('Notices', 'الإشعارات') }}</a>
            <a href="/notices/LICENSE">GPL-3.0+</a></footer>
    </main>
</body>
</html>
