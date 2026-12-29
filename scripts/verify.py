"""Run local CI against a fresh source ZIP. No push, tag, or remote CI."""
import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zipfile import ZipFile

from package import ROOT, ZIP, build_archive

WORK = ROOT / ".work"
MODELS = WORK / "tinyasr-assets"
SOURCE_SHA = "321034d3e75f1386c07bc94db9fdb506514820cc23d83467b587806708b94336"
FIXTURES = {
    "ar": ("tests/Fixtures/audio/arabic_cc0_almais_16khz.wav", "الميس"),
    "en": ("tests/Fixtures/audio/english_cc0_available_16khz.wav", "available"),
}


def run(*args, cwd=ROOT, capture=False, **env):
    command = list(map(str, args))
    print("\n›", " ".join(command), flush=True)
    return subprocess.run(command, cwd=cwd, check=True, text=True, stdout=subprocess.PIPE if capture else None,
                          env={**os.environ, **env}).stdout


def check_outputs(before, after):
    def digests(folder):
        return {p.relative_to(folder): hashlib.sha256(p.read_bytes()).digest()
                for p in folder.rglob("*") if p.is_file()}

    left, right = digests(before), digests(after)
    changes = sorted(str(p) for p in left.keys() | right.keys() if left.get(p) != right.get(p))
    if changes:
        raise ValueError(f"Stale {after.name}: {', '.join(changes)}. Run npm run build and npm run types.")


def check_transcript(output, language="ar"):
    if json.loads(output).get("transcript", "").strip().rstrip(".!").casefold() != FIXTURES[language][1]:
        raise ValueError(f"WASM failed to recognize the {language} CC0 fixture.")


def smoke(source, assets):
    for language, (fixture, _) in FIXTURES.items():
        output = run("node", "--experimental-strip-types", "scripts/run-tinyasr.mjs", fixture,
                     cwd=source, capture=True, TINYASR_ASSET_DIR=str(assets), TINYASR_LANGUAGE=language)
        check_transcript(output, language)
        print(f"WASM smoke passed ({language})", flush=True)


def rebuild_wasm_variant(source, assets, variant, shipped_name):
    prefix = "relaxed-" if variant == "relaxed" else ""
    environment = {"TINYASR_WASM_VARIANT": variant} if variant else {}
    for name in (f"{prefix}build-1", f"{prefix}build-2"):
        run("bash", "scripts/build-wasm.sh", cwd=source, TINYASR_BUILD_DIR=f".work/{name}", **environment)
    first = source / f".work/{prefix}build-1/tinyasr.wasm"
    second = source / f".work/{prefix}build-2/tinyasr.wasm"
    if first.read_bytes() != second.read_bytes():
        raise ValueError(f"Independent {variant or 'standard'} WASM rebuilds differ.")
    if variant == "relaxed":
        shipped = source / "dist" / shipped_name
        if first.read_bytes() != shipped.read_bytes():
            raise ValueError("Relaxed WASM rebuild does not match dist/tinyasr-relaxed.wasm.")
    for model in assets.glob("*.gz"):
        shutil.copyfile(model, first.parent / model.name)
    smoke(source, first.parent)


def rebuild_wasm(source, assets):
    rebuild_wasm_variant(source, assets, "standard", "tinyasr.wasm")
    rebuild_wasm_variant(source, assets, "relaxed", "tinyasr-relaxed.wasm")


def dependencies(folder):
    run("composer", "validate", "--strict", cwd=folder)
    run("composer", "install", "--prefer-dist", "--no-interaction", "--no-progress", "--quiet", cwd=folder)
    run("composer", "audit", "--locked", "--format=summary", cwd=folder)


def browser_engines(source, demo, port):
    """Run the extra engine checks against a disposable loopback demo."""
    run("node_modules/.bin/playwright", "install", "firefox", "webkit", cwd=source)
    router = demo / "vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"
    host = "127.0.0.1"
    endpoint = f"{host}:{port}"
    env = {"DEMO_URL": f"http://{endpoint}"}
    if sys.platform == "darwin":
        # Keep Firefox app data isolated from the user's macOS profile.
        # macOS can protect Firefox-created Downloads folders from recursive
        # removal. Keep the test home outside disposable build trees.
        home = WORK / "firefox-test-home"
        home.mkdir(mode=0o700, exist_ok=True)
        env["VOICE_FIREFOX_HOME"] = str(home)
    with subprocess.Popen(["php", "-S", endpoint, str(router)], cwd=demo / "public",
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as server:
        try:
            for _ in range(100):
                if server.poll() is not None:
                    raise ValueError("The isolated demo server exited before browser checks.")
                try:
                    with socket.create_connection((host, int(port)), timeout=0.25):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                raise ValueError("The isolated demo server did not start.")
            run("node", "scripts/test-browser-engines.mjs", "chromium", "webkit", "firefox", cwd=source, **env)
            run("node", "scripts/test-mobile.mjs", cwd=source, **env)
        finally:
            server.terminate()


def verify(temp, options):
    archive = temp / ZIP.name
    build_archive(archive)
    with ZipFile(archive) as package:
        package.extractall(temp)
    source = temp / "filament-voice-input"
    for name in ("LICENSE", "THIRD_PARTY_NOTICES.md", "licenses/SILERO-VAD-MIT.txt",
                 "examples/demo/public/arabic/OFL.txt"):
        if not (source / name).stat().st_size:
            raise ValueError(f"Empty notice: {name}")
    if hashlib.sha256((source / "third_party/tinyasr-source.tar.gz").read_bytes()).hexdigest() != SOURCE_SHA:
        raise ValueError("TinyASR source archive checksum mismatch.")

    def step(*args, **env):
        run(*args, cwd=source, **env)

    step(sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests/CI")
    step("node", "scripts/prepare-models.mjs", MODELS, "--languages=ar,en")
    assets = source / ".work/tinyasr-assets"
    assets.mkdir(parents=True)
    models = json.loads((source / "resources/models.json").read_text())["models"]
    for name in {"tinyasr.wasm"} | {b[key]["file"] for b in models.values() for key in ("model", "vad", "lid") if key in b}:
        shutil.copyfile(MODELS / name, assets / name)

    dependencies(source)
    step("npm", "ci", "--no-audit", "--no-fund")
    step("npm", "audit")
    step("vendor/bin/pint", "--test", "src", "config", "resources/lang", "tests")
    step("vendor/bin/phpstan", "analyse", "--memory-limit=512M", "--no-progress")
    step("npm", "run", "typecheck")
    step("npm", "run", "lint")
    step("vendor/bin/pest", "--compact")
    step("npm", "test")

    # Rebuild in a clean directory so orphaned or missing output files also fail.
    for name in ("dist", "types"):
        (source / name).rename(temp / name)
    (source / "dist").mkdir()
    shutil.copyfile(temp / "dist/tinyasr.wasm", source / "dist/tinyasr.wasm")
    shutil.copyfile(temp / "dist/tinyasr-relaxed.wasm", source / "dist/tinyasr-relaxed.wasm")
    step("npm", "run", "build")
    step("npm", "run", "types")
    for name in ("dist", "types"):
        check_outputs(temp / name, source / name)
    step("npm", "run", "verify", "--", assets)
    smoke(source, assets)
    demo = source / "examples/demo"
    dependencies(demo)
    run("php", "artisan", "package:discover", "--quiet", cwd=demo)
    run("php", "artisan", "filament:assets", "--quiet", cwd=demo)
    run("php", "artisan", "voice-input:install", "--language=ar", "--language=en",
        f"--model-path={assets}", "--no-interaction", cwd=demo)
    run("php", "artisan", "voice-input:verify", "en", cwd=demo)
    run("php", "artisan", "voice-input:verify", cwd=demo)
    run("php", "artisan", "voice-input:doctor", cwd=demo)
    run("vendor/bin/phpunit", "-c", "phpunit.xml.dist", cwd=demo)

    step("node_modules/.bin/playwright", "install", "chromium")
    def hosts():
        prior = ["--upgrade-from", options.upgrade_from] if options.upgrade_from else []
        run(sys.executable, "-B", source / "scripts/verify_host.py", archive, "--models", assets, *prior)
        run(sys.executable, "-B", source / "scripts/verify-filament4.py", source)

    # These checks write to independent temporary directories. Finish them
    # before timing browser workloads, even when running in parallel.
    with ThreadPoolExecutor(max_workers=3 if options.parallel else 1) as pool:
        jobs = []
        if options.wasm or options.full:
            jobs.append(pool.submit(rebuild_wasm, source, assets))
        if options.matrix or options.full:
            jobs.append(pool.submit(run, sys.executable, "-B", source / "scripts/verify-matrix.py", archive))
        if options.host or options.upgrade_from or options.full:
            jobs.append(pool.submit(hosts))
        for job in jobs:
            job.result()

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    if options.engines or options.full:
        browser_engines(source, demo, port)
    browser_args = ["--", "--workers=3"] if options.parallel else []
    step("npm", "run", "browser", *browser_args, VOICE_DEMO_PORT=port)
    stress = options.stress or options.full
    # Keep consecutive recordings in a single browser. The three-minute test
    # uses a separate worker so its microphone and page cannot affect the loop.
    extra = ["--", "--fully-parallel", "--workers=2"] if stress else []
    step("npm", "run", "stress", *extra, VOICE_DEMO_PORT=port,
         VOICE_STRESS_CYCLES="100" if stress else "5", VOICE_STRESS_LONG="1" if stress else "0")

    # Leave only the verified source archive and checksum. Never publish them.
    ZIP.parent.mkdir(exist_ok=True)
    for file in (archive, archive.with_suffix(".zip.sha256")):
        os.replace(file, ZIP.parent / file.name)
    print(f"\nLocal CI passed. Verified {ZIP}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true", help="100 cycles and a real 180-second recording")
    parser.add_argument("--matrix", action="store_true", help="resolve all three PHP dependency combinations")
    parser.add_argument("--engines", action="store_true", help="WebKit, Firefox and Chromium CSP smoke checks")
    parser.add_argument("--wasm", action="store_true", help="rebuild with pinned Rust twice and test the rebuild")
    parser.add_argument("--host", action="store_true", help="disposable Filament 4 and 5 host checks")
    parser.add_argument("--upgrade-from", type=Path, metavar="ZIP",
                        help="include host checks and exercise upgrade, rollback and re-upgrade from a trusted local ZIP")
    parser.add_argument("--full", action="store_true", help="all extended checks")
    parser.add_argument("--parallel", action="store_true",
                        help="overlap isolated build, host and matrix checks, then run Chromium with three workers")
    options = parser.parse_args()
    os.environ.update(CI="1", COMPOSER_ROOT_VERSION="dev-main")
    for key in ("DEMO_URL", "VOICE_SCREENSHOTS", "TINYASR_SOURCE_DIR", "TINYASR_WASM_OUTPUT", "TINYASR_WASM_VARIANT",
                "TINYASR_RUST_TOOLCHAIN", "TINYASR_ASSET_DIR", "TINYASR_LANGUAGE", "TINYASR_LANGUAGES", "VOICE_STRESS_RECORD_MS",
                "VOICE_STRESS_MAX_SECONDS", "VOICE_STRESS_SAMPLE_EVERY"):
        os.environ.pop(key, None)
    WORK.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=WORK, prefix="verify-") as temp:
        try:
            verify(Path(temp), options)
        except subprocess.CalledProcessError:
            reports = Path(temp) / "filament-voice-input/test-results"
            if reports.is_dir():
                dest = WORK / (Path(temp).name + "-results")
                reports.rename(dest)
                print(f"Playwright evidence: {dest}", file=sys.stderr)
            raise


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"Local CI failed: {error}")
