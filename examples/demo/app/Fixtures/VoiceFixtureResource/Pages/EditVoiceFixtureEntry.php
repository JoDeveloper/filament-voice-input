<?php

declare(strict_types=1);

namespace Demo\Fixtures\VoiceFixtureResource\Pages;

use Demo\Fixtures\VoiceFixtureResource;
use Filament\Resources\Pages\EditRecord;

final class EditVoiceFixtureEntry extends EditRecord
{
    protected static string $resource = VoiceFixtureResource::class;
}
