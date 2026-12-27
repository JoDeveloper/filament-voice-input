<?php

declare(strict_types=1);

namespace Demo\Fixtures;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class VoiceFixtureEntry extends Model
{
    protected $table = 'voice_fixture_entries';

    /** @var list<string> */
    protected $fillable = ['title', 'description', 'notes'];

    /** @return HasMany<VoiceFixtureNote, $this> */
    public function notes(): HasMany
    {
        return $this->hasMany(VoiceFixtureNote::class);
    }
}
