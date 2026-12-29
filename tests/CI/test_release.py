"""Regression tests for the private release checks. Run with unittest discovery."""
import sys
import tempfile
import unittest
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import package
import verify
import verify_host


class ReleaseChecks(unittest.TestCase):
    def test_host_requires_intact_versioned_archives_with_safe_paths(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            archive = root / "filament-voice-input-0.1.0-rc.3.zip"
            for entry in ("../escape", "filament-voice-input/../escape", "/escape",
                          "other/composer.json", "filament-voice-input/composer.json"):
                with ZipFile(archive, "w") as package_zip:
                    package_zip.writestr(entry, "{}")
                checksum = archive.with_suffix(".zip.sha256")
                checksum.write_text("0" * 64)
                with self.assertRaisesRegex(ValueError, "checksum"):
                    verify_host.unpack(archive, root)
                checksum.write_text(sha256(archive.read_bytes()).hexdigest())
                if entry == "filament-voice-input/composer.json":
                    version, folder = verify_host.unpack(archive, root)
                    self.assertEqual(version, "0.1.0-rc.3")
                    self.assertEqual((folder / "composer.json").read_text(), "{}")
                else:
                    with self.assertRaisesRegex(ValueError, "entry"):
                        verify_host.unpack(archive, root)

    def test_rejects_local_artifacts_even_if_tracked(self):
        for name in ("composer.lock", ".idea/modules.xml", ".env", "auth.json", "demo/private.key",
                     "app/.env.production", "models/ar.tzf.gz", "storage/foo.sqlite",
                     "node_modules/pkg/package.json", "vendor/pkg/meta", "dist/symlink"):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                file = root / name
                file.parent.mkdir(parents=True, exist_ok=True)
                if name.endswith("symlink"):
                    file.symlink_to(__file__)
                else:
                    file.touch()
                with patch.object(package, "ROOT", root), patch.object(
                    package.subprocess, "check_output", return_value=name.encode() + b"\0"
                ), self.assertRaises(ValueError):
                    list(package.source_files())

    def test_detects_changed_missing_and_extra_outputs(self):
        with tempfile.TemporaryDirectory() as temp:
            before, after = (Path(temp) / name for name in ("before", "after"))
            for folder in (before, after):
                folder.mkdir()
                (folder / "file.js").write_bytes(b"a")
            verify.check_outputs(before, after)
            target = after / "file.js"
            target.write_bytes(b"b")
            with self.assertRaisesRegex(ValueError, "file.js"):
                verify.check_outputs(before, after)
            target.unlink()
            with self.assertRaisesRegex(ValueError, "file.js"):
                verify.check_outputs(before, after)
            with self.assertRaisesRegex(ValueError, "file.js"):
                verify.check_outputs(after, before)

    def test_smoke_requires_a_correct_transcript(self):
        verify.check_transcript('{"transcript": "الميس."}')
        verify.check_transcript('{"transcript": "Available."}', "en")
        with self.assertRaises(ValueError):
            verify.check_transcript('{"transcript": "الميس."}', "en")
        for text in ('{"transcript":""}', '{"transcript":"unrelated"}', '{}'):
            with self.assertRaises(ValueError):
                verify.check_transcript(text)
