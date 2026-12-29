#!/usr/bin/env python3
"""Run the release ZIP through the supported local PHP dependency matrix."""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

PREFIX = "filament-voice-input"
MATRIX = (
    ("php84-l13-f5", "8.4", "^13.0", "^5.0", "^4.0", "^11.0"),
    ("php83-l12-f5", "8.3", "^12.0", "^5.0", "^4.0", "^10.0"),
    ("php83-l12-f4", "8.3", "^12.0", "^4.0", "^3.6", "^10.0"),
)


class VerifyError(RuntimeError):
    pass


def resolve(value: str) -> Path:
    path = Path(value).expanduser()
    return path if path.is_absolute() else Path(shutil.which(value) or value)


def probe(command: list[str]) -> str:
    try:
        result = subprocess.run(command, capture_output=True, text=True, check=False, timeout=20)
    except OSError as error:
        raise VerifyError(f"Cannot execute {' '.join(command)}: {error}") from error
    return result.stdout.strip() if result.returncode == 0 else ""


def php_for(version: str) -> Path:
    major, minor = version.split(".")
    env_name, explicit = f"PHP{major}{minor}_BIN", os.environ.get(f"PHP{major}{minor}_BIN")
    candidates = [resolve(explicit)] if explicit else [Path(shutil.which(name)) for name in (f"php{version}", f"php{major}{minor}", "php") if shutil.which(name)]
    if not explicit:
        candidates.append(Path.home() / "Library/Application Support/Flock/php" / version / "bin/php")
    for candidate in candidates:
        if candidate.is_file() and os.access(candidate, os.X_OK):
            actual = probe([str(candidate), "-r", "echo PHP_MAJOR_VERSION.'.'.PHP_MINOR_VERSION;"])
            if actual == version:
                return candidate
            if explicit and actual:
                raise VerifyError(f"{env_name} reports PHP {actual}; PHP {version} is required.")
    source = f"{env_name}={explicit}" if explicit else "PATH/Flock"
    raise VerifyError(f"No PHP {version} found via {source}.")


def node_for() -> Path:
    found = shutil.which("node")
    if not found:
        raise VerifyError("Node is not on PATH.")
    path = Path(found)
    match = re.search(r"v?(\d+)\.(\d+)", probe([str(path), "--version"]))
    if match is None or (int(match[1]), int(match[2])) < (22, 13):
        raise VerifyError("Node 22.13 or newer is required on PATH.")
    return path


def composer_for(php: Path) -> Path:
    candidates = [Path(shutil.which("composer"))] if shutil.which("composer") else []
    candidates.append(Path.home() / "Library/Application Support/Flock/tools/composer.phar")
    for candidate in candidates:
        if not candidate.is_file() or (candidate.suffix != ".phar" and b"<?php" not in candidate.read_bytes()[:4096]):
            continue
        if "Composer" in probe([str(php), str(candidate), "--version"]):
            return candidate
    raise VerifyError(f"Composer PHAR/PHP script not found for {php}.")


def run(command: list[str], cwd: Path, env: dict[str, str]) -> None:
    print("$ " + " ".join(command))
    try:
        subprocess.run(command, cwd=cwd, env=env, check=True)
    except subprocess.CalledProcessError as error:
        raise VerifyError(f"Command failed ({error.returncode}): {' '.join(command)}") from error
    except OSError as error:
        raise VerifyError(f"Could not start {' '.join(command)}: {error}") from error


def extract(archive: Path, destination: Path) -> Path:
    with zipfile.ZipFile(archive) as package:
        prefix = f"{PREFIX}/"
        members = package.infolist()
        if not any(item.filename == f"{prefix}composer.json" for item in members):
            raise VerifyError(f"ZIP must contain {prefix}composer.json.")
        for item in members:
            path = PurePosixPath(item.filename)
            mode = (item.external_attr >> 16) & 0o170000
            if not item.filename.startswith(prefix) or path.is_absolute() or ".." in path.parts or mode == stat.S_IFLNK:
                raise VerifyError(f"Unsafe ZIP member: {item.filename}")
        package.extractall(destination)
    project = destination / PREFIX
    if not (project / "composer.json").is_file():
        raise VerifyError("ZIP did not extract a package project.")
    return project


def copy_assets(project: Path, source: Path) -> None:
    if not source.is_dir():
        raise VerifyError(f"Missing staged assets: {source}")
    target = project / ".work/tinyasr-assets"
    target.mkdir(parents=True, exist_ok=True)
    models = json.loads((project / "resources/models.json").read_text())["models"]
    for name in {"tinyasr.wasm"} | {b[key]["file"] for b in models.values() for key in ("model", "vad", "lid") if key in b}:
        item = source / name
        if not item.is_file():
            raise VerifyError(f"Missing staged asset: {item}")
        shutil.copy2(item, target / name)


def select(project: Path, constraints: tuple[str, str, str, str]) -> None:
    path = project / "composer.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    illuminate, filament, livewire, testbench = constraints
    data["require"].update({"illuminate/support": illuminate, "filament/filament": filament, "livewire/livewire": livewire})
    data["require-dev"]["orchestra/testbench"] = testbench
    path.write_text(json.dumps(data, indent=4, ensure_ascii=False) + "\n", encoding="utf-8")


def verify_entry(source: Path, root: Path, entry: tuple[str, ...], tools: dict[str, Path], env: dict[str, str], assets: Path) -> None:
    label, version, illuminate, filament, livewire, testbench = entry
    project = root / label / PREFIX
    project.parent.mkdir(parents=True)
    shutil.copytree(source, project)
    copy_assets(project, assets)
    php, node, composer = tools[version], tools["node"], tools["composer"]
    composer_cmd = [str(php), str(composer)]
    print(f"\n=== {label} (PHP {version}) ===")
    run([str(node), str(project / "scripts/prepare-models.mjs")], project, env)
    run(composer_cmd + ["validate", "--strict", "--no-interaction"], project, env)
    select(project, (illuminate, filament, livewire, testbench))
    run(composer_cmd + ["update", "--with-all-dependencies", "--no-interaction", "--prefer-dist", "--no-progress"], project, env)
    run(composer_cmd + ["audit", "--no-interaction"], project, env)
    run([str(php), str(project / "vendor/bin/pint"), "--test", "src", "config", "tests"], project, env)
    run([str(php), str(project / "vendor/bin/phpstan"), "analyse", "--memory-limit=512M"], project, env)
    run([str(php), str(project / "vendor/bin/pest"), "--colors=always"], project, env)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--matrix", action="store_true", help="Compatibility flag for Composer scripts.")
    parser.add_argument("archive", type=Path, help="Release ZIP with a filament-voice-input/ prefix.")
    args, root = parser.parse_args(), Path.cwd()
    archive = (root / args.archive).resolve() if not args.archive.is_absolute() else args.archive.resolve()
    work, assets = root / ".work", root / ".work/tinyasr-assets"
    try:
        if not archive.is_file() or not work.is_dir():
            raise VerifyError(f"Release ZIP/work directory missing: {archive}, {work}")
        # Flock's Composer shim exports its own PHP version's ini and
        # extensions. A second PHP binary cannot load those native modules.
        # Limit cleanup to this matrix subprocess and Flock-managed settings.
        flock = Path.home() / "Library/Application Support/Flock/php"
        for key in ("PHPRC", "PHP_INI_SCAN_DIR", "PHP_BINARY"):
            if os.environ.get(key, "").startswith(str(flock) + os.sep):
                del os.environ[key]
        php83, php84 = php_for("8.3"), php_for("8.4")
        tools = {"8.3": php83, "8.4": php84, "node": node_for(), "composer": composer_for(php83)}
        env = os.environ.copy()
        for name in ("COMPOSER", "COMPOSER_VENDOR_DIR", "COMPOSER_BIN_DIR"):
            env.pop(name, None)
        with tempfile.TemporaryDirectory(prefix="verify-matrix-", dir=work) as temporary:
            temporary_root = Path(temporary)
            source = extract(archive, temporary_root / "archive")
            for entry in MATRIX:
                verify_entry(source, temporary_root / "matrix", entry, tools, env, assets)
        print("\nPHP matrix passed; temporary trees were removed.")
        return 0
    except (VerifyError, OSError, zipfile.BadZipFile, json.JSONDecodeError) as error:
        print(f"\nPHP matrix failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
