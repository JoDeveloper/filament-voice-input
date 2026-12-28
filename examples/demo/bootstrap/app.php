<?php

declare(strict_types=1);

use Demo\Providers\VoiceToFormPanelProvider;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

$root = dirname(__DIR__);

require $root.'/vendor/autoload.php';

$_ENV['APP_ENV'] ??= 'local';
$_ENV['APP_DEBUG'] ??= 'true';
$_ENV['APP_URL'] ??= 'http://127.0.0.1:8138';
$_ENV['APP_LOCALE'] ??= 'en';
$_ENV['APP_FALLBACK_LOCALE'] ??= 'en';
$keyPath = $root.'/storage/app/demo.key';
if (! is_file($keyPath)) {
    if (! is_dir(dirname($keyPath))) {
        mkdir(dirname($keyPath), 0755, true);
    }

    file_put_contents($keyPath, 'base64:'.base64_encode(random_bytes(32)), LOCK_EX);
}
$_ENV['APP_KEY'] ??= trim((string) file_get_contents($keyPath));
$_ENV['SESSION_DRIVER'] ??= 'file';
$_ENV['CACHE_STORE'] ??= 'file';
$_ENV['QUEUE_CONNECTION'] ??= 'sync';

foreach ([
    'bootstrap/cache',
    'storage/framework/cache/data',
    'storage/framework/sessions',
    'storage/framework/views',
    'storage/logs',
] as $directory) {
    $path = $root.'/'.$directory;
    if (! is_dir($path)) {
        mkdir($path, 0755, true);
    }
}

return Application::configure(basePath: $root)
    ->withProviders([
        VoiceToFormPanelProvider::class,
    ])
    ->withRouting(web: $root.'/routes/web.php')
    ->withMiddleware(function (Middleware $middleware): void {
        // This demo is intentionally unauthenticated and has no persistence.
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Keep Laravel's default exception handling for local diagnostics.
    })
    ->create()
    ->useAppPath($root.'/app');
