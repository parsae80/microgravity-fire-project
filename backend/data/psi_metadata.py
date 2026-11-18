"""Read NASA PSI investigation metadata (ISA-Tab i_Investigation.txt files) and publish it.

Each PSI landing page offers an i_Investigation.txt with the dataset DOI, objective, approach, hypothesis,
research impacts and the study's publication list. Save them as data/nasa_psi/documents/PSI-<id>_i_Investigation.txt.

- metadata_by_investigation() feeds the dashboard API (investigation cards, Safety Systems reading lists).
- `python -m backend.data.psi_metadata` writes one Markdown page per investigation to
  data/nasa_psi/documents/investigations/, with the DOI as its url, so Prometheus AI can search and cite it.
  The raw .txt files are skipped by the RAG indexer to avoid duplicate passages.
"""
from __future__ import annotations

import csv
import io
import re
import sys
from functools import lru_cache
from pathlib import Path

from backend.config import BASE_DIR
from backend.data.registry import PSI_IDS, REGISTRY

DOCUMENTS_DIR = BASE_DIR / 'data' / 'nasa_psi' / 'documents'
PAGES_DIR = DOCUMENTS_DIR / 'investigations'


def _clean(text: str) -> str:
    return ' '.join(str(text).replace('""', '"').strip().strip('"').split())


def parse(path: Path) -> dict:
    rows: dict[str, list[str]] = {}
    for row in csv.reader(io.StringIO(path.read_text(encoding='utf-8', errors='replace')), delimiter='\t'):
        if row and row[0].strip():
            rows.setdefault(row[0].strip(), [c.strip() for c in row[1:]])
    first = lambda key: _clean((rows.get(key) or [''])[0])
    titles = rows.get('Study Publication Title', [])
    authors = rows.get('Study Publication Author List', [])
    dois = rows.get('Study Publication DOI', [])
    links = rows.get('Comment[Study Publication Link]', [])
    publications = []
    for i, title in enumerate(titles):
        if not title.strip():
            continue
        doi = dois[i].strip() if i < len(dois) else ''
        link = (links[i].strip() if i < len(links) else '') or (f'https://doi.org/{doi}' if doi else '')
        publications.append({'title': _clean(title), 'authors': _clean(authors[i]) if i < len(authors) else '',
                             'doi': doi or None, 'url': link or None})
    psi_id = first('Study Identifier')
    return {
        'psi_id': psi_id, 'title': first('Study Title'), 'acronym': first('Comment[Investigation Acronym]'),
        'doi': first('Comment[DOI]') or None, 'objective': first('Comment[Objective]') or None,
        'approach': first('Comment[Approach]') or None, 'hypothesis': first('Comment[Hypothesis]') or None,
        'research_impacts': first('Comment[Research Impacts]') or None,
        'start_date': first('Comment[Investigation Start Date]') or None,
        'end_date': first('Comment[Investigation End Date]') or None,
        'flight_platform': first('Comment[Flight Platform]') or None,
        'hardware': first('Comment[Experiment Hardware]') or None,
        'keywords': [k for k in rows.get('Study Design Type', []) if k.strip()],
        'publications': publications, 'source_file': path.name,
    }


def _stamp() -> tuple:
    return tuple(sorted((p.name, p.stat().st_mtime) for p in DOCUMENTS_DIR.glob('*_i_Investigation.txt')))


@lru_cache(maxsize=2)
def _load(stamp: tuple) -> dict[str, dict]:
    by_psi = {}
    for path in sorted(DOCUMENTS_DIR.glob('*_i_Investigation.txt')):
        meta = parse(path)
        if meta['psi_id']:
            by_psi[meta['psi_id']] = meta
    return by_psi


def metadata_by_psi() -> dict[str, dict]:
    return _load(_stamp())


def metadata_by_investigation() -> dict[str, dict]:
    """Registry investigation id -> PSI metadata (when its i_Investigation.txt has been downloaded)."""
    by_psi = metadata_by_psi()
    return {inv: by_psi[psi] for inv, psi in PSI_IDS.items() if psi in by_psi}


def _page(meta: dict) -> str:
    investigations = [inv for inv, psi in PSI_IDS.items() if psi == meta['psi_id']]
    url = f"https://doi.org/{meta['doi']}" if meta['doi'] else 'https://psi.nasa.gov/'
    lines = ['---', f"title: {meta['title'] or meta['acronym']} ({meta['psi_id']}) – NASA PSI investigation page",
             f'url: {url}', f"document_id: {meta['psi_id'].lower()}-investigation",
             f"investigation_id: {investigations[0] if investigations else meta['acronym']}", 'source: NASA Physical Sciences Informatics',
             '---', '', f"# {meta['title']} ({meta['acronym']}, {meta['psi_id']})", '',
             f"Dataset DOI: {meta['doi'] or 'not listed'}. Flight platform: {meta['flight_platform'] or 'not listed'}. "
             f"Hardware: {meta['hardware'] or 'not listed'}. Dates listed by PSI: {meta['start_date'] or '?'} to {meta['end_date'] or '?'}.", '']
    for heading, key in (('Objective', 'objective'), ('Approach', 'approach'), ('Hypothesis', 'hypothesis'),
                         ('Research impacts', 'research_impacts')):
        if meta[key]:
            lines += [f'## {heading}', '', meta[key], '']
    if meta['keywords']:
        lines += ['## Keywords', '', ', '.join(meta['keywords']), '']
    if meta['publications']:
        lines += ['## Publications', '']
        lines += [f"- {p['title']}" + (f" — {p['authors']}" if p['authors'] else '') + (f" ({p['url']})" if p['url'] else '')
                  for p in meta['publications']]
        lines.append('')
    return '\n'.join(lines)


def write_pages() -> list[Path]:
    PAGES_DIR.mkdir(parents=True, exist_ok=True)
    written = []
    for meta in metadata_by_psi().values():
        slug = re.sub(r'[^a-z0-9]+', '-', (meta['acronym'] or meta['title']).lower()).strip('-')
        path = PAGES_DIR / f"{meta['psi_id']}-{slug}.md"
        path.write_text(_page(meta), encoding='utf-8')
        written.append(path)
    return written


if __name__ == '__main__':
    for page in write_pages():
        print('wrote', page.relative_to(BASE_DIR))
    known = {psi for psi in metadata_by_psi()}
    missing = sorted({psi for inv, psi in PSI_IDS.items() if REGISTRY[inv].status == 'archived'} - known,
                     key=lambda p: int(p.split('-')[1]))
    print('PSI metadata still to download:', ', '.join(missing) or 'none')
    sys.exit(0)
