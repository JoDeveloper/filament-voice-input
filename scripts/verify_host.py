"""Verify private Composer installs, upgrades and rollbacks in a disposable host."""
import argparse
import hashlib
import json
import re
import shutil
import stat
import subprocess
import tempfile
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

PACKAGE = "jodeveloper/filament-voice-input"
DIRECTORY = "filament-voice-input"


def unpack(archive, root):
    match = re.fullmatch(r"filament-voice-input-(\d+\.\d+\.\d+(?:-[a-z]+\.\d+)?)\.zip", archive.name)
    if not match:
        raise ValueError(f"Expected a versioned private ZIP, received {archive.name}")
    version = match.group(1)
    digest = archive.with_suffix(".zip.sha256").read_text().split()
    if not digest or digest[0] != hashlib.sha256(archive.read_bytes()).hexdigest():
        raise ValueError(f"Private ZIP checksum mismatch for {archive.name}")
    target = root / version
    with ZipFile(archive) as package:
        for info in package.infolist():
            path = PurePosixPath(info.filename)
            if (len(path.parts) < 2 or path.parts[0] != DIRECTORY or ".." in path.parts
                    or "\\" in info.filename or stat.S_ISLNK(info.external_attr >> 16)):
                raise ValueError(f"Unsafe archive entry {info.filename}")
        target.mkdir()
        package.extractall(target)
    return version, target / DIRECTORY


def exercise(root, current, previous, models):
    latest = unpack(current, root)
    steps = [latest]
    if previous:
        prior = unpack(previous, root)
        steps = [prior, latest, prior, latest]
    host = root / "host"
    shutil.copytree(latest[1] / "examples/demo", host)
    manifest = host / "composer.json"
    config = host / "config/filament-voice-input.php"
    public = host / "public/vendor/filament-voice-input"
    marker = public / "host-owned.txt"

    def run(*command):
        subprocess.run(command, cwd=host, check=True)

    def artisan(*args):
        run("php", "artisan", *args, "--no-interaction", "--quiet")

    for index, (version, folder) in enumerate(steps):
        print(f"Testing host install {index + 1}/{len(steps)} at {version}", flush=True)
        data = json.loads(manifest.read_text())
        data["require"][PACKAGE] = version
        data["repositories"] = [{"type": "path", "url": str(folder),
                                 "options": {"symlink": False, "versions": {PACKAGE: version}}}]
        manifest.write_text(json.dumps(data, indent=4) + "\n")
        run("composer", "update", PACKAGE, "--prefer-dist", "--no-progress", "--no-interaction", "--quiet")
        run("composer", "validate", "--strict", "--quiet")
        locked = json.loads((host / "composer.lock").read_text())["packages"]
        if (host / "vendor" / PACKAGE).is_symlink() or not any(
                p["name"] == PACKAGE and p["version"] == version for p in locked):
            raise ValueError(f"Expected a mirrored Composer installation of {version}")
        artisan("package:discover")
        artisan("filament:assets")
        publish = ["--publish-config"] if index == 0 else []
        multilingual = "en" in json.loads((folder / "resources/models.json").read_text())["models"]
        languages = ["--language=ar", "--language=en"] if multilingual else []
        artisan("voice-input:install", f"--model-path={models}", "--force", *publish, *languages)
        if index == 0:
            marker.write_text("host")
            config.write_text(config.read_text() + "\n// Host customization\n")
            expected_config = config.read_bytes()
        if marker.read_text() != "host" or expected_config != config.read_bytes():
            raise ValueError("The upgrade changed host-owned assets or configuration")
        for source in (folder / "dist").rglob("*"):
            if source.is_file() and source.read_bytes() != (public / source.relative_to(folder / "dist")).read_bytes():
                raise ValueError(f"Stale host asset {source.name}")
        artisan("config:cache")
        artisan("view:cache")
        artisan("voice-input:verify", "ar")
        if multilingual:
            artisan("voice-input:verify", "en")
        artisan("voice-input:doctor")
        artisan("voice-input:models")
        artisan("config:clear")
        artisan("view:clear")
        run("vendor/bin/phpunit", "-c", "phpunit.xml.dist")

    artisan("voice-input:remove-model", "ar", "--force")
    removed = subprocess.run(["php", "artisan", "voice-input:verify", "ar", "--quiet"], cwd=host)
    if removed.returncode != 1:
        raise ValueError("Verification must detect the removed Arabic model")
    if multilingual:
        artisan("voice-input:verify", "en")
    artisan("voice-input:install", f"--model-path={models}")
    artisan("voice-input:verify", "ar")
    if multilingual:
        artisan("voice-input:remove-model", "en", "--force")
        artisan("voice-input:verify", "ar")
        artisan("voice-input:install", "--language=en", f"--model-path={models}")
        artisan("voice-input:verify", "en")
    print("Private host checks passed, including removal and recovery.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--upgrade-from", type=Path)
    parser.add_argument("--models", type=Path, default=Path(".work/tinyasr-assets"))
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(dir=args.models.resolve().parent, prefix="host-") as temp:
        exercise(Path(temp), args.archive, args.upgrade_from, args.models.resolve())
