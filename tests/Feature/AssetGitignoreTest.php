<?php

declare(strict_types=1);

use Illuminate\Support\Facades\File;
use JoDeveloper\FilamentVoiceInput\Support\AssetInstaller;
use JoDeveloper\FilamentVoiceInput\Support\ModelRegistry;
use JoDeveloper\FilamentVoiceInput\Support\VoiceInputPaths;
use Symfony\Component\Process\Process;

function gitignoreTestCommand(string $root, array $arguments): string
{
    $process = new Process(array_merge(['git', '-C', $root], $arguments));
    $process->setEnv([
        'GIT_CONFIG_GLOBAL' => '/dev/null',
        'GIT_CONFIG_SYSTEM' => '/dev/null',
        'GIT_CONFIG_NOSYSTEM' => '1',
        'GIT_TERMINAL_PROMPT' => '0',
    ]);
    $process->mustRun();

    return $process->getOutput();
}

beforeEach(function (): void {
    $this->gitRoot = sys_get_temp_dir().'/voice-input-gitignore-'.bin2hex(random_bytes(5));
    File::ensureDirectoryExists($this->gitRoot.'/public');
    config(['filament-voice-input.assets.base_url' => '/vendor/filament-voice-input']);
    file_put_contents($this->gitRoot.'/.gitignore', "public/cache/\n");

    gitignoreTestCommand($this->gitRoot, ['init', '-q']);
    gitignoreTestCommand($this->gitRoot, ['add', '.gitignore']);
    gitignoreTestCommand($this->gitRoot, ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '-qm', 'initial']);
});

afterEach(function (): void {
    File::deleteDirectory($this->gitRoot);
});

it('keeps generated runtime and model files ignored across repeated installs and branch switches', function (): void {
    $paths = new VoiceInputPaths($this->gitRoot.'/public');
    $installer = new AssetInstaller($paths);
    $rootIgnore = file_get_contents($this->gitRoot.'/.gitignore');
    File::ensureDirectoryExists($paths->assetRoot());
    file_put_contents($paths->assetRoot().'/.gitignore', "host-local-rule\n");

    $installer->publish();
    $version = (new ModelRegistry)->get('ar')['version'];
    File::ensureDirectoryExists($paths->modelRoot('ar', $version));
    file_put_contents($paths->modelFile('ar', $version, 'ar.tzf.gz'), 'fake model');
    $firstIgnore = file_get_contents($paths->assetRoot().'/.gitignore');

    expect($firstIgnore)->toContain('Managed by jodeveloper/filament-voice-input')
        ->and($firstIgnore)->toContain('host-local-rule')
        ->and($firstIgnore)->toContain("*\n")
        ->and(file_get_contents($this->gitRoot.'/.gitignore'))->toBe($rootIgnore);

    expect(gitignoreTestCommand($this->gitRoot, ['check-ignore', '--quiet', 'public/vendor/filament-voice-input/.gitignore']))->toBe('')
        ->and(gitignoreTestCommand($this->gitRoot, ['check-ignore', '--quiet', 'public/vendor/filament-voice-input/voice-input.js']))->toBe('')
        ->and(gitignoreTestCommand($this->gitRoot, ['check-ignore', '--quiet', 'public/vendor/filament-voice-input/models/ar/'.$version.'/ar.tzf.gz']))->toBe('')
        ->and(gitignoreTestCommand($this->gitRoot, ['status', '--porcelain', '--untracked-files=all']))->toBe('');

    $installer->publish(true);
    expect(file_get_contents($paths->assetRoot().'/.gitignore'))->toBe($firstIgnore);

    gitignoreTestCommand($this->gitRoot, ['switch', '-c', 'voice-input-upgrade']);
    gitignoreTestCommand($this->gitRoot, ['switch', '-']);
    expect(gitignoreTestCommand($this->gitRoot, ['status', '--porcelain', '--untracked-files=all']))->toBe('');
});

it('leaves unrelated files in a custom asset directory visible to git', function (): void {
    config(['filament-voice-input.assets.base_url' => '/assets']);
    $paths = new VoiceInputPaths($this->gitRoot.'/public');
    (new AssetInstaller($paths))->publish();
    file_put_contents($paths->assetRoot().'/app.js', 'host');

    expect(gitignoreTestCommand($this->gitRoot, ['status', '--porcelain', '--untracked-files=all']))
        ->toBe("?? public/assets/app.js\n");
});

it('refuses a generated ignore file linked to the application root', function (): void {
    $paths = new VoiceInputPaths($this->gitRoot.'/public');
    File::ensureDirectoryExists($paths->assetRoot());
    if (! @symlink($this->gitRoot.'/.gitignore', $paths->assetRoot().'/.gitignore')) {
        $this->markTestSkipped('Creating symlinks is unavailable.');
    }

    expect(fn () => (new AssetInstaller($paths))->publish(true))->toThrow(RuntimeException::class, 'symlink')
        ->and(file_get_contents($this->gitRoot.'/.gitignore'))->toBe("public/cache/\n");
});
