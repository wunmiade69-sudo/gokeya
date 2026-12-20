"""Isolated offline tests for the generator. Generation writes temp files only;
no SQL, Auth, HTTP, browser or subprocess operation is performed or simulated."""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from delivery_journey_fixture import EXPECTED, generate

FILES = ("fixture.json", "setup.sql", "detach.sql", "cleanup.sql",
         "expiry-prerequisite.sql", "dependencies.json")


class GeneratorTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="gokeya-fixture-test-"))

    def tearDown(self):
        for child in self.root.iterdir():
            if child.is_symlink():
                child.unlink()
            elif child.is_dir():
                for artifact in child.iterdir():
                    artifact.chmod(0o600)
                    artifact.unlink()
                child.rmdir()
            else:
                child.chmod(0o600)
                child.unlink()
        self.root.rmdir()

    def new_dir(self, name="run-a"):
        return self.root / name

    def test_bounded_inventory_and_private_artifacts(self):
        target = self.new_dir()
        generate(target)
        self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o700)
        self.assertEqual(sorted(p.name for p in target.iterdir()), sorted(FILES))
        for name in FILES:
            self.assertEqual(stat.S_IMODE((target / name).stat().st_mode), 0o600)
        manifest = json.loads((target / "fixture.json").read_text())
        self.assertEqual(manifest["projectUrl"], EXPECTED)
        self.assertTrue(manifest["syntheticEvidenceOnly"])
        self.assertEqual(len(manifest["allActors"]), 8)
        self.assertEqual(len(manifest["actors"]), 5)
        self.assertEqual(len(manifest["orders"]), 6)
        self.assertEqual(len(manifest["ids"]), 36)
        self.assertEqual(len({a["id"] for a in manifest["allActors"].values()}), 8)
        self.assertEqual(manifest["caps"], {"identities": 8, "stores": 2, "products": 2,
            "orders": 6, "suborders": 6, "assignmentsPerOrder": 1, "kycObjects": 3, "gpsSamples": 100})
        self.assertCountEqual([o["scenario"] for o in manifest["orders"]],
            ["successful_delivery", "competing_assignment_a", "competing_assignment_b",
             "code_regeneration", "expiry_and_attempt_limit", "unrelated_owner_b"])
        self.assertEqual(len({o["suborder_id"] for o in manifest["orders"]}), 6)
        for order in manifest["orders"]:
            self.assertTrue(order["reference"].startswith("PAXI-JOURNEY-" + manifest["run"]))
        self.assertEqual(json.loads((target / "dependencies.json").read_text()), manifest["dependencies"])

    def test_legacy_alias_ownership_and_single_store(self):
        target = self.new_dir("aliases")
        generate(target)
        m = json.loads((target / "fixture.json").read_text())
        ids = m["ids"]
        self.assertEqual(ids["courier"], ids["courier_a"])
        self.assertEqual(ids["admin"], ids["reviewer"])
        self.assertEqual(ids["store"], ids["store_a"])
        self.assertEqual(ids["order"], ids["order_happy"])
        by_scenario = {o["scenario"]: o for o in m["orders"]}
        self.assertEqual(by_scenario["unrelated_owner_b"]["store_id"], ids["store_b"])
        self.assertEqual(by_scenario["unrelated_owner_b"]["customer_id"], ids["customer_b"])
        for o in m["orders"]:
            self.assertIn(o["store_id"], (ids["store_a"], ids["store_b"]))
            self.assertIn(o["customer_id"], (ids["customer_a"], ids["customer_b"]))

    def test_notifications_have_no_external_recipient(self):
        target = self.new_dir("notify")
        generate(target)
        manifest = json.loads((target / "fixture.json").read_text())
        self.assertEqual(manifest["notificationRecipients"]["customer_phone"], "")
        self.assertIsNone(manifest["notificationRecipients"]["customer_email"])
        self.assertFalse(manifest["notificationRecipients"]["externalDispatchExpected"])
        setup = (target / "setup.sql").read_text()
        self.assertIn("customer_phone,customer_email", setup)
        self.assertIn("'',null,'delivery'", setup)
        self.assertNotIn("'0000000000'", setup)

    def test_collision_guard_refuses_existing_directory_without_change(self):
        target = self.new_dir("collide")
        target.mkdir(mode=0o700)
        marker = target / "keep.txt"
        marker.write_text("untouched")
        with self.assertRaisesRegex(ValueError, "already exists"):
            generate(target)
        self.assertEqual(marker.read_text(), "untouched")

    def test_symlink_and_outside_tmp_directories_are_refused(self):
        with self.assertRaisesRegex(ValueError, "/tmp"):
            generate(Path("/nonexistent-root/outside-tmp-fixture"))
        link = self.root / "linked"
        real = self.new_dir("real")
        real.mkdir(mode=0o700)
        link.symlink_to(real, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "symlink"):
            generate(link)

    def test_generated_sql_has_guards_and_no_global_or_storage_metadata_delete(self):
        target = self.new_dir("sql")
        generate(target)
        setup = (target / "setup.sql").read_text()
        detach = (target / "detach.sql").read_text()
        cleanup = (target / "cleanup.sql").read_text()
        expiry = (target / "expiry-prerequisite.sql").read_text()
        self.assertIn("STOP: fixture identifiers already exist", setup)
        self.assertIn("STOP: fixture identity/run mismatch", detach)
        self.assertIn("STOP: fixture order ownership/notification mismatch", detach)
        self.assertIn("STOP: delete fixture bytes through Storage API first", cleanup)
        self.assertIn("STOP: unexpected audit scope", cleanup)
        self.assertIn("STOP: unexpected ping owner", cleanup)
        self.assertIn("raw_user_meta_data->>'delivery_journey_run'", cleanup)
        self.assertIn("SYNTHETIC isolated expiry prerequisite", expiry)
        self.assertIn("interval '1 second'", expiry)
        self.assertIn("No clock/threshold/RLS change", expiry)
        for sql in (setup, detach, cleanup, expiry):
            self.assertNotIn("delete from storage.objects", sql)
            self.assertNotIn(" cascade", sql.lower())
            self.assertNotIn("alter table", sql.lower())
            self.assertNotIn("pg_cron", sql.lower())
        self.assertNotIn("set expires_at", setup + detach + cleanup)

    def test_generator_source_never_executes_external_operations(self):
        source = Path(__file__).with_name("delivery_journey_fixture.py").read_text()
        for forbidden in ("subprocess", "os.system", "requests.", "psycopg", "fetch(", "CREATE EXTENSION"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
