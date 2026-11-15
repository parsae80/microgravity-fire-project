"""Agent retriever over the local research corpus (data/research/)."""
from __future__ import annotations

import asyncio
import logging
import threading
from pathlib import Path
from typing import Any

from ai_engine.schemas.evidence import EvidenceRecord, RetrievalResult
from backend.rag import index

log = logging.getLogger(__name__)


class LocalCorpusRetriever:
    """Implements ai_engine.rag.interface.ScientificRetriever with backend.rag.index.

    The index is rebuilt automatically when a file under data/research/ is added, changed or
    removed, so dropping in a new Markdown file only needs the next question to pick it up.
    """

    def __init__(self, manifest: Path = index.DEFAULT_MANIFEST, index_path: Path = index.DEFAULT_INDEX,
                 corpus_dir: Path | None = None):
        self.manifest = Path(manifest)
        self.index_path = Path(index_path)
        self.corpus_dir = corpus_dir
        self._lock = threading.Lock()

    def _refresh(self) -> list[str]:
        with self._lock:
            try:
                built = index.ensure_index(self.manifest, self.index_path, self.corpus_dir)
            except Exception as exc:  # A bad file must not take the agent down; report it instead.
                log.exception("Research index rebuild failed")
                return [f"Index rebuild failed ({type(exc).__name__}): {exc}"]
        if built:
            log.info("Rebuilt research index: %s", built)
        return []

    def _search(self, query: str, metadata_filters: dict[str, Any] | None, limit: int) -> RetrievalResult:
        errors = self._refresh()
        if metadata_filters and not set(metadata_filters) <= index.FILTER_KEYS:
            unknown = sorted(set(metadata_filters) - index.FILTER_KEYS)
            return RetrievalResult(query=query, insufficient_evidence=True, errors=errors + [
                f"Unsupported metadata filter keys {unknown}; allowed keys: {sorted(index.FILTER_KEYS)}."])
        hits = index.search(query, kind="passages", limit=limit, metadata_filters=metadata_filters,
                            index_path=self.index_path)
        records = [EvidenceRecord(
            text=hit["text"], source_id=hit["source_id"], source_title=hit["title"], section=hit.get("section"),
            score=hit.get("score"),
            provenance={"source_ref": str(hit["source_ref"]),
                        **({"url": str(hit["url"])} if hit.get("url") else {}),
                        **{str(k): str(v) for k, v in hit.get("metadata", {}).items()}},
            is_mock=False,
        ) for hit in hits]
        if not records:
            errors.append("No passage in the local research corpus matched this query.")
        return RetrievalResult(query=query, records=records, insufficient_evidence=not records, errors=errors)

    async def aretrieve(self, query: str, metadata_filters: dict[str, Any] | None = None,
                        limit: int = 5) -> RetrievalResult:
        return await asyncio.to_thread(self._search, query, metadata_filters, limit)
