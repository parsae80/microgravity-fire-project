from __future__ import annotations

from typing import Any, Protocol

from ai_engine.schemas.evidence import EvidenceRecord, RetrievalResult


class ScientificRetriever(Protocol):
    async def aretrieve(self, query: str, metadata_filters: dict[str, Any] | None = None,
                        limit: int = 5) -> RetrievalResult: ...


class LlamaIndexRetriever:
    """Adapter around a LlamaIndex async retriever; indexing stays external."""

    def __init__(self, retriever: Any):
        self.retriever = retriever

    async def aretrieve(self, query: str, metadata_filters: dict[str, Any] | None = None,
                        limit: int = 5) -> RetrievalResult:
        try:
            active_retriever = self.retriever
            filters = None
            if metadata_filters:
                from llama_index.core.vector_stores import MetadataFilters, MetadataFilter, FilterOperator
                filters = MetadataFilters(filters=[
                    MetadataFilter(key=k, value=v, operator=FilterOperator.EQ) for k, v in metadata_filters.items()
                ])
            if hasattr(active_retriever, "as_retriever"):
                kwargs = {"similarity_top_k": limit}
                if filters is not None:
                    kwargs["filters"] = filters
                active_retriever = active_retriever.as_retriever(**kwargs)
            elif filters is not None and hasattr(active_retriever, "with_filters"):
                active_retriever = active_retriever.with_filters(filters)
            elif filters is not None and hasattr(active_retriever, "aretrieve_with_filters"):
                nodes = await active_retriever.aretrieve_with_filters(query, filters, limit=limit)
                active_retriever = None
            elif filters is not None:
                raise TypeError("Metadata filters require an index or a retriever with filter support.")
            if active_retriever is not None:
                nodes = await active_retriever.aretrieve(query)
            items: list[EvidenceRecord] = []
            for item in nodes[:limit]:
                node = item.node if hasattr(item, "node") else item
                meta = dict(getattr(node, "metadata", {}) or {})
                items.append(EvidenceRecord(
                    text=node.get_content(), source_id=str(meta.get("source_id", meta.get("file_name", "unknown"))),
                    source_title=str(meta.get("document_title", meta.get("file_name", "Untitled source"))),
                    section=meta.get("section"), score=getattr(item, "score", None),
                    provenance={str(k): str(v) for k, v in meta.items()}, is_mock=bool(meta.get("is_mock", False)),
                ))
            return RetrievalResult(query=query, records=items, insufficient_evidence=not items)
        except Exception as exc:
            return RetrievalResult(query=query, insufficient_evidence=True,
                                   errors=[f"Retrieval failed ({type(exc).__name__}): {exc}"])


class MockScientificRetriever:
    """Clearly labeled sample-only retrieval for local wiring and tests."""

    _documents = [EvidenceRecord(
        text=("MOCK DOCUMENT: This example demonstrates retrieval wiring only. It makes no claim about NASA "
              "combustion experiments or measured values. Replace it with sourced PSI/NTRS records."),
        source_id="mock://scientific-example/001", source_title="Mock scientific document (not NASA data)",
        section="Retrieval interface example", score=0.99,
        provenance={"dataset": "synthetic demo", "notice": "not scientific evidence"}, is_mock=True,
    )]

    async def aretrieve(self, query: str, metadata_filters: dict[str, Any] | None = None,
                        limit: int = 5) -> RetrievalResult:
        del metadata_filters
        terms = {word.lower() for word in query.split() if len(word) > 3}
        hits = [doc.model_copy() for doc in self._documents if terms]
        return RetrievalResult(query=query, records=hits[:limit], insufficient_evidence=not hits,
                               errors=[] if hits else ["No mock source matched; no scientific records are configured."])
