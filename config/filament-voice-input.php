<?php

declare(strict_types=1);

return [

    /*
    |--------------------------------------------------------------------------
    | Voice input and languages
    |--------------------------------------------------------------------------
    |
    | Set the default language and the choices in the language picker.
    | For Arabic dialects and English, use ['ar', 'ar-Gulf', 'ar-SD', 'en'].
    |
    */

    'enabled' => env('VOICE_INPUT_ENABLED', true),

    'engine' => 'tinyasr',

    'language' => 'ar',

    'languages' => ['ar'],

    /*
    |--------------------------------------------------------------------------
    | Local assets and models
    |--------------------------------------------------------------------------
    |
    | Use a path on the same origin as your application. Enable preload to
    | prepare the model before the user starts recording.
    |
    */

    'offline' => true,

    'assets' => [
        'base_url' => '/vendor/filament-voice-input',
    ],

    'models' => [
        'preload' => false,
    ],

    /*
    |--------------------------------------------------------------------------
    | Recording
    |--------------------------------------------------------------------------
    |
    | Durations are in seconds. Set auto_stop_silence to zero to let the
    | speaker pause without ending the recording.
    |
    */

    'recording' => [
        'max_duration' => 180,
        'auto_stop_silence' => 0,
        'noise_suppression' => false,
        'echo_cancellation' => false,
        'auto_gain_control' => false,
    ],

    /*
    |--------------------------------------------------------------------------
    | Transcription
    |--------------------------------------------------------------------------
    */

    'transcription' => [
        'auto_punctuation' => false,
        'arabic_normalization' => true,
        'normalize_numbers' => false,
        'number_style' => 'western',
        'commands' => false,
        'command_prefix' => 'أمر',
        'dictionary' => [],
    ],

    /*
    |--------------------------------------------------------------------------
    | Field controls and review
    |--------------------------------------------------------------------------
    */

    'ui' => [
        'show_timer' => true,
        'show_waveform' => true,
        'review_before_insert' => false,
        'confirm_before_replace' => true,
        'insert_mode' => 'cursor',
        'color' => 'primary',
        'icon' => 'heroicon-o-microphone',
    ],

    /*
    |--------------------------------------------------------------------------
    | Privacy and diagnostics
    |--------------------------------------------------------------------------
    |
    | Privacy mode releases the worker after each session. Otherwise the
    | worker can stay ready for the number of seconds set by idle_timeout.
    |
    */

    'privacy_mode' => false,

    'idle_timeout' => 300,

    'debug' => false,

];
