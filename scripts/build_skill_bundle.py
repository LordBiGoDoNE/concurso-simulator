#!/usr/bin/env python3
"""Gera o catálogo canônico da skill de extração e o zip baixado pela área "Minhas provas".

    python -I scripts/build_skill_bundle.py            # regrava catálogo e zip
    python -I scripts/build_skill_bundle.py --check    # falha se algo divergir

O catálogo (``references/catalog.json`` e ``references/catalog.md``) vem dos enums Java
``Discipline``, ``Topic`` e ``TargetRole``; o zip vem da pasta da skill, em ordem fixa e
com data fixa, para que o mesmo conteúdo gere sempre os mesmos bytes.
"""

from __future__ import annotations

import argparse
import io
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills" / "taken-exam-extraction"
DOMAIN = ROOT / "backend" / "src" / "main" / "java" / "br" / "com" / "concursosimulator" / "questionbank" / "domain"
BUNDLE = ROOT / "frontend" / "public" / "downloads" / "taken-exam-extraction.zip"
ZIP_ROOT = "taken-exam-extraction"
FIXED_TIME = (1980, 1, 1, 0, 0, 0)

_PAIR = re.compile(r'^\s*([A-Z_]+)\("([^"]+)",\s*"([^"]+)"\)[,;]', re.MULTILINE)
_TOPIC = re.compile(r'^\s*([A-Z]\d{2})\(([A-Z_]+),\s*"([^"]+)"\)[,;]', re.MULTILINE)


def read_catalog(domain: Path = DOMAIN):
    disciplines = _PAIR.findall((domain / "Discipline.java").read_text(encoding="utf-8"))
    roles = _PAIR.findall((domain / "TargetRole.java").read_text(encoding="utf-8"))
    topics = _TOPIC.findall((domain / "Topic.java").read_text(encoding="utf-8"))
    if not disciplines or not roles or not topics:
        raise SystemExit("enums do catálogo não encontrados")
    discipline_id = {constant: ident for constant, ident, _ in disciplines}
    return {
        "disciplines": [{"id": ident, "title": title} for _, ident, title in disciplines],
        "topics": [
            {"id": ident, "disciplineId": discipline_id[constant], "title": title}
            for ident, constant, title in topics
        ],
        "roles": [{"id": ident, "title": title} for _, ident, title in roles],
    }


def catalog_json(catalog) -> bytes:
    return (json.dumps(catalog, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def catalog_markdown(catalog) -> bytes:
    lines = [
        "# Catálogo canônico",
        "",
        "Gerado por `scripts/build_skill_bundle.py` a partir do app. Não edite à mão.",
        "",
        "Use estes IDs em `canonicalDisciplineId`, `canonicalTopicId` e `canonicalRoleId`",
        "quando o assunto da prova corresponder a um deles. Se nenhum corresponder, crie um",
        "assunto próprio sem o campo canônico: ele aparece no diagnóstico, mas sem aula,",
        "prática ou simulado ligados.",
        "",
        "## Cargos",
        "",
        "| canonicalRoleId | Cargo |",
        "| --- | --- |",
    ]
    lines += [f"| `{r['id']}` | {r['title']} |" for r in catalog["roles"]]
    for discipline in catalog["disciplines"]:
        lines += [
            "",
            f"## {discipline['title']} (`{discipline['id']}`)",
            "",
            "| canonicalTopicId | Assunto |",
            "| --- | --- |",
        ]
        lines += [
            f"| `{t['id']}` | {t['title']} |"
            for t in catalog["topics"]
            if t["disciplineId"] == discipline["id"]
        ]
    return ("\n".join(lines) + "\n").encode("utf-8")


def skill_files(skill: Path = SKILL):
    """Arquivos da skill ignorando caches, ordenados pelo caminho relativo POSIX (ordem por código).

    Não ordenar objetos ``Path``: no Windows a comparação ignora maiúsculas e no Linux não, e o
    zip gerado em um sistema divergiria do reconstruído no outro.
    """
    files = []
    for path in skill.rglob("*"):
        relative = path.relative_to(skill).as_posix()
        if path.is_dir() or "__pycache__" in relative.split("/") or relative.endswith(".pyc"):
            continue
        files.append((relative, path.read_bytes()))
    return sorted(files, key=lambda item: item[0])


def build_zip(files) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for relative, data in files:
            info = zipfile.ZipInfo(f"{ZIP_ROOT}/{relative}", date_time=FIXED_TIME)
            info.external_attr = (0o755 if relative.endswith(".py") else 0o644) << 16
            info.create_system = 3
            archive.writestr(info, data)
    return buffer.getvalue()


def outputs(root: Path = ROOT):
    """Arquivos gerados e seus bytes esperados, na ordem em que devem ser gravados."""
    skill = root / "skills" / "taken-exam-extraction"
    domain = root / DOMAIN.relative_to(ROOT)
    catalog = read_catalog(domain)
    expected = [
        (skill / "references" / "catalog.json", catalog_json(catalog)),
        (skill / "references" / "catalog.md", catalog_markdown(catalog)),
    ]
    return expected, skill, root / BUNDLE.relative_to(ROOT)


def run(check: bool, root: Path = ROOT) -> list[str]:
    expected, skill, bundle = outputs(root)
    stale = []
    for path, data in expected:
        if not path.is_file() or path.read_bytes() != data:
            stale.append(path.relative_to(root).as_posix())
            if not check:
                path.write_bytes(data)
    archive = build_zip(skill_files(skill))
    if not bundle.is_file() or bundle.read_bytes() != archive:
        stale.append(bundle.relative_to(root).as_posix())
        if not check:
            bundle.parent.mkdir(parents=True, exist_ok=True)
            bundle.write_bytes(archive)
    return stale


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="só confere; falha se algo divergir")
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    stale = run(args.check)
    if args.check and stale:
        print("Desatualizado (rode scripts/build_skill_bundle.py):", file=sys.stderr)
        for name in stale:
            print(f"- {name}", file=sys.stderr)
        return 1
    print("Atualizado." if stale else "Sem mudança.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
