import base64
import copy
import hashlib
import importlib.util
import io
import json
import shutil
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILL = ROOT / "skills" / "taken-exam-extraction"
SPEC = importlib.util.spec_from_file_location("taken_exam_package", SKILL / "scripts" / "taken_exam_package.py")
tep = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(tep)

EXAMPLE = SKILL / "examples" / "taken-exam-package.json"
INVALID = SKILL / "examples" / "invalid-taken-exam-package.json"
VECTORS = SKILL / "references" / "taken-exam-digest-vectors.json"
PARITY = SKILL / "references" / "taken-exam-parity-cases.json"


def load(path):
    return tep.parse_json_bytes(path.read_bytes())


def png(seed=0):
    import struct
    import zlib

    raw = b"\x00" + bytes([seed % 256, 0, 0])

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    return (tep.PNG_SIGNATURE + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


class TakenExamPackageTests(unittest.TestCase):
    def problems(self, package):
        with self.assertRaises(tep.PackageError) as raised:
            tep.validate(package)
        return "\n".join(raised.exception.problems)

    def test_example_is_valid_and_matches_build_of_exam_json(self):
        package = load(EXAMPLE)
        tep.validate(package)
        built = tep.build(SKILL / "examples")
        self.assertEqual(tep.encode(built), EXAMPLE.read_bytes(), "rode o build do exemplo de novo")
        outcomes = [tep.outcome(q["answer"].get("letter"), q["marked"]) for q in package["questions"]]
        self.assertEqual(outcomes, ["WRONG", "CORRECT", "ANNULLED_MULTIPLE_MARK", "BLANK", "VOIDED_BY_BOARD"])
        self.assertEqual(len(package["images"]), 1)

    def test_invalid_reference_is_refused_for_the_declared_outcome(self):
        problems = self.problems(load(INVALID))
        self.assertIn("$.questions[1].declaredOutcome", problems)

    def test_digest_vectors(self):
        vectors = json.loads(VECTORS.read_text(encoding="utf-8"))
        self.assertEqual(vectors["format"], "taken-exam-digest-vectors/v1")
        self.assertGreaterEqual(len(vectors["vectors"]), 2)
        for vector in vectors["vectors"]:
            tep.validate(vector["package"])
            self.assertEqual(tep.canonical_json(vector["package"]).decode("utf-8"), vector["canonical"])
            self.assertEqual(tep.digest(vector["package"]), vector["sha256"])
            self.assertEqual(hashlib.sha256(vector["canonical"].encode("utf-8")).hexdigest(), vector["sha256"])
        example = next(v for v in vectors["vectors"] if v["name"] == "exemplo-da-skill")
        self.assertEqual(example["package"], load(EXAMPLE))

    def test_escape_vector_covers_every_canonical_string_rule(self):
        vectors = json.loads(VECTORS.read_text(encoding="utf-8"))
        canonical = next(v for v in vectors["vectors"] if v["name"] == "minimo-com-escapes")["canonical"]
        for escaped in ('\\"', "\\\\", "\\n", "\\t"):
            self.assertIn(escaped, canonical)
        for literal in ("ç", "ã", "\U0001F4D8", "\u2028", "taken-exam-package/v1"):
            self.assertIn(literal, canonical)
        self.assertNotIn("\\u", canonical)
        self.assertNotIn("\\/", canonical)

    def test_digest_ignores_formatting_and_image_bytes_encoding_but_not_content(self):
        package = load(EXAMPLE)
        reordered = json.loads(json.dumps(package, sort_keys=True))
        self.assertEqual(tep.digest(package), tep.digest(reordered))
        changed = copy.deepcopy(package)
        changed["questions"][0]["marked"] = ["C"]
        changed["questions"][0]["declaredOutcome"] = "WRONG"
        self.assertNotEqual(tep.digest(package), tep.digest(changed))

    def test_strict_json(self):
        cases = {
            b'{"a":1,"a":2}': "duplicado",
            b"\xef\xbb\xbf{}": "BOM",
            b"\xff": "UTF-8",
            b'{"a": NaN}': "NaN",
            b"[" * 40 + b"]" * 40: "profundidade",
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw[:12]):
                with self.assertRaises(tep.PackageError) as raised:
                    tep.parse_json_bytes(raw)
                self.assertIn(expected, str(raised.exception))
        with self.assertRaises(tep.PackageError):
            tep.parse_json_bytes(b" " * (tep.MAX_BODY_BYTES + 1))

    def test_structure_and_field_rules(self):
        base = load(EXAMPLE)

        def mutate(change):
            package = copy.deepcopy(base)
            change(package)
            return self.problems(package)

        self.assertIn("campo não previsto", mutate(lambda p: p["exam"].update(extra=1)))
        self.assertIn("null", mutate(lambda p: p["exam"].update(appliedOn=None)))
        self.assertIn("format", mutate(lambda p: p.update(format="taken-exam-package/v2")))
        self.assertIn("chave inválida", mutate(lambda p: p["exam"].update(key="Prova")))
        self.assertIn("inteiro", mutate(lambda p: p["exam"].update(year=True)))
        self.assertIn("data inexistente", mutate(lambda p: p["exam"].update(appliedOn="2026-02-30")))
        self.assertIn("valor fora", mutate(lambda p: p["exam"].update(canonicalRoleId="prefeito")))
        self.assertIn("marcação HTML", mutate(lambda p: p["questions"][0]["statement"].update(text="<b>x</b>")))
        self.assertIn("controle", mutate(lambda p: p["questions"][0]["statement"].update(text="a\r\nb")))
        self.assertIn("acima de 200", mutate(lambda p: p["exam"].update(title="x" * 201)))
        self.assertIn("número repetido", mutate(lambda p: p["questions"][1].update(number=1)))
        self.assertIn("assunto não declarado", mutate(lambda p: p["questions"][1].update(subjectKey="outro")))
        self.assertIn("letra repetida", mutate(lambda p: p["questions"][0]["alternatives"][1].update(letter="A")))
        self.assertIn("gabarito fora", mutate(lambda p: p["questions"][0].update(answer={"letter": "E"})))
        self.assertIn("voided", mutate(lambda p: p["questions"][0].update(answer={"voided": False})))
        self.assertIn("marcação fora", mutate(lambda p: p["questions"][0].update(marked=["E"])))
        self.assertIn("marcação repetida", mutate(lambda p: p["questions"][0].update(marked=["A", "A"])))
        self.assertIn("bloco sem texto", mutate(lambda p: p["questions"][0]["statement"].update(text=" ")))
        self.assertIn("quantidade fora", mutate(lambda p: p["questions"][0].update(
            alternatives=p["questions"][0]["alternatives"][:1])))

    def test_count_limits(self):
        base = load(EXAMPLE)
        template = next(q for q in base["questions"] if q["subjectKey"] == "crase")

        def with_questions(total):
            package = copy.deepcopy(base)
            extra = []
            for number in range(len(package["questions"]) + 1, total + 1):
                question = copy.deepcopy(template)
                question["number"] = 100 + number
                extra.append(question)
            package["questions"] += extra
            return package

        tep.validate(with_questions(tep.MAX_QUESTIONS))
        self.assertIn("$.questions: quantidade fora de 1–200", self.problems(with_questions(tep.MAX_QUESTIONS + 1)))

        package = copy.deepcopy(base)
        for seed in range(tep.MAX_IMAGES + 1 - len(package["images"])):
            data = png(seed + 1) + seed.to_bytes(2, "big")
            package["images"].append({"sha256": hashlib.sha256(data).hexdigest(), "mediaType": "image/png",
                                      "base64": base64.b64encode(data).decode()})
        self.assertEqual(len(package["images"]), 121)
        self.assertIn("$.images: quantidade fora de 0–120", self.problems(package))

    def test_catalog_rules(self):
        base = load(EXAMPLE)

        def mutate(change):
            package = copy.deepcopy(base)
            change(package)
            return self.problems(package)

        self.assertIn("não pertence", mutate(lambda p: p["subjects"][0].update(canonicalTopicId="M04")))
        self.assertIn("não pertence", mutate(lambda p: p["subjects"][3].update(canonicalTopicId="P01")))
        self.assertIn("disciplina não declarada", mutate(lambda p: p["subjects"][0].update(disciplineKey="x")))
        self.assertIn("assunto repetido", mutate(lambda p: p["subjects"][1].update(key="crase")))
        self.assertIn("disciplina sem assunto", mutate(lambda p: p["disciplines"].append({"key": "vazia", "name": "V"})))
        self.assertIn("assunto sem questão", mutate(lambda p: p["subjects"].append(
            {"key": "solto", "disciplineKey": "portugues", "name": "Solto"})))

    def test_image_rules(self):
        base = load(EXAMPLE)
        image = base["images"][0]

        def mutate(change):
            package = copy.deepcopy(base)
            change(package)
            return self.problems(package)

        self.assertIn("não confere", mutate(lambda p: p["images"][0].update(sha256="0" * 64)))
        self.assertIn("tipo declarado", mutate(lambda p: p["images"][0].update(mediaType="image/jpeg")))
        self.assertIn("Base64", mutate(lambda p: p["images"][0].update(
            base64=image["base64"][:20] + "\n" + image["base64"][20:])))
        # bits de preenchimento diferentes de zero: decodifica, mas não é a forma canônica
        odd = b"\xff\xd8\xff\x00"
        canonical = base64.b64encode(odd).decode()
        self.assertTrue(canonical.endswith("=="))
        loose = canonical[:-3] + chr(ord(canonical[-3]) + 1) + "=="
        self.assertEqual(base64.b64decode(loose), odd)
        odd_sha = hashlib.sha256(odd).hexdigest()

        def non_canonical(p):
            p["images"].append({"sha256": odd_sha, "mediaType": "image/jpeg", "base64": loose})
            p["questions"][0]["statement"]["images"] = [{"sha256": odd_sha, "description": "Foto"}]

        self.assertIn("não canônico", mutate(non_canonical))
        self.assertIn("sem referência", mutate(lambda p: p["questions"][2]["statement"].update(images=[])))
        self.assertIn("ausente", mutate(lambda p: p.update(images=[])))
        self.assertIn("valor fora", mutate(lambda p: p["images"][0].update(mediaType="image/svg+xml")))
        big = b"\xff\xd8\xff" + bytes(tep.MAX_IMAGE_BYTES)
        sha = hashlib.sha256(big).hexdigest()

        def huge(p):
            p["images"].append({"sha256": sha, "mediaType": "image/jpeg", "base64": base64.b64encode(big).decode()})
            p["questions"][0]["statement"]["images"] = [{"sha256": sha, "description": "Grande"}]

        self.assertIn("acima de", mutate(huge))

    def test_build_resolves_paths_and_rejects_unsafe_ones(self):
        with tempfile.TemporaryDirectory() as temporary:
            folder = Path(temporary) / "prova"
            shutil.copytree(SKILL / "examples", folder)
            (folder / "taken-exam-package.json").unlink()
            source = json.loads((folder / "exam.json").read_text(encoding="utf-8"))
            ref = source["questions"][2]["statement"]["images"][0]
            for unsafe in ("../fora.png", "/abs.png", "imagens\\x.png", "C:/x.png", "imagens/nao-existe.png"):
                with self.subTest(path=unsafe):
                    ref["path"] = unsafe
                    (folder / "exam.json").write_text(json.dumps(source), encoding="utf-8")
                    with self.assertRaises(tep.PackageError):
                        tep.build(folder)
            ref["path"] = "imagens/texto.png"
            (folder / "imagens" / "texto.png").write_text("não é imagem", encoding="utf-8")
            (folder / "exam.json").write_text(json.dumps(source), encoding="utf-8")
            with self.assertRaises(tep.PackageError) as raised:
                tep.build(folder)
            self.assertIn("PNG ou JPEG", str(raised.exception))
            ref["path"] = "imagens/outra.png"
            (folder / "imagens" / "outra.png").write_bytes(png(7))
            source["exam"]["appliedOn"] = None  # null vira ausência no build
            (folder / "exam.json").write_text(json.dumps(source), encoding="utf-8")
            package = tep.build(folder)
            self.assertNotIn("appliedOn", package["exam"])
            self.assertEqual(package["images"][0]["sha256"], hashlib.sha256(png(7)).hexdigest())

    def test_cli_build_and_validate(self):
        with tempfile.TemporaryDirectory() as temporary:
            out = Path(temporary) / "pacote.json"
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                self.assertEqual(tep.main(["build", str(SKILL / "examples"), "--out", str(out)]), 0)
                self.assertEqual(tep.main(["validate", str(out)]), 0)
            self.assertIn("Pacote válido", stdout.getvalue())
            self.assertIn(tep.digest(load(EXAMPLE)), stdout.getvalue())
            stderr = io.StringIO()
            with redirect_stderr(stderr), redirect_stdout(io.StringIO()):
                self.assertEqual(tep.main(["validate", str(INVALID)]), 1)
            self.assertIn("declaredOutcome", stderr.getvalue())

    def test_parity_cases_shared_with_the_java_reader(self):
        corpus = json.loads(PARITY.read_text(encoding="utf-8"))
        self.assertEqual(corpus["format"], "taken-exam-parity-cases/v1")
        base = load(SKILL / corpus["base"])
        self.assertTrue(any(c["accepted"] for c in corpus["cases"]))
        self.assertTrue(any(not c["accepted"] for c in corpus["cases"]))
        for case in corpus["cases"]:
            with self.subTest(case=case["name"]):
                package = copy.deepcopy(base)
                for change in case["set"]:
                    *parents, last = change["path"]
                    target = package
                    for step in parents:
                        target = target[step]
                    target[last] = change["value"]
                try:
                    tep.validate(package)
                    accepted = True
                except tep.PackageError:
                    accepted = False
                self.assertEqual(accepted, case["accepted"])

    def test_blank_text_set_is_the_one_shared_with_the_java_reader(self):
        corpus = json.loads(PARITY.read_text(encoding="utf-8"))
        declared = {int(code[2:], 16) for code in corpus["whitespace"]}
        self.assertEqual(declared, {c for c in range(0x110000) if chr(c).isspace()})
        # Mesmo laço do teste Java: um caractere sozinho num bloco sem imagem é aceito sse não é branco
        # nem controle (surrogates ficam de fora: em JSON válido não aparecem isolados).
        for code in range(0x10000):
            if 0xD800 <= code <= 0xDFFF:
                continue
            validator = tep.Validator({})
            validator.block({"text": chr(code), "images": []}, "$", 100, set())
            expected = code not in declared and not (code < 0x20 or 0x7F <= code <= 0x9F)
            if expected != (not validator.problems):
                self.fail(f"U+{code:04X}: {validator.problems}")

    def test_markup_detector_matches_server_patterns(self):
        for text in ("<script>", "</p>", "<img src=x>", "<!-- x -->", "<a href='x'>", "<div class=x>"):
            self.assertTrue(tep.MARKUP.search(text), text)
        for text in ("x < y e y > z", "3 <5", "a<b", "1 < 2 > 0", "<= e >="):
            self.assertFalse(tep.MARKUP.search(text), text)


if __name__ == "__main__":
    unittest.main()
