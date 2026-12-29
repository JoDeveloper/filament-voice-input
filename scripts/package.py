"""Build a local source archive with reproducible ordering, paths and timestamps."""
from hashlib import sha256
from pathlib import Path, PurePosixPath
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "release"
ZIP = OUT / "filament-voice-input-0.6.0.zip"


def source_files():
    names = subprocess.check_output(
        ["git", "-c", "core.fsmonitor=false", "ls-files", "-z", "--cached",
         "--others", "--exclude-standard"], cwd=ROOT
    ).decode().split("\0")
    for name in sorted(set(names) - {""}):
        path = PurePosixPath(name)
        source = ROOT / name
        if not source.is_file() or source.is_symlink():
            raise ValueError(f"Expected regular source file: {name}")
        forbidden = {"vendor", "node_modules", ".work", ".git", "release", "test-results",
                     ".env", ".idea", ".vscode", "__pycache__", "playwright-report"}
        if (name == "composer.lock" or forbidden.intersection(path.parts)
                or path.suffix in {".key", ".log", ".sqlite", ".pem"}
                or name.endswith((".tzf.gz", ".onnx.gz", ".bin.gz"))
                or (path.name.startswith(".env") and path.name != ".env.example")
                or path.name in {"auth.json", ".npmrc", ".netrc"}):
            raise ValueError(f"Check distribution exclusions for {name}")
        yield path, source


def build_archive(output=ZIP):
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for path, source in source_files():
            info = ZipInfo(f"filament-voice-input/{path}", (2026, 12, 29, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if source.stat().st_mode & 0o111 else 0o100644) << 16
            archive.writestr(info, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as archive:
        bad_file = archive.testzip()
        if bad_file:
            raise ValueError(f"CRC mismatch for {bad_file}")
        print(f"Checked {len(archive.namelist())} files")
    checksum = sha256(output.read_bytes()).hexdigest()
    output.with_suffix(".zip.sha256").write_text(f"{checksum}  {output.name}\n")
    print(f"{output} {checksum}")


if __name__ == "__main__":
    build_archive()
