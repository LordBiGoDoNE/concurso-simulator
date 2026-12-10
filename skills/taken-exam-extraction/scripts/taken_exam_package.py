#!/usr/bin/env python3
"""Monta e confere pacotes ``taken-exam-package/v1`` para a área "Minhas provas".

Só usa a biblioteca padrão do Python 3.10+. Não chama a API, não lê credenciais e não
envia nada pela rede: gera e confere um arquivo JSON local.

Uso:
    python -I taken_exam_package.py build <pasta> --out <pacote.json>
    python -I taken_exam_package.py validate <pacote.json>

``build`` lê ``<pasta>/exam.json`` (fotos das páginas por caminho relativo, ver
``references/package-format.md``), embute as fotos em Base64 e grava o pacote.
``validate`` confere um pacote pronto com as mesmas regras do servidor.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import json
import re
import sys
from pathlib import Path, PurePosixPath

FORMAT = "taken-exam-package/v1"
MAX_BODY_BYTES = 12 * 1024 * 1024
MAX_DEPTH = 32
MAX_DISCIPLINES = 20
MAX_SUBJECTS = 200
MAX_QUESTIONS = 200
MAX_NUMBER = 999
MAX_PAGE = 9999
MIN_ALTERNATIVES = 2
MAX_ALTERNATIVES = 10
MAX_IMAGES = 120
MAX_IMAGE_BYTES = 1024 * 1024
MAX_IMAGE_BYTES_TOTAL = 8 * 1024 * 1024
MAX_SOURCE_PAGES = 10
NAME_MAX = 200
NOTE_MAX = 2000
STATEMENT_MAX = 20000
ALTERNATIVE_MAX = 10000
RESOLUTION_MAX = 20000

KEY = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
SHA256 = re.compile(r"[0-9a-f]{64}")
LETTER = re.compile(r"[A-Z]")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
ANSWER_KEY_SOURCES = ("OFFICIAL_FINAL", "OFFICIAL_PRELIMINARY", "UNOFFICIAL")
OUTCOMES = ("CORRECT", "WRONG", "BLANK", "ANNULLED_MULTIPLE_MARK", "VOIDED_BY_BOARD")
MEDIA_TYPES = ("image/png", "image/jpeg")
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"

# Mesmo detector estrutural do servidor (QuestionTextSafety): texto com marcação HTML é recusado.
_ATTRIBUTE = (
    r"(?:\s+[a-z_:][a-z0-9_.:-]*\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s\"'=<>`]+)"
    r"|\s+(?:disabled|checked|selected|hidden|multiple|readonly|required|autofocus))*"
)
MARKUP = re.compile(
    r"<\s*(?:!|\?)|<\s*/\s*[a-z][a-z0-9:-]*\s*>"
    r"|<\s*(?:script|iframe|object|embed|style|link|meta|base)(?:\s|/?>)"
    r"|<(?:html|body|head|div|span|p|a|img|svg|math|strong|b|em|i|sub|sup|ol|ul|li|br|hr|input|form|button"
    r"|table|tr|td|th|details|summary|section|article|h[1-6]|code|pre|path|mrow|mi|mn|mo|mfrac|msub|msup)\b"
    + _ATTRIBUTE
    + r"\s*/?>"
    r"|<\s*[a-z][a-z0-9:-]*\s+[a-z_:][a-z0-9_.:-]*\s*=",
    re.IGNORECASE | re.ASCII,
)

TOP_FIELDS = {"format", "exam", "disciplines", "subjects", "questions", "images"}
EXAM_FIELDS = {
    "key", "title", "contest", "board", "year", "role", "appliedOn", "canonicalRoleId",
    "answerKeySource", "answerKeyNote",
}
EXAM_REQUIRED = {"key", "title", "contest", "board", "year", "role", "answerKeySource"}
DISCIPLINE_FIELDS = {"key", "name", "canonicalDisciplineId"}
SUBJECT_FIELDS = {"key", "disciplineKey", "name", "canonicalTopicId"}
QUESTION_FIELDS = {
    "number", "subjectKey", "theme", "page", "sourcePages", "statement", "alternatives", "answer",
    "marked", "declaredOutcome", "resolution",
}
QUESTION_REQUIRED = {"number", "subjectKey", "statement", "alternatives", "answer", "marked"}
ALTERNATIVE_FIELDS = {"letter", "text"}
IMAGE_FIELDS = {"page", "sha256", "mediaType", "base64"}


class PackageError(Exception):
    """Pacote recusado, com todos os problemas encontrados."""

    def __init__(self, problems):
        super().__init__("\n".join(problems))
        self.problems = list(problems)


def load_catalog():
    """Catálogo canônico (disciplinas, assuntos P01–S11 e cargos), gerado a partir do app."""
    path = Path(__file__).resolve().parents[1] / "references" / "catalog.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    return {
        "disciplines": {d["id"] for d in data["disciplines"]},
        "topics": {t["id"]: t["disciplineId"] for t in data["topics"]},
        "roles": {r["id"] for r in data["roles"]},
    }


# --- leitura estrita -------------------------------------------------------------------


def _reject_duplicates(pairs):
    seen = {}
    for key, value in pairs:
        if key in seen:
            raise PackageError([f"campo duplicado: {key}"])
        seen[key] = value
    return seen


def _reject_constant(name):
    raise PackageError([f"número não permitido: {name}"])


def _depth(value, level=1):
    if level > MAX_DEPTH:
        raise PackageError([f"JSON com profundidade acima de {MAX_DEPTH}"])
    if isinstance(value, dict):
        for item in value.values():
            _depth(item, level + 1)
    elif isinstance(value, list):
        for item in value:
            _depth(item, level + 1)


def parse_json_bytes(raw: bytes):
    """UTF-8 estrito, sem BOM, sem campos duplicados, sem NaN/Infinity e com profundidade limitada."""
    if len(raw) > MAX_BODY_BYTES:
        raise PackageError([f"arquivo acima de {MAX_BODY_BYTES} bytes"])
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise PackageError(["arquivo não é UTF-8 válido"]) from None
    if text.startswith("﻿"):
        raise PackageError(["arquivo começa com BOM; salve como UTF-8 sem BOM"])
    try:
        value = json.loads(text, object_pairs_hook=_reject_duplicates, parse_constant=_reject_constant)
    except json.JSONDecodeError as error:
        raise PackageError([f"JSON inválido: {error}"]) from None
    _depth(value)
    return value


# --- validação -------------------------------------------------------------------------


def utf16_length(value: str) -> int:
    """Mesma contagem do servidor (String.length do Java)."""
    return len(value.encode("utf-16-le")) // 2


class Validator:
    def __init__(self, catalog):
        self.catalog = catalog
        self.problems = []

    def fail(self, path, message):
        self.problems.append(f"{path}: {message}")

    def fields(self, value, path, allowed, required):
        if not isinstance(value, dict):
            self.fail(path, "deve ser um objeto")
            return False
        for name in sorted(set(value) - allowed):
            self.fail(f"{path}.{name}", "campo não previsto no formato")
        for name in sorted(required - set(value)):
            self.fail(f"{path}.{name}", "campo obrigatório ausente")
        for name, item in value.items():
            if item is None:
                self.fail(f"{path}.{name}", "use ausência do campo, não null")
        return True

    def text(self, value, path, maximum):
        if not isinstance(value, str):
            self.fail(path, "deve ser texto")
            return None
        if not value.strip():
            self.fail(path, "não pode ser vazio")
            return None
        if utf16_length(value) > maximum:
            self.fail(path, f"acima de {maximum} caracteres")
        for char in value:
            code = ord(char)
            if 0xD800 <= code <= 0xDFFF:
                self.fail(path, "contém UTF-16 malformado")
                break
            if (code < 0x20 or 0x7F <= code <= 0x9F) and char not in "\n\t":
                self.fail(path, f"contém caractere de controle U+{code:04X}")
                break
        if MARKUP.search(value):
            self.fail(path, "contém marcação HTML; transcreva como texto simples")
        return value

    def integer(self, value, path, minimum, maximum):
        if not isinstance(value, int) or isinstance(value, bool):
            self.fail(path, "deve ser inteiro")
            return None
        if value < minimum or value > maximum:
            self.fail(path, f"fora do intervalo {minimum}–{maximum}")
        return value

    def key(self, value, path):
        if not isinstance(value, str) or not KEY.fullmatch(value):
            self.fail(path, "chave inválida (use a-z, 0-9 e hífen, até 64)")
            return None
        return value

    def choice(self, value, path, options):
        if value not in options:
            self.fail(path, f"valor fora de {sorted(options)}")
            return None
        return value

    def source_pages(self, question, path):
        """Páginas de origem da questão: ``sourcePages`` ou, sem ele, ``[page]``; vazia sem página."""
        page = self.integer(question["page"], f"{path}.page", 1, MAX_PAGE) if "page" in question else None
        if "sourcePages" not in question:
            return [page] if isinstance(page, int) else []
        pages = question["sourcePages"]
        where = f"{path}.sourcePages"
        if not isinstance(pages, list):
            self.fail(where, "deve ser uma lista de páginas")
            return []
        if not 1 <= len(pages) <= MAX_SOURCE_PAGES:
            self.fail(where, f"quantidade fora de 1–{MAX_SOURCE_PAGES}")
        valid = [p for j, p in enumerate(pages) if self.integer(p, f"{where}[{j}]", 1, MAX_PAGE) is not None]
        if len(valid) != len(pages):
            return []
        if any(a >= b for a, b in zip(pages, pages[1:])):
            self.fail(where, "páginas em ordem crescente e sem repetição")
        if "page" not in question:
            self.fail(f"{path}.page", "obrigatório quando há sourcePages (a primeira página da questão)")
        elif pages and page != pages[0]:
            self.fail(where, "a primeira página deve ser igual a page")
        return pages

    def validate(self, package):
        if not self.fields(package, "$", TOP_FIELDS, TOP_FIELDS):
            raise PackageError(self.problems)
        if package.get("format") != FORMAT:
            self.fail("$.format", f"deve ser {FORMAT}")

        exam = package.get("exam")
        if self.fields(exam, "$.exam", EXAM_FIELDS, EXAM_REQUIRED):
            self.key(exam.get("key"), "$.exam.key")
            for name in ("title", "contest", "board", "role"):
                if name in exam:
                    self.text(exam[name], f"$.exam.{name}", NAME_MAX)
            if "year" in exam:
                self.integer(exam["year"], "$.exam.year", 1900, 2100)
            if "appliedOn" in exam:
                self.date(exam["appliedOn"], "$.exam.appliedOn")
            if "canonicalRoleId" in exam:
                self.choice(exam["canonicalRoleId"], "$.exam.canonicalRoleId", self.catalog["roles"])
            if "answerKeySource" in exam:
                self.choice(exam["answerKeySource"], "$.exam.answerKeySource", ANSWER_KEY_SOURCES)
            if "answerKeyNote" in exam:
                self.text(exam["answerKeyNote"], "$.exam.answerKeyNote", NOTE_MAX)

        disciplines = self.list(package.get("disciplines"), "$.disciplines", 1, MAX_DISCIPLINES)
        canonical_by_discipline = {}
        for i, d in enumerate(disciplines):
            where = f"$.disciplines[{i}]"
            if not self.fields(d, where, DISCIPLINE_FIELDS, {"key", "name"}):
                continue
            key = self.key(d.get("key"), f"{where}.key")
            self.text(d.get("name"), f"{where}.name", NAME_MAX)
            canonical = None
            if "canonicalDisciplineId" in d:
                canonical = self.choice(
                    d["canonicalDisciplineId"], f"{where}.canonicalDisciplineId", self.catalog["disciplines"])
            if key is not None:
                if key in canonical_by_discipline:
                    self.fail(f"{where}.key", f"disciplina repetida: {key}")
                canonical_by_discipline[key] = canonical

        subjects = self.list(package.get("subjects"), "$.subjects", 1, MAX_SUBJECTS)
        subject_keys = set()
        discipline_used = set()
        for i, s in enumerate(subjects):
            where = f"$.subjects[{i}]"
            if not self.fields(s, where, SUBJECT_FIELDS, {"key", "disciplineKey", "name"}):
                continue
            key = self.key(s.get("key"), f"{where}.key")
            owner = self.key(s.get("disciplineKey"), f"{where}.disciplineKey")
            self.text(s.get("name"), f"{where}.name", NAME_MAX)
            if key is not None:
                if key in subject_keys:
                    self.fail(f"{where}.key", f"assunto repetido: {key}")
                subject_keys.add(key)
            if owner is not None:
                if owner not in canonical_by_discipline:
                    self.fail(f"{where}.disciplineKey", f"disciplina não declarada: {owner}")
                discipline_used.add(owner)
            if "canonicalTopicId" in s:
                topic = self.choice(s["canonicalTopicId"], f"{where}.canonicalTopicId", self.catalog["topics"])
                if topic is not None and owner in canonical_by_discipline:
                    expected = canonical_by_discipline[owner]
                    if expected != self.catalog["topics"][topic]:
                        self.fail(
                            f"{where}.canonicalTopicId",
                            f"{topic} não pertence à disciplina canônica da disciplina {owner}",
                        )
        for key in sorted(set(canonical_by_discipline) - discipline_used):
            self.fail("$.disciplines", f"disciplina sem assunto: {key}")

        pages_used = set()
        numbers = set()
        subject_used = set()
        questions = self.list(package.get("questions"), "$.questions", 1, MAX_QUESTIONS)
        for i, q in enumerate(questions):
            where = f"$.questions[{i}]"
            if not self.fields(q, where, QUESTION_FIELDS, QUESTION_REQUIRED):
                continue
            number = self.integer(q.get("number"), f"{where}.number", 1, MAX_NUMBER)
            if number is not None:
                if number in numbers:
                    self.fail(f"{where}.number", f"número repetido: {number}")
                numbers.add(number)
            subject = self.key(q.get("subjectKey"), f"{where}.subjectKey")
            if subject is not None:
                if subject not in subject_keys:
                    self.fail(f"{where}.subjectKey", f"assunto não declarado: {subject}")
                subject_used.add(subject)
            if "theme" in q:
                self.text(q["theme"], f"{where}.theme", NAME_MAX)
            pages_used.update(self.source_pages(q, where))
            self.text(q.get("statement"), f"{where}.statement", STATEMENT_MAX)
            if "resolution" in q:
                self.text(q["resolution"], f"{where}.resolution", RESOLUTION_MAX)
            letters = []
            alternatives = self.list(q.get("alternatives"), f"{where}.alternatives", MIN_ALTERNATIVES,
                                     MAX_ALTERNATIVES)
            for j, a in enumerate(alternatives):
                at = f"{where}.alternatives[{j}]"
                if not self.fields(a, at, ALTERNATIVE_FIELDS, ALTERNATIVE_FIELDS):
                    continue
                letter = a.get("letter")
                if not isinstance(letter, str) or not LETTER.fullmatch(letter):
                    self.fail(f"{at}.letter", "letra inválida (A–Z)")
                elif letter in letters:
                    self.fail(f"{at}.letter", f"letra repetida: {letter}")
                else:
                    letters.append(letter)
                if "text" in a:
                    self.text(a["text"], f"{at}.text", ALTERNATIVE_MAX)
            answer_letter = self.answer(q.get("answer"), f"{where}.answer", letters)
            marked = q.get("marked")
            marked_ok = isinstance(marked, list)
            if not marked_ok:
                self.fail(f"{where}.marked", "deve ser uma lista de letras")
            else:
                for j, letter in enumerate(marked):
                    if letter not in letters:
                        self.fail(f"{where}.marked[{j}]", f"marcação fora das alternativas: {letter!r}")
                        marked_ok = False
                if len(set(map(str, marked))) != len(marked):
                    self.fail(f"{where}.marked", "marcação repetida")
                    marked_ok = False
            if "declaredOutcome" in q:
                declared = self.choice(q["declaredOutcome"], f"{where}.declaredOutcome", OUTCOMES)
                if declared is not None and marked_ok and answer_letter is not False:
                    computed = outcome(answer_letter, marked)
                    if computed != declared:
                        self.fail(f"{where}.declaredOutcome",
                                  f"declarado {declared}, calculado {computed}; confira gabarito e marcação")
        for key in sorted(subject_keys - subject_used):
            self.fail("$.subjects", f"assunto sem questão: {key}")

        self.images(package.get("images"), pages_used)
        if self.problems:
            raise PackageError(self.problems)

    def date(self, value, path):
        import datetime

        if not isinstance(value, str) or not DATE.fullmatch(value):
            self.fail(path, "data inválida (AAAA-MM-DD)")
            return
        try:
            datetime.date.fromisoformat(value)
        except ValueError:
            self.fail(path, "data inexistente")

    def list(self, value, path, minimum, maximum):
        if not isinstance(value, list):
            self.fail(path, "deve ser uma lista")
            return []
        if len(value) < minimum or len(value) > maximum:
            self.fail(path, f"quantidade fora de {minimum}–{maximum}")
        return value

    def answer(self, value, path, letters):
        """Devolve a letra do gabarito, None para anulada pela banca ou False se inválido."""
        if isinstance(value, dict) and set(value) == {"letter"}:
            letter = value["letter"]
            if not isinstance(letter, str) or letter not in letters:
                self.fail(f"{path}.letter", "gabarito fora das alternativas")
                return False
            return letter
        if isinstance(value, dict) and set(value) == {"voided"}:
            if value["voided"] is not True:
                self.fail(f"{path}.voided", "use true para questão anulada pela banca")
                return False
            return None
        self.fail(path, 'use {"letter": "X"} ou {"voided": true}')
        return False

    def images(self, value, pages_used):
        """Fotos das páginas da prova: uma por página, cada uma usada por ao menos uma questão."""
        images = self.list(value, "$.images", 0, MAX_IMAGES)
        total = 0
        present = set()
        pages = set()
        for i, image in enumerate(images):
            where = f"$.images[{i}]"
            if not self.fields(image, where, IMAGE_FIELDS, IMAGE_FIELDS):
                continue
            page = self.integer(image.get("page"), f"{where}.page", 1, MAX_PAGE)
            if page is not None:
                if page in pages:
                    self.fail(f"{where}.page", f"página repetida: {page}")
                elif page not in pages_used:
                    self.fail(f"{where}.page", f"foto da página {page} sem questão nessa página;"
                                               " remova a foto ou ajuste page/sourcePages")
                pages.add(page)
            sha = image.get("sha256")
            media = self.choice(image.get("mediaType"), f"{where}.mediaType", MEDIA_TYPES)
            encoded = image.get("base64")
            if not isinstance(sha, str) or not SHA256.fullmatch(sha):
                self.fail(f"{where}.sha256", "SHA-256 inválido")
                continue
            if sha in present:
                self.fail(f"{where}.sha256", "imagem repetida")
            present.add(sha)
            if not isinstance(encoded, str):
                self.fail(f"{where}.base64", "deve ser texto Base64")
                continue
            try:
                data = base64.b64decode(encoded, validate=True)
            except (binascii.Error, ValueError):
                self.fail(f"{where}.base64", "Base64 inválido")
                continue
            if base64.b64encode(data).decode("ascii") != encoded:
                self.fail(f"{where}.base64", "Base64 não canônico (sem quebras de linha, com preenchimento)")
            if not data or len(data) > MAX_IMAGE_BYTES:
                self.fail(where, f"imagem vazia ou acima de {MAX_IMAGE_BYTES} bytes")
            total += len(data)
            if media is not None and media_type_of(data) != media:
                self.fail(f"{where}.mediaType", "conteúdo não corresponde ao tipo declarado")
            if hashlib.sha256(data).hexdigest() != sha:
                self.fail(f"{where}.sha256", "SHA-256 não confere com o conteúdo")
        if total > MAX_IMAGE_BYTES_TOTAL:
            self.fail("$.images", f"imagens somam mais de {MAX_IMAGE_BYTES_TOTAL} bytes")


def outcome(answer_letter, marked):
    if answer_letter is None:
        return "VOIDED_BY_BOARD"
    if not marked:
        return "BLANK"
    if len(marked) > 1:
        return "ANNULLED_MULTIPLE_MARK"
    return "CORRECT" if marked[0] == answer_letter else "WRONG"


def media_type_of(data: bytes):
    if data.startswith(PNG_SIGNATURE):
        return "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    return None


def validate(package, catalog=None):
    Validator(catalog or load_catalog()).validate(package)
    return package


def canonical_json(package) -> bytes:
    """JSON canônico do digest: fotos só com page, sha256 e mediaType, chaves ordenadas, sem espaços."""
    reduced = dict(package)
    reduced["images"] = [{"mediaType": i["mediaType"], "page": i["page"], "sha256": i["sha256"]}
                         for i in package["images"]]
    return json.dumps(reduced, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def digest(package) -> str:
    return hashlib.sha256(canonical_json(package)).hexdigest()


# --- build ------------------------------------------------------------------------------


def _relative_image(folder: Path, raw):
    if not isinstance(raw, str) or not raw or "\\" in raw or ":" in raw:
        raise PackageError([f"caminho de foto inválido: {raw!r} (use caminho relativo com /)"])
    pure = PurePosixPath(raw)
    if pure.is_absolute() or any(part in ("", ".", "..") for part in pure.parts):
        raise PackageError([f"caminho de foto fora da pasta: {raw!r}"])
    path = folder.joinpath(*pure.parts)
    if not path.is_file():
        raise PackageError([f"foto não encontrada: {raw}"])
    return path


TOO_LARGE_PHOTO = (
    "acima de 1 MiB; reduza a foto sem editar o conteúdo: diminua a resolução (ex.: 1600 px no lado"
    " maior) ou salve como JPEG com qualidade 75–85, mantendo o texto e as marcações legíveis"
)


def build(folder: Path):
    """Lê ``exam.json`` da pasta e devolve o pacote validado.

    Em ``exam.json``, ``images`` lista as fotos das páginas por caminho relativo:
    ``{"page": 3, "path": "paginas/pagina-03.jpg"}``. O build lê cada arquivo, confere tipo e
    tamanho, calcula o SHA-256 e embute o Base64.
    """
    folder = Path(folder)
    source = parse_json_bytes((folder / "exam.json").read_bytes())
    if not isinstance(source, dict):
        raise PackageError(["exam.json deve ser um objeto"])
    package = _drop_nulls(source)
    package.setdefault("format", FORMAT)
    photos = package.get("images", [])
    if not isinstance(photos, list):
        raise PackageError(["exam.json: images deve ser uma lista de fotos {page, path}"])
    images = []
    for i, photo in enumerate(photos):
        if not isinstance(photo, dict) or set(photo) != {"page", "path"}:
            raise PackageError([f"exam.json: images[{i}] deve ser {{\"page\": N, \"path\": \"paginas/...\"}}"])
        path = _relative_image(folder, photo["path"])
        data = path.read_bytes()
        media = media_type_of(data)
        if media is None:
            raise PackageError([f"{photo['path']}: só PNG ou JPEG são aceitos"])
        if len(data) > MAX_IMAGE_BYTES:
            raise PackageError([f"{photo['path']}: {TOO_LARGE_PHOTO}"])
        images.append({"page": photo["page"], "sha256": hashlib.sha256(data).hexdigest(), "mediaType": media,
                       "base64": base64.b64encode(data).decode("ascii")})
    package["images"] = sorted(images, key=lambda image: (0, image["page"]) if isinstance(image["page"], int)
                               else (1, str(image["page"])))
    ordered = {name: package[name] for name in
               ("format", "exam", "disciplines", "subjects", "questions", "images") if name in package}
    ordered.update({k: v for k, v in package.items() if k not in ordered})
    validate(ordered)
    raw = encode(ordered)
    if len(raw) > MAX_BODY_BYTES:
        raise PackageError([f"pacote final acima de {MAX_BODY_BYTES} bytes; reduza as fotos"])
    return ordered


def _drop_nulls(value):
    if isinstance(value, dict):
        return {k: _drop_nulls(v) for k, v in value.items() if v is not None}
    if isinstance(value, list):
        return [_drop_nulls(v) for v in value]
    return value


def encode(package) -> bytes:
    return (json.dumps(package, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def summary(package) -> str:
    questions = package["questions"]
    outcomes = {}
    for q in questions:
        answer = q["answer"].get("letter")
        result = outcome(answer, q["marked"])
        outcomes[result] = outcomes.get(result, 0) + 1
    exam = package["exam"]
    lines = [
        f"Prova: {exam['title']} ({exam['contest']}, {exam['board']}, {exam['year']})",
        f"Cargo: {exam['role']}",
        f"Gabarito: {exam['answerKeySource']}",
        f"Questões: {len(questions)}; fotos de páginas: {len(package['images'])}",
        f"Questões sem foto da página: {without_photo(package) or 'nenhuma'}",
        "Resultado: " + ", ".join(f"{name} {outcomes[name]}" for name in OUTCOMES if name in outcomes),
        f"Digest: {digest(package)}",
    ]
    return "\n".join(lines)


def without_photo(package) -> str:
    """Números das questões que não têm foto de nenhuma das suas páginas (o app mostra o aviso "sem fonte")."""
    pages = {image["page"] for image in package["images"]}
    missing = [str(q["number"]) for q in package["questions"]
               if not pages.intersection(q.get("sourcePages", [q["page"]] if "page" in q else []))]
    return ", ".join(missing)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Pacote taken-exam-package/v1 (Minhas provas)")
    commands = parser.add_subparsers(dest="command", required=True)
    build_cmd = commands.add_parser("build", help="monta o pacote a partir de <pasta>/exam.json")
    build_cmd.add_argument("folder", type=Path)
    build_cmd.add_argument("--out", type=Path, required=True)
    validate_cmd = commands.add_parser("validate", help="confere um pacote pronto")
    validate_cmd.add_argument("package", type=Path)
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    try:
        if args.command == "build":
            package = build(args.folder)
            args.out.write_bytes(encode(package))
            print(f"Pacote gravado em {args.out}")
        else:
            package = validate(parse_json_bytes(args.package.read_bytes()))
            print("Pacote válido.")
        print(summary(package))
        return 0
    except PackageError as error:
        print("Pacote recusado:", file=sys.stderr)
        for problem in error.problems:
            print(f"- {problem}", file=sys.stderr)
        return 1
    except OSError as error:
        print(f"Erro de arquivo: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
