import importlib.util
import io
import json
import re
import shutil
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("build_skill_bundle", ROOT / "scripts" / "build_skill_bundle.py")
bundle = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bundle)
SKILL = ROOT / "skills" / "taken-exam-extraction"


class BuildSkillBundleTests(unittest.TestCase):
    def test_repository_catalog_and_zip_are_up_to_date(self):
        self.assertEqual(bundle.run(check=True), [], "rode python -I scripts/build_skill_bundle.py")

    def test_catalog_comes_from_java_enums(self):
        catalog = bundle.read_catalog()
        self.assertEqual(len(catalog["topics"]), 51)
        self.assertEqual([d["id"] for d in catalog["disciplines"]], [
            "portugues", "matematica-raciocinio", "informatica", "conhecimentos-administrativos",
            "conhecimentos-escolares"])
        self.assertEqual({r["id"] for r in catalog["roles"]}, {"assistente-administrativo", "secretario-de-escola"})
        topic = next(t for t in catalog["topics"] if t["id"] == "P07")
        self.assertEqual(topic, {"id": "P07", "disciplineId": "portugues", "title": "Concordância Verbal e Nominal"})
        java = (bundle.DOMAIN / "Topic.java").read_text(encoding="utf-8")
        self.assertEqual(len(re.findall(r"^\s+[A-Z]\d{2}\(", java, re.MULTILINE)), 51)

    def test_schema_enums_follow_the_catalog(self):
        catalog = json.loads((SKILL / "references" / "catalog.json").read_text(encoding="utf-8"))
        schema = json.loads((SKILL / "references" / "taken-exam-package.v1.schema.json").read_text(encoding="utf-8"))
        props = schema["properties"]
        self.assertEqual(props["exam"]["properties"]["canonicalRoleId"]["enum"], [r["id"] for r in catalog["roles"]])
        self.assertEqual(props["disciplines"]["items"]["properties"]["canonicalDisciplineId"]["enum"],
                         [d["id"] for d in catalog["disciplines"]])
        self.assertEqual(props["subjects"]["items"]["properties"]["canonicalTopicId"]["enum"],
                         [t["id"] for t in catalog["topics"]])

    def test_zip_mirrors_the_skill_folder_and_is_deterministic(self):
        data = bundle.BUNDLE.read_bytes()
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = {info.filename: archive.read(info) for info in archive.infolist()}
            self.assertTrue(all(info.date_time == bundle.FIXED_TIME for info in archive.infolist()))
        expected = {f"{bundle.ZIP_ROOT}/{name}": content for name, content in bundle.skill_files()}
        self.assertEqual(entries, expected)
        self.assertIn("taken-exam-extraction/SKILL.md", entries)
        self.assertEqual(bundle.build_zip(bundle.skill_files()), data)

    def test_zip_entries_follow_code_point_order_on_any_os(self):
        with zipfile.ZipFile(bundle.BUNDLE) as archive:
            names = archive.namelist()
        self.assertEqual(names, sorted(names), "entradas do zip fora da ordem por código")
        self.assertLess(names.index(f"{bundle.ZIP_ROOT}/SKILL.md"), names.index(f"{bundle.ZIP_ROOT}/examples/exam.json"))
        with tempfile.TemporaryDirectory() as temporary:
            skill = Path(temporary)
            for name in ("b.md", "A.md", "a/z.md", "Z.md", "B/c.md"):
                (skill / name).parent.mkdir(parents=True, exist_ok=True)
                (skill / name).write_bytes(name.encode())
            self.assertEqual([name for name, _ in bundle.skill_files(skill)],
                             ["A.md", "B/c.md", "Z.md", "a/z.md", "b.md"])

    def test_check_detects_divergence_and_rebuild_fixes_it(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            shutil.copytree(SKILL, root / "skills" / "taken-exam-extraction")
            shutil.copytree(bundle.DOMAIN, root / bundle.DOMAIN.relative_to(bundle.ROOT))
            (root / bundle.BUNDLE.relative_to(bundle.ROOT)).parent.mkdir(parents=True)
            shutil.copy(bundle.BUNDLE, root / bundle.BUNDLE.relative_to(bundle.ROOT))
            self.assertEqual(bundle.run(check=True, root=root), [])
            skill_md = root / "skills" / "taken-exam-extraction" / "SKILL.md"
            skill_md.write_text(skill_md.read_text(encoding="utf-8") + "\nmudança\n", encoding="utf-8")
            catalog = root / "skills" / "taken-exam-extraction" / "references" / "catalog.md"
            catalog.write_text("editado à mão\n", encoding="utf-8")
            stale = bundle.run(check=True, root=root)
            self.assertIn("frontend/public/downloads/taken-exam-extraction.zip", stale)
            self.assertIn("skills/taken-exam-extraction/references/catalog.md", stale)
            bundle.run(check=False, root=root)
            self.assertEqual(bundle.run(check=True, root=root), [])

    def test_skill_has_agent_skills_frontmatter_and_only_synthetic_examples(self):
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        match = re.match(r"^---\nname: ([a-z0-9-]+)\ndescription: (.+?)\n---\n", text, re.DOTALL)
        self.assertIsNotNone(match)
        self.assertEqual(match.group(1), SKILL.name)
        self.assertLessEqual(len(match.group(2)), 1024)
        example = json.loads((SKILL / "examples" / "exam.json").read_text(encoding="utf-8"))
        self.assertIn("sintétic", example["exam"]["answerKeyNote"])
        self.assertIn("Fictícia", example["exam"]["board"])


if __name__ == "__main__":
    unittest.main()
