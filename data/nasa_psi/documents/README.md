# NASA PSI documents

PDFs, Markdown and text from NASA Physical Sciences Informatics (https://psi.nasa.gov) investigation
pages. Everything here is indexed for Freefall AI automatically (this README is skipped).

One folder per PSI ID:

```
documents/
├── PSI-25/            BASS-II
│   ├── page.md        objectives, approach, hypothesis, results copied from the PSI page
│   ├── engineering-requirements.pdf
│   └── results-paper.pdf
└── PSI-101/           SAME-R
```

- PDFs can be added as they are; they are split into passages by page.
- For a clickable source link, convert to Markdown with a front-matter header:

```
---
title: Burning and Suppression of Solids II (BASS-II) – PSI page
url: https://doi.org/<DOI from the PSI page>
document_id: psi-25-bass-ii-page
investigation_id: BASS-II
---
```

Experimental tables do not go here; they belong in `../experiments/raw/`.
