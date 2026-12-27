<?php

declare(strict_types=1);

namespace Demo\Fixtures;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Request-local database for the browser-only Filament integration fixture.
 * It deliberately uses SQLite :memory: and never creates a database file.
 */
final class VoiceFixtureDatabase
{
    public static function prepare(): void
    {
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.url' => null,
            'database.connections.sqlite.database' => ':memory:',
        ]);

        DB::purge('sqlite');
        $schema = Schema::connection('sqlite');

        if (! $schema->hasTable('voice_fixture_entries')) {
            $schema->create('voice_fixture_entries', static function (Blueprint $table): void {
                $table->id();
                $table->string('title');
                $table->text('description')->nullable();
                $table->text('notes')->nullable();
                $table->timestamps();
            });
        }

        if (! $schema->hasTable('voice_fixture_notes')) {
            $schema->create('voice_fixture_notes', static function (Blueprint $table): void {
                $table->id();
                $table->foreignId('voice_fixture_entry_id')->constrained('voice_fixture_entries')->cascadeOnDelete();
                $table->text('body');
                $table->timestamps();
            });
        }

        if (DB::table('voice_fixture_entries')->doesntExist()) {
            DB::table('voice_fixture_entries')->insert([
                'id' => 1,
                'title' => 'سجل اختبار الإدخال الصوتي',
                'description' => 'سجل معزول لاختبار صفحات Filament العامة.',
                'notes' => 'استخدم الميكروفون المحلي لإضافة ملاحظة.',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        if (DB::table('voice_fixture_notes')->doesntExist()) {
            DB::table('voice_fixture_notes')->insert([
                'id' => 1,
                'voice_fixture_entry_id' => 1,
                'body' => 'ملاحظة موجودة لاختبار مدير العلاقة.',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }
}
