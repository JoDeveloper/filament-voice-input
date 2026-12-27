<?php

return [
    'default' => env('QUEUE_CONNECTION', 'sync'),
    'connections' => [
        'sync' => ['driver' => 'sync'],
    ],
    'batching' => ['database' => env('DB_DATABASE', database_path('database.sqlite')), 'table' => 'job_batches', 'prune' => ['hours' => 24]],
    'failed' => ['driver' => 'file', 'path' => storage_path('framework/failed-jobs')],
];
