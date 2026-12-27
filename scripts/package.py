"""Build a local source archive with reproducible ordering, paths and timestamps."""
from hashlib import sha256
from pathlib import Path, PurePosixPath
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "release"
ZIP = OUT / "filament-voice-input-0.1.0-rc.1.zip"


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
        forbidden = {"vendor", "node_modules", ".work", ".git", "release", "test-results", ".env"}
        if (forbidden.intersection(path.parts)
                or path.suffix in {".key", ".log", ".sqlite", ".pem"}
                or name.endswith((".tzf.gz", ".onnx.gz"))
                or (path.name.startswith(".env") and path.name != ".env.example")
                or path.name == "auth.json"):
            raise ValueError(f"Check distribution exclusions for {name}")
        yield path, source


def main():
    OUT.mkdir(exist_ok=True)
    with ZipFile(ZIP, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for path, source in source_files():
            info = ZipInfo(f"filament-voice-input/{path}", (2026, 12, 27, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if source.stat().st_mode & 0o111 else 0o100644) << 16
            archive.writestr(info, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(ZIP) as archive:
        bad_file = archive.testzip()
        if bad_file:
            raise ValueError(f"CRC mismatch for {bad_file}")
        print(f"Checked {len(archive.namelist())} files")
    checksum = sha256(ZIP.read_bytes()).hexdigest()
    ZIP.with_suffix(".zip.sha256").write_text(f"{checksum}  {ZIP.name}\n")
    print(f"{ZIP} {checksum}")


if __name__ == "__main__":
    main()
