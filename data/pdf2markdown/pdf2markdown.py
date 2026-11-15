"""Convert the PDFs in this folder into page-referenced Markdown research files.

Run from the project root:
    python data/pdf2markdown/pdf2markdown.py

Converted Markdown is written beside the PDFs in data/pdf2markdown/ for review.
Move approved Markdown files into data/research/ when they are ready to be indexed.
Requires PyMuPDF (pymupdf), listed in backend/requirements.txt.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

try:
    import fitz  # type: ignore[import-not-found]
except ImportError as exc:  # pragma: no cover - depends on local environment
    raise SystemExit(
        "PyMuPDF is required. Install it with: python -m pip install pymupdf"
    ) from exc


PDF_DIR = Path(__file__).resolve().parent
DEFAULT_OUTPUT_DIR = PDF_DIR


def _yaml_string(value: str) -> str:
    """Quote a string safely for the simple YAML front matter used by the indexer."""
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ") + '"'


def _document_id(stem: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", stem.casefold()).strip("-")
    return f"nasa-glenn-{slug}"


def convert_pdf(pdf_path: Path, output_dir: Path, *, overwrite: bool = False) -> Path:
    """Extract selectable PDF text, preserving page boundaries in Markdown."""
    output_path = output_dir / f"{pdf_path.stem}.md"
    if output_path.exists() and not overwrite:
        raise FileExistsError(f"Output already exists (use --overwrite): {output_path}")

    with fitz.open(pdf_path) as pdf:
        metadata = pdf.metadata or {}
        title = (metadata.get("title") or "").strip() or pdf_path.stem.replace("-", " ").replace("_", " ").title()
        lines = [
            "---",
            f"title: {_yaml_string(title)}",
            f"document_id: {_yaml_string(_document_id(pdf_path.stem))}",
            f"source: {_yaml_string('Local PDF: ' + pdf_path.name)}",
            "publisher: NASA Glenn Research Center",
            "---",
            "",
            f"# {title}",
            "",
            f"Source PDF: `{pdf_path.name}`",
            "",
        ]

        extracted_pages = 0
        for page_number, page in enumerate(pdf, start=1):
            text = page.get_text("text", sort=True).strip()
            if not text:
                continue
            lines.extend((f"## Page {page_number}", "", text, ""))
            extracted_pages += 1

    if extracted_pages == 0:
        raise ValueError(f"No selectable text found in {pdf_path.name}; OCR is needed for scanned PDFs.")

    output_dir.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(lines), encoding="utf-8")
    return output_path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf", action="append", metavar="NAME",
                        help="Convert only this PDF filename (repeat --pdf for multiple files); default: all PDFs")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
                        help=f"Markdown destination (default: {DEFAULT_OUTPUT_DIR})")
    parser.add_argument("--overwrite", action="store_true", help="Replace existing Markdown outputs")
    args = parser.parse_args()

    pdfs = sorted(PDF_DIR.glob("*.pdf"))
    if not pdfs:
        print(f"No PDF files found in {PDF_DIR}")
        return 0

    if args.pdf:
        by_name = {path.name.casefold(): path for path in pdfs}
        selected = []
        missing = []
        for name in args.pdf:
            filename = Path(name).name
            if not filename.casefold().endswith(".pdf"):
                filename += ".pdf"
            match = by_name.get(filename.casefold())
            if match is None:
                missing.append(name)
            elif match not in selected:
                selected.append(match)
        if missing:
            print(f"PDF filename(s) not found in {PDF_DIR}: {', '.join(missing)}", file=sys.stderr)
            return 2
        pdfs = selected

    failures = 0
    for pdf_path in pdfs:
        try:
            result = convert_pdf(pdf_path, args.output_dir, overwrite=args.overwrite)
            print(f"Converted {pdf_path.name} -> {result}")
        except Exception as exc:
            failures += 1
            print(f"Skipped {pdf_path.name}: {exc}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
