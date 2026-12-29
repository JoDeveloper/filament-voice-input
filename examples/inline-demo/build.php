<?php

declare(strict_types=1);

use Demo\Filament\Pages\VoiceToFormDemo;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Schema;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Blade;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputOptions;

if (PHP_SAPI !== 'cli') {
    exit(1);
}

$root = dirname(__DIR__, 2);
$demo = $root.'/examples/demo';
$app = (static fn (string $path) => require $path)($demo.'/bootstrap/app.php');
$app->make(Kernel::class)->bootstrap();
config(['filament-voice-input.assets.base_url' => '/runtime']);
$assets = $root.'/.work/filament-listing/site';
$write = static function (string $name, string $bytes) use ($assets): void {
    $target = $assets.'/'.$name;
    if (! is_dir(dirname($target))) {
        mkdir(dirname($target), 0755, true);
    }
    if (file_put_contents($target, $bytes) !== strlen($bytes)) {
        throw new RuntimeException("Cannot write $name");
    }
};

// Only publish the runtime, explicitly selected public assets and two static Blade views.
$manifest = json_decode(file_get_contents($root.'/dist/manifest.json'), true, 512, JSON_THROW_ON_ERROR);
foreach ($manifest['assets'] as $file) {
    $bytes = file_get_contents($root.'/dist/'.$file['file']);
    if (! hash_equals($file['sha256'], hash('sha256', $bytes))) {
        throw new RuntimeException('Runtime digest mismatch');
    }
    $write('runtime/'.$file['file'], $bytes);
}

$models = [];
foreach ($manifest['models'] as $id => $bundle) {
    foreach (['model', 'vad', ...(isset($bundle['lid']) ? ['lid'] : [])] as $kind) {
        $file = $bundle[$kind];
        $bytes = file_get_contents($root.'/.work/tinyasr-assets/'.$file['file']);
        if (! hash_equals($file['sha256'], hash('sha256', $bytes))) {
            throw new RuntimeException('Model digest mismatch');
        }
        $key = '/runtime/models/'.$id.'/'.$bundle['version'].'/'.$file['file'];
        $models[$key] = ['size' => strlen($bytes), 'parts' => []];
        foreach (str_split($bytes, 16 * 1024 * 1024) as $i => $part) {
            $name = 'data/'.$file['sha256'].'-'.$i.'.bin';
            $write($name, $part);
            $models[$key]['parts'][] = '/'.$name;
        }
    }
}
file_put_contents(dirname($assets).'/models.json', json_encode($models, JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT));
foreach (glob($demo.'/public/arabic/*') as $file) {
    if (in_array(pathinfo($file, PATHINFO_EXTENSION), ['css', 'woff2', 'txt'], true)) {
        $write('font/'.basename($file), file_get_contents($file));
    }
}
foreach (['LICENSE', 'THIRD_PARTY_NOTICES.md', 'licenses/SILERO-VAD-MIT.txt', 'third_party/tinyasr-source.tar.gz', 'third_party/tinyasr-streaming.patch', 'tests/Fixtures/audio/NOTICE.md'] as $file) {
    $write('notices/'.basename($file), file_get_contents($root.'/'.$file));
}
$write('notices/BLADE-HEROICONS-MIT.txt', file_get_contents($demo.'/vendor/blade-ui-kit/blade-heroicons/LICENSE.md'));
foreach (['FILAMENT-MIT.txt', 'HEROICONS-MIT.txt'] as $file) {
    $write('notices/'.$file, file_get_contents(__DIR__.'/'.$file));
}
foreach (['demo.css', 'demo.js', 'icon.svg', '_headers', 'inline.mp4', 'inline.vtt', 'poster.jpg'] as $file) {
    $write($file, file_get_contents(__DIR__.'/'.$file));
}
foreach (['en', 'ar'] as $locale) {
    $app->setLocale($locale);
    $rtl = $locale === 'ar';
    $t = static fn (string $en, string $ar): string => $rtl ? $ar : $en;
    $fieldOptions = static function (TextInput|Textarea $field) use ($t, $locale): string {
        $field->container(Schema::make()->statePath('data'));
        $options = new VoiceInputOptions;
        $options->language = $locale;
        $options->languages = ['ar', 'en'];
        $options->tooltip = $field instanceof TextInput ? $t('Dictate title', 'إملاء العنوان') : $t('Dictate notes', 'إملاء الملاحظات');

        return json_encode($options->toArray($field), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    };
    $title = $fieldOptions(TextInput::make('title'));
    $notes = $fieldOptions(Textarea::make('notes'));
    // Render the same component and target bindings as the Laravel demo.
    $page = new VoiceToFormDemo;
    $examples = [];
    foreach (['ar', 'en'] as $language) {
        $page->language = $language;
        $examples[$language] = $page->example();
    }
    $page->language = $locale;
    $schema = $page->form(Schema::make($page));
    $component = $schema->getComponents()[0];
    $targets = $component->getVoiceFields();
    if (array_column($targets, 'key') !== ['name', 'price', 'quantity', 'notes']) {
        throw new RuntimeException("Missing product fields for $locale");
    }
    $html = Blade::render(file_get_contents(__DIR__.'/page.blade.php'), compact(
        'locale', 'rtl', 't', 'title', 'notes', 'examples', 'component', 'targets',
    ), deleteCachedView: true);
    $write($rtl ? 'ar/index.html' : 'index.html', $html);
}
