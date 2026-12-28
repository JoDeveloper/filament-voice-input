<?php

declare(strict_types=1);

return [
    'enabled' => env('VOICE_INPUT_ENABLED', true),
    'engine' => 'tinyasr',
    'language' => 'ar',
    'languages' => ['ar'],
    'offline' => true,
    'assets' => ['base_url' => '/vendor/filament-voice-input'],
    'models' => ['preload' => false],
    'recording' => [
        'max_duration' => 180,
        'auto_stop_silence' => 0,
        'noise_suppression' => false,
        'echo_cancellation' => false,
        'auto_gain_control' => false,
    ],
    'transcription' => [
        'auto_punctuation' => false,
        'arabic_normalization' => true,
        'normalize_numbers' => false,
        'number_style' => 'western',
        'commands' => false,
        'command_prefix' => 'أمر',
        'dictionary' => [],
    ],
    'ui' => [
        'show_timer' => true,
        'show_waveform' => true,
        'review_before_insert' => false,
        'confirm_before_replace' => true,
        'insert_mode' => 'cursor',
        'color' => 'primary',
        'icon' => 'heroicon-o-microphone',
    ],
    'privacy_mode' => false,
    'idle_timeout' => 300,
    'debug' => false,
];
