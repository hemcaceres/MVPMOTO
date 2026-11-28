"""Regressions for clean promotion and preservation; no remote writes."""

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from check_distribution import SOURCE, check
from prepare_distribution import prepare


def hashes(root):
    return {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in root.rglob("*") if p.is_file()}


class DistributionTests(unittest.TestCase):
    def setUp(self):
        base = SOURCE / ".harness-test-distribution-unit"
        base.mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=base)
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name) / "main"
        prepare(self.root)

    def test_empty_catalog_and_reusable_sources(self):
        self.assertEqual(check(self.root)["catalog"], "empty")
        self.assertEqual(list((self.root / "specs").iterdir()), [self.root / "specs/index.md"])
        for name in (".agents/skills/sdd/SKILL.md", ".harness/prompts.md"):
            self.assertEqual((self.root / name).read_bytes(), (SOURCE / name).read_bytes())

    def test_existing_destination_is_never_overwritten(self):
        (self.root / "user.txt").write_text("preserve", encoding="utf-8")
        before = hashes(self.root)
        with self.assertRaises(FileExistsError):
            prepare(self.root)
        self.assertEqual(hashes(self.root), before)

    def test_reject_internal_feature(self):
        feature = self.root / "specs/SDD-002"
        feature.mkdir()
        (feature / "spec.md").write_text("old development", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Unexpected directory"):
            check(self.root)

    def test_reject_history_moved_elsewhere(self):
        history = self.root / ".history"
        history.mkdir()
        (history / "evidence.md").write_text("old development", encoding="utf-8")
        with self.assertRaises(ValueError):
            check(self.root)

    def test_reject_inherited_catalog(self):
        path = self.root / "specs/index.md"
        path.write_text(path.read_text(encoding="utf-8") + "\n| SDD-003 | old feature |\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Non-neutral"):
            check(self.root)

    def test_reject_feature_even_if_neutral_template_was_also_changed(self):
        for name in ("specs/index.md", ".harness/templates/catalog.md"):
            path = self.root / name
            path.write_text(path.read_text(encoding="utf-8") + "\n| DEMO-001 | inherited |\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "contains features"):
            check(self.root)

    def test_reject_inherited_decision(self):
        path = self.root / "docs/decisions.md"
        path.write_text(path.read_text(encoding="utf-8") + "\n## DEC-001 — previous decision\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Non-neutral"):
            check(self.root)

    def test_reject_inherited_project_context(self):
        (self.root / "docs/project.md").write_text(
            "# Producto anterior\nMVP aprobado: conservar sus clientes y proveedor.\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Non-neutral initial document: docs/project.md"):
            check(self.root)

    def test_prepare_uses_neutral_context_if_development_is_configured(self):
        import shutil
        development = Path(self.temporary.name) / "development"
        shutil.copytree(self.root, development)
        (development / "docs/project.md").write_text(
            "# Producto anterior\nMVP aprobado: conservar sus clientes y proveedor.\n", encoding="utf-8")
        promoted = Path(self.temporary.name) / "promoted"
        prepare(promoted, source=development)
        self.assertEqual((promoted / "docs/project.md").read_bytes(),
                         (SOURCE / ".harness/templates/project.md").read_bytes())
        self.assertNotEqual((promoted / "docs/project.md").read_bytes(),
                            (development / "docs/project.md").read_bytes())

    def test_reject_missing_reusable_file(self):
        (self.root / ".harness/tests/validate_structure.py").unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            check(self.root)

    def test_reject_harness_guide_as_product_readme(self):
        guide = (self.root / ".harness/README.md").read_bytes()
        (self.root / "README.md").write_bytes(guide)
        with self.assertRaisesRegex(ValueError, "Non-neutral initial document: README.md"):
            check(self.root)

    def test_reject_broken_active_link(self):
        for name in ("README.md", ".harness/templates/readme.md"):
            path = self.root / name
            path.write_text(path.read_text(encoding="utf-8") + "\n[missing](missing.md)\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Broken local link"):
            check(self.root)

    def test_reject_manifest_copying_internal_history(self):
        path = self.root / ".harness/distribution.json"
        manifest = json.loads(path.read_text(encoding="utf-8"))
        manifest["files"][".harness/history.md"] = "specs/SDD-003/spec.md"
        path.write_text(json.dumps(manifest), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Development history"):
            check(self.root)


if __name__ == "__main__":
    unittest.main()
