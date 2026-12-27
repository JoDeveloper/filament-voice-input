<?php

declare(strict_types=1);

namespace Demo\Fixtures\VoiceFixtureResource\Pages;

use Demo\Fixtures\VoiceFixtureResource;
use Filament\Resources\Pages\CreateRecord;

final class CreateVoiceFixtureEntry extends CreateRecord
{
    protected static string $resource = VoiceFixtureResource::class;
}
