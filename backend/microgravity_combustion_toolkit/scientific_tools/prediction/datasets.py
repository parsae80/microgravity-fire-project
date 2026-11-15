"""Versioned local JSON evidence bundles. No fabricated NASA data are included.

Server operators, NOT LLM tool arguments, choose the bundle path to load.
Importing source formats (NASA PSI, CSV, video metadata) requires a reviewed
mapping step and must preserve run IDs and observation provenance.
"""
from __future__ import annotations

import json
from pathlib import Path
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .cool_flame import CoolFlameObservation
from .coefficient_transfer import ValidatedTransferWindow


class EvidenceBundle(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    bundle_id: str = Field(min_length=1)
    bundle_version: str = Field(min_length=1)
    source_dataset_ids: tuple[str, ...] = ()
    observations: tuple[CoolFlameObservation, ...] = ()
    transfer_windows: tuple[ValidatedTransferWindow, ...] = ()
    mapping_notes: str = Field(min_length=1)

    @model_validator(mode="after")
    def check_record_ids(self) -> "EvidenceBundle":
        obs_ids = [(o.source_id, o.run_id) for o in self.observations]
        if len(obs_ids) != len(set(obs_ids)):
            raise ValueError("Duplicate source/run IDs in evidence observations.")
        window_ids = [w.window_id for w in self.transfer_windows]
        if len(window_ids) != len(set(window_ids)):
            raise ValueError("Duplicate coefficient-transfer window IDs.")
        if self.transfer_windows and not self.source_dataset_ids:
            raise ValueError("Transfer windows require source dataset IDs.")
        for w in self.transfer_windows:
            if not set(w.dataset_ids) <= set(self.source_dataset_ids):
                raise ValueError(f"Window {w.window_id} cites unlisted dataset IDs.")
        return self


def load_evidence_bundle(path: str | Path) -> EvidenceBundle:
    """Operator-only import of previously curated normalized JSON records."""
    p = Path(path)
    # Do not execute files or follow arbitrary URLs; source interpretation is an offline ETL task.
    if p.suffix.lower() != ".json" or p.stat().st_size > 16 * 1024 * 1024:
        raise ValueError("Evidence bundle must be a local JSON file of at most 16 MiB.")
    return EvidenceBundle.model_validate_json(p.read_text(encoding="utf-8"))


EMPTY_BUNDLE = EvidenceBundle(
    bundle_id="unconfigured", bundle_version="0", mapping_notes="No experimental bundle loaded."
)
