#!/usr/bin/env python3
"""Stamp today's date into shared.js's ALERTE_LAST_UPDATED_BY_LANG, run by
.githooks/pre-commit on every commit so the site's displayed "last updated"
date never goes stale. Scoped to that one block specifically, not a blind
`en: '...'` replace, since other i18n dictionaries in the same file reuse
those language keys for unrelated strings.
"""
import re
from datetime import date
from pathlib import Path

EN_MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]
FR_MONTHS = [
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre",
]
IT_MONTHS = [
    "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
    "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
]
DE_MONTHS = [
    "Januar", "Februar", "März", "April", "Mai", "Juni",
    "Juli", "August", "September", "Oktober", "November", "Dezember",
]
ES_MONTHS = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

BLOCK_RE = re.compile(
    r"(const ALERTE_LAST_UPDATED_BY_LANG = \{)(.*?)(\n\};)", re.DOTALL
)


def main():
    repo_root = Path(__file__).resolve().parent.parent
    path = repo_root / "shared.js"
    text = path.read_text(encoding="utf-8")

    today = date.today()
    m, d, y = today.month - 1, today.day, today.year
    strings = {
        "en": f"Last updated: {EN_MONTHS[m]} {d}, {y}.",
        "fr": f"Dernière mise à jour : {d} {FR_MONTHS[m]} {y}.",
        "it": f"Ultimo aggiornamento: {d} {IT_MONTHS[m]} {y}.",
        "de": f"Letzte Aktualisierung: {d}. {DE_MONTHS[m]} {y}.",
        "es": f"Última actualización: {d} de {ES_MONTHS[m]} de {y}.",
    }

    match = BLOCK_RE.search(text)
    if not match:
        raise SystemExit("update_last_updated.py: ALERTE_LAST_UPDATED_BY_LANG block not found")

    block = match.group(2)
    for lang, value in strings.items():
        block = re.sub(rf"(\n\s*{lang}: )'[^']*'", lambda mm: mm.group(1) + f"'{value}'", block)

    text = text[: match.start(2)] + block + text[match.end(2):]
    path.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
