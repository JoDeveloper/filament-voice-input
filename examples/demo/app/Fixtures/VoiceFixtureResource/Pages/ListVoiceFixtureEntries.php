<?php

declare(strict_types=1);

namespace Demo\Fixtures\VoiceFixtureResource\Pages;

use Demo\Fixtures\VoiceFixtureResource;
use Filament\Resources\Pages\ListRecords;

final class ListVoiceFixtureEntries extends ListRecords
{
    protected static string $resource = VoiceFixtureResource::class;
}
