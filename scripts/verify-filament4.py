#!/usr/bin/env python3
"""Verify the extracted package as a Laravel 12 / Filament 4 consumer."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path


class VerificationError(RuntimeError):
    pass


def resolve(value: str) -> Path:
    path = Path(value).expanduser()
    return path if path.is_absolute() else Path(shutil.which(value) or value)


def run(command: list[str], cwd: Path, env: dict[str, str] | None = None) -> None:
    print("$ " + " ".join(command), flush=True)
    try:
        subprocess.run(command, cwd=cwd, env=env, check=True)
    except subprocess.CalledProcessError as error:
        raise VerificationError(f"Command failed ({error.returncode}): {' '.join(command)}") from error
    except OSError as error:
        raise VerificationError(f"Could not start {' '.join(command)}: {error}") from error


def find_php84() -> Path:
    explicit = os.environ.get("PHP84_BIN")
    candidates = [resolve(explicit)] if explicit else []
    if not explicit:
        for name in ("php8.4", "php84", "php"):
            if found := shutil.which(name):
                candidates.append(Path(found))
        candidates.append(Path.home() / "Library/Application Support/Flock/php/8.4/bin/php")

    for candidate in candidates:
        if not candidate.is_file() or not os.access(candidate, os.X_OK):
            continue
        try:
            result = subprocess.run(
                [str(candidate), "-r", "echo PHP_MAJOR_VERSION.'.'.PHP_MINOR_VERSION;"],
                capture_output=True,
                text=True,
                check=False,
                timeout=20,
            )
        except OSError:
            continue
        if result.returncode == 0 and result.stdout.strip() == "8.4":
            return candidate
        if explicit and result.stdout.strip():
            raise VerificationError(f"PHP84_BIN reports PHP {result.stdout.strip()}, not PHP 8.4.")

    raise VerificationError("No PHP 8.4 binary found via PHP84_BIN, PATH, or Flock.")


def find_composer(php: Path) -> Path:
    candidates = [Path(shutil.which("composer"))] if shutil.which("composer") else []
    candidates.append(Path.home() / "Library/Application Support/Flock/tools/composer.phar")
    for candidate in candidates:
        if not candidate.is_file():
            continue
        if candidate.suffix != ".phar" and b"<?php" not in candidate.read_bytes()[:4096]:
            continue
        result = subprocess.run(
            [str(php), str(candidate), "--version"], capture_output=True, text=True, check=False
        )
        if result.returncode == 0 and "Composer" in result.stdout:
            return candidate
    raise VerificationError(f"Composer PHAR/PHP script not found for {php}.")


def ignore_demo(directory: str, names: list[str]) -> set[str]:
    path = Path(directory)
    ignored = {name for name in names if name in {"vendor", "composer.lock", ".env", ".phpunit.result.cache"}}
    if path.name == "demo":
        ignored.add("storage")
    if path.name == "public":
        ignored.add("build")
    if path.name == "bootstrap":
        ignored.update(name for name in names if name == "cache")
    return ignored


def copy_demo(source: Path, destination: Path) -> None:
    demo = source / "examples/demo"
    if not (demo / "composer.json").is_file():
        raise VerificationError(f"Source does not contain examples/demo: {source}")
    shutil.copytree(demo, destination, ignore=ignore_demo)
    shutil.copyfile(destination / ".env.example", destination / ".env")


def patch_demo_composer(demo: Path, source: Path) -> None:
    path = demo / "composer.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["require"].update(
        {
            "php": "^8.4",
            "laravel/framework": "^12.0",
            "filament/filament": "^4.0",
            "livewire/livewire": "^3.6",
            "jodeveloper/filament-voice-input": "dev-main",
        }
    )
    data["repositories"] = [
        {"type": "path", "url": str(source), "options": {"symlink": True}}
    ]
    path.write_text(json.dumps(data, indent=4, ensure_ascii=False) + "\n", encoding="utf-8")


def set_demo_url(demo: Path, url: str) -> None:
    env_file = demo / ".env"
    content = env_file.read_text(encoding="utf-8")
    content = content.replace("APP_URL=http://127.0.0.1:8000", f"APP_URL={url}")
    env_file.write_text(content, encoding="utf-8")


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_for_server(process: subprocess.Popen[bytes], url: str) -> None:
    for _ in range(100):
        if process.poll() is not None:
            raise VerificationError("The isolated Filament 4 demo server exited early.")
        try:
            with urllib.request.urlopen(url + "/voice-input", timeout=0.3) as response:
                if response.status < 500:
                    return
        except OSError:
            time.sleep(0.1)
    raise VerificationError("The isolated Filament 4 demo server did not become ready.")


def browser_workspace(source: Path, destination: Path) -> Path:
    destination.mkdir(parents=True, exist_ok=True)
    for name in ("playwright.config.ts", "package.json", "package-lock.json"):
        path = source / name
        if path.is_file():
            shutil.copy2(path, destination / name)
    shutil.copytree(source / "tests", destination / "tests")
    node_modules = source / "node_modules"
    if not node_modules.is_dir():
        raise VerificationError(f"Missing local Playwright dependencies: {node_modules}")
    (destination / "node_modules").symlink_to(node_modules, target_is_directory=True)
    (destination / ".work").mkdir()
    return destination


def browser_check(source: Path, demo: Path, php: Path, root: Path, env: dict[str, str]) -> None:
    browser = browser_workspace(source, root / "browser")
    port = free_port()
    url = f"http://127.0.0.1:{port}"
    set_demo_url(demo, url)
    router = demo / "vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"
    if not router.is_file():
        raise VerificationError(f"Laravel server router missing: {router}")

    log = (root / "server.log").open("wb")
    server = subprocess.Popen(
        [str(php), "-S", f"127.0.0.1:{port}", str(router)],
        cwd=demo / "public",
        env=env,
        stdout=log,
        stderr=subprocess.STDOUT,
    )
    try:
        wait_for_server(server, url)
        browser_env = {**env, "DEMO_URL": url, "CI": "1"}
        playwright = browser / "node_modules/.bin/playwright"
        run(
            [
                str(resolve(shutil.which("node") or "node")),
                str(playwright),
                "test",
                "tests/Browser/dictation.spec.ts",
                "--grep",
                "real TinyASR, local requests only",
            ],
            browser,
            browser_env,
        )
    finally:
        if server.poll() is None:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
        log.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Extracted package source containing examples/demo.")
    args = parser.parse_args()
    source = args.source.expanduser().resolve()
    if not source.is_dir():
        print(f"Source directory does not exist: {source}", file=sys.stderr)
        return 2

    try:
        php = find_php84()
        composer = find_composer(php)
        assets = source / ".work/tinyasr-assets"
        if not assets.is_dir():
            raise VerificationError(f"Missing staged model assets: {assets}")

        env = os.environ.copy()
        for name in ("COMPOSER", "COMPOSER_VENDOR_DIR", "COMPOSER_BIN_DIR"):
            env.pop(name, None)
        with tempfile.TemporaryDirectory(prefix="verify-filament4-", dir=source / ".work") as temporary:
            root = Path(temporary)
            demo = root / "demo"
            copy_demo(source, demo)
            patch_demo_composer(demo, source)
            run([str(php), str(composer), "validate", "--strict", "--no-check-lock"], demo, env)
            run(
                [
                    str(php),
                    str(composer),
                    "update",
                    "--with-all-dependencies",
                    "--no-interaction",
                    "--prefer-dist",
                    "--no-progress",
                ],
                demo,
                env,
            )
            run([str(php), str(composer), "audit", "--no-interaction"], demo, env)
            run([str(php), str(demo / "artisan"), "package:discover", "--no-interaction"], demo, env)
            run([str(php), str(demo / "artisan"), "filament:assets"], demo, env)
            run(
                [
                    str(php),
                    str(demo / "artisan"),
                    "voice-input:install",
                    "--language=ar",
                    "--language=en",
                    f"--model-path={assets}",
                    "--no-interaction",
                ],
                demo,
                env,
            )
            run([str(php), str(demo / "artisan"), "voice-input:verify"], demo, env)
            run([str(php), str(demo / "artisan"), "voice-input:doctor"], demo, env)
            run([str(demo / "vendor/bin/phpunit"), "-c", "phpunit.xml.dist"], demo, env)
            browser_check(source, demo, php, root, env)
        print("\nFilament 4 consumer verification passed; temporary host and browser trees were removed.")
        return 0
    except (VerificationError, OSError, subprocess.CalledProcessError, json.JSONDecodeError) as error:
        print(f"\nFilament 4 consumer verification failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
