# NASA PSI documents

PDFs, Markdown and text from NASA Physical Sciences Informatics (https://psi.nasa.gov) investigation
pages. Documents here are indexed automatically. PSI files are linked to their parent investigation
DOI and browseable record URL based on the `PSI-<id>` in the filename. The exact filename is retained
as provenance because PSI attachments generally share their investigation's DOI.

One folder per PSI ID:

```
documents/
├── PSI-25/            BASS-II
│   ├── page.md        objectives, approach, hypothesis, results copied from the PSI page
│   ├── engineering-requirements.pdf
│   └── results-paper.pdf
└── PSI-101/           SAME-R
```

- PDFs can be added as they are; they are split into passages by page. For other NASA documents,
  add their own NASA NTRS or DOI link when the document has one.
- For a clickable source link, convert to Markdown with a front-matter header:

```
---
title: Burning and Suppression of Solids II (BASS-II) – PSI page
url: https://doi.org/<DOI from the PSI page>
psi_record_url: https://psi.nasa.gov/physci/repo/data/investigations/PSI-25
document_id: psi-25-bass-ii-page
investigation_id: BASS-II
---
```

Raw downloads remain unchanged. After adding files or updating the PSI downloads, run
`python -m backend.data.psi_sources` to refresh `data/nasa_psi/source_manifest.csv` and add
`source_file`, `source_url`, and `psi_record_url` columns to cleaned experiment tables.

Experimental tables do not go here; they belong in `../experiments/raw/`.
