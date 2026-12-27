<?php

declare(strict_types=1);

use JoDeveloper\FilamentVoiceInput\Support\ModelRegistry;

it('resolves Arabic regional locales to the pinned Arabic bundle', function (): void {
    $registry = new ModelRegistry;

    expect($registry->idForLanguage('ar-SA'))->toBe('ar')
        ->and($registry->idForLanguage('ar'))->toBe('ar')
        ->and($registry->get('ar')['languages'])->toContain('ar-Gulf');
});

it('rejects an unsupported locale without network access', function (): void {
    $registry = new ModelRegistry;

    expect(fn (): string => $registry->idForLanguage('xx-YY'))
        ->toThrow(InvalidArgumentException::class);
});
