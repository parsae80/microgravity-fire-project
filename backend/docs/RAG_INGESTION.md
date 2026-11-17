# Sourced scientific document and image-caption indexing

**Status:** Implemented **small-corpus lexical search** over `data/research/` and `data/nasa_psi/documents/`, stored in `artifacts/research.sqlite`. The agent's retriever rebuilds the index automatically when a corpus file changes; `python -m backend.rag.index` rebuilds it manually. BGE-M3, Qdrant, SigLIP 2, Qwen3-VL and video frame extraction are **not included**.

## Why this baseline exists

The corpus holds PSI investigation documents and PDFs plus selected research Markdown, but no experiment images, videos or verified caption metadata. A safe retrieval service cannot fabricate these assets. This version can index *your own source-attributed* files, keep original captions intact, and let the agent retrieve their text without inventing sources.

## Prepare `data/research/manifest.json`

NASA PSI documents (PDFs, page text, one folder per PSI ID) go in `data/nasa_psi/documents/`; they are indexed together with `data/research/` (see that folder's README).

Place locally verified source documents and images under `data/research/`. Write a manifest using actual source references:

```json
{
  "documents": [
    {
      "document_id": "your_verified_document_id",
      "title": "Title copied from original source",
      "path": "reports/your_source.pdf",
      "source_ref": "ACTUAL_SOURCE_URL_OR_IDENTIFIER",
      "metadata": {"investigation_id": "FLEX"}
    }
  ],
  "figures": [
    {
      "figure_id": "your_verified_figure_id",
      "document_id": "your_verified_document_id",
      "image_path": "figures/your_original_image.png",
      "original_caption": "THE EXACT ORIGINAL AUTHOR-WRITTEN CAPTION",
      "source_ref": "ACTUAL_SOURCE_URL_OR_IDENTIFIER",
      "page": 4,
      "metadata": {"investigation_id": "FLEX"}
    }
  ]
}
```

**The values above are manifest-format placeholders, not claims about any NASA document.** Replace them with actual sources before indexing. Only assign test-specific metadata after verifying the figure-to-test relationship. Note publication and image usage rights separately.

## Build and search

```bash
python -m backend.rag.index
curl -G http://127.0.0.1:8000/api/figures --data-urlencode 'q=droplet flame'
```

Output index: `artifacts/research.sqlite`. On a missing index or no matches, all retrieval tools return **no_data**, not mock NASA passages.

### Implementation details

- PDFs: PyMuPDF extracts text per page (which is not guaranteed perfect for formulas/tables). `.txt` and `.md` are also supported.
- Chunks: approximately 800 characters, with 100-character overlap, within each Markdown section or PDF page.
- Figures: index exactly the supplied `original_caption`, source, image path, page, verified metadata; no automatic vision-generated replacement.
- Retrieval: simple lexical token overlap with exact metadata filtering; this is an MVP for a small trusted corpus only. It is **not semantic** and does not use image pixel vectors.
- Assets: `/api/figures/{id}/asset` serves only manifest-enumerated local PNG/JPG/WEBP/GIF paths within the data directory.
- Future: move to Qdrant metadata-first BGE-M3 dense/sparse and independent SigLIP image embeddings, rerank captions with BGE Reranker, and invoke a VLM only for selected image interpretation. Preserve source identity, permissions and original captions.

**Note:** The figure API resolves the default manifest path. If you build an index from a custom path during experimentation, copy the validated manifest/assets into `data/research/` before serving them with FastAPI.
