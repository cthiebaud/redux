#!/usr/bin/env python3
"""Stamp today's date into last-updated.json, run by .githooks/pre-commit
on every commit so the site's "last updated" footer never goes stale.
Just the ISO date -- index.html fetches this file and formats it per
language itself (Intl.DateTimeFormat already knows each locale's month
names and date order), so this script doesn't need to.
"""
import json
from datetime import date
from pathlib import Path


def main():
    repo_root = Path(__file__).resolve().parent.parent
    path = repo_root / "last-updated.json"
    path.write_text(json.dumps({"date": date.today().isoformat()}) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
