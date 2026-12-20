"""Offline tests for the instruction checker; never run application services."""

from pathlib import Path
import tempfile
import unittest

import verify_skill_system as verifier


class SkillVerificationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="gokeya-skill-test-")
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        for skill_id in verifier.PROJECT_SKILLS:
            self.write(
                f".opencode/skills/{skill_id}/SKILL.md",
                f"---\nname: {skill_id}\ndescription: Focused project guidance.\n---\n\n# Guide\n",
            )
        for document in verifier.REQUIRED_DOCUMENTS:
            self.write(document, "# Verification fixture\n")
        self.write("AGENTS.md", "\n".join(verifier.POLICY_MARKERS))

    def write(self, relative_path, text):
        target = self.root / relative_path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
        return target

    def check(self):
        return verifier.verify(self.root)

    def test_complete_instruction_fixture_passes(self):
        result = self.check()
        self.assertEqual(result["status"], "PASS")
        self.assertEqual(result["projectSkillCount"], 5)
        self.assertEqual(result["errors"], [])

    def test_each_required_skill_is_checked(self):
        for skill_id in verifier.PROJECT_SKILLS:
            with self.subTest(skill=skill_id):
                target = self.root / f".opencode/skills/{skill_id}/SKILL.md"
                original = target.read_text()
                target.unlink()
                self.assertEqual(self.check()["status"], "FAIL")
                target.write_text(original)

    def test_missing_or_empty_metadata_fails(self):
        target = self.root / f".opencode/skills/{verifier.PROJECT_SKILLS[0]}/SKILL.md"
        for text in ("# No header\n", "---\nname: a\n---\n", "---\nname: a\ndescription: ''\n---\n"):
            with self.subTest(text=text):
                target.write_text(text)
                self.assertEqual(self.check()["status"], "FAIL")

    def test_wrong_skill_name_fails(self):
        target = self.root / f".opencode/skills/{verifier.PROJECT_SKILLS[0]}/SKILL.md"
        target.write_text("---\nname: different-id\ndescription: Guide\n---\n")
        self.assertEqual(self.check()["status"], "FAIL")

    def test_each_required_document_is_checked(self):
        for document in verifier.REQUIRED_DOCUMENTS:
            with self.subTest(document=document):
                target = self.root / document
                target.unlink()
                self.assertEqual(self.check()["status"], "FAIL")
                target.write_text("# Restored fixture\n")

    def test_broken_local_link_fails(self):
        self.write("docs/engineering/SKILL_AUDIT.md", "[Missing](not-present.md#section)\n")
        self.assertEqual(self.check()["status"], "FAIL")

    def test_existing_relative_link_with_fragment_passes(self):
        self.write("docs/engineering/SKILL_AUDIT.md", "[Stack](STACK.md#versions)\n")
        self.assertEqual(self.check()["status"], "PASS")

    def test_external_links_are_not_fetched(self):
        self.write("docs/engineering/SKILL_AUDIT.md", "[External](https://invalid.example/not-fetched)\n")
        self.assertEqual(self.check()["status"], "PASS")

    def test_link_outside_project_fails_even_when_target_exists(self):
        self.write("docs/engineering/SKILL_AUDIT.md", "[Outside](../../../)\n")
        result = self.check()
        self.assertEqual(result["status"], "FAIL")
        self.assertTrue(any("outside project" in error for error in result["errors"]))

    def test_missing_policy_marker_fails(self):
        self.write("AGENTS.md", "\n".join(verifier.POLICY_MARKERS[1:]))
        self.assertEqual(self.check()["status"], "FAIL")

    def test_example_links_inside_code_fences_are_ignored(self):
        self.write("docs/engineering/SKILL_AUDIT.md", "```md\n[Example](not-real.md)\n```\n")
        self.assertEqual(self.check()["status"], "PASS")

    def test_verification_does_not_modify_files(self):
        before = {str(p.relative_to(self.root)): p.read_bytes() for p in self.root.rglob("*") if p.is_file()}
        self.check()
        after = {str(p.relative_to(self.root)): p.read_bytes() for p in self.root.rglob("*") if p.is_file()}
        self.assertEqual(before, after)

    def test_empty_project_fails(self):
        with tempfile.TemporaryDirectory(prefix="gokeya-empty-skill-test-") as empty:
            self.assertEqual(verifier.verify(Path(empty))["status"], "FAIL")


if __name__ == "__main__":
    unittest.main(verbosity=2)
