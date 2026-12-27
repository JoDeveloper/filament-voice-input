<?php

declare(strict_types=1);

namespace Demo\Fixtures;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class VoiceFixtureNote extends Model
{
    protected $table = 'voice_fixture_notes';

    /** @var list<string> */
    protected $fillable = ['voice_fixture_entry_id', 'body'];

    /** @return BelongsTo<VoiceFixtureEntry, $this> */
    public function voiceFixtureEntry(): BelongsTo
    {
        return $this->belongsTo(VoiceFixtureEntry::class);
    }
}
