"""Source-attributed text retrieval. Returns [] until an actual corpus is indexed."""
from __future__ import annotations
from backend.rag.index import search

def retrieve(query: str, k: int = 4, metadata_filters: dict | None = None) -> list[dict]:
    return search(query,kind='passages',limit=k,metadata_filters=metadata_filters)
