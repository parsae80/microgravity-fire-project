"""Attach PSI collection links to curated tables and build a filename-to-source manifest.

Run after adding PSI downloads with ``python -m backend.data.psi_sources``. Raw files are
left byte-for-byte unchanged; the manifest maps them to their parent investigation citation.
"""
from __future__ import annotations

import csv
import re
from pathlib import Path

import pandas as pd

from backend.config import BASE_DIR
from backend.data.registry import psi_source_links

PSI_ROOT = BASE_DIR / 'data' / 'nasa_psi'
CLEANED_DIR = PSI_ROOT / 'experiments' / 'cleaned'
MANIFEST_PATH = PSI_ROOT / 'source_manifest.csv'
PSI_ID_RE = re.compile(r'PSI-\d+', re.IGNORECASE)


def _psi_id(path: Path) -> str:
    for part in (path.name, *reversed(path.parts)):
        match = PSI_ID_RE.search(part)
        if match:
            return match.group(0).upper()
    return ''


def update_cleaned_tables() -> int:
    """Add stable source URLs and the original filename to each cleaned table."""
    updated = 0
    for path in sorted(CLEANED_DIR.glob('*.csv')):
        psi_id = _psi_id(path)
        links = psi_source_links(psi_id)
        if not links:
            continue
        try:
            frame = pd.read_csv(path, dtype=str, keep_default_na=False, encoding='utf-8-sig')
        except UnicodeDecodeError:
            frame = pd.read_csv(path, dtype=str, keep_default_na=False, encoding='cp1252')
        defaults = {
            'source_file': path.name,
            'source_url': links['url'],
            'psi_record_url': links['psi_record_url'],
        }
        changed = False
        for column, value in defaults.items():
            if column not in frame:
                frame[column] = value
                changed = True
            else:
                missing = frame[column].astype(str).str.strip().eq('')
                if missing.any():
                    frame.loc[missing, column] = value
                    changed = True
        if changed:
            frame.to_csv(path, index=False, encoding='utf-8')
            updated += 1
    return updated


def write_source_manifest() -> int:
    """Map every downloaded PSI document/table filename to its collection record."""
    paths = sorted(p for p in PSI_ROOT.rglob('*') if p.is_file()
                   and p != MANIFEST_PATH and p.name.lower() != 'readme.md'
                   and not any(part.startswith('.') for part in p.relative_to(PSI_ROOT).parts))
    rows = []
    for path in paths:
        psi_id = _psi_id(path)
        links = psi_source_links(psi_id)
        rows.append({
            'local_path': path.relative_to(BASE_DIR).as_posix(),
            'filename': path.name,
            'psi_id': psi_id,
            'doi': links.get('doi', ''),
            'source_url': links.get('url', ''),
            'psi_record_url': links.get('psi_record_url', ''),
        })
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    with MANIFEST_PATH.open('w', newline='', encoding='utf-8') as handle:
        writer = csv.DictWriter(handle, fieldnames=['local_path', 'filename', 'psi_id', 'doi', 'source_url', 'psi_record_url'])
        writer.writeheader()
        writer.writerows(rows)
    return len(rows)


def main() -> None:
    updated = update_cleaned_tables()
    count = write_source_manifest()
    print(f'Added source links to {updated} cleaned CSVs; indexed {count} downloaded PSI files in {MANIFEST_PATH}.')


if __name__ == '__main__':
    main()
