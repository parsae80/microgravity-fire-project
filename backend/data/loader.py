"""Load curated PSI CSVs with per-action provenance; never invent measurements.

Only explicit *_pct columns are percentages. 'x_o2' is always a fraction.
Rows with unsupported/unknown investigation IDs are kept but flagged.
"""
from __future__ import annotations
from dataclasses import dataclass, field, asdict
from functools import lru_cache
from pathlib import Path
import math
import re
import pandas as pd
from backend.config import DATA_DIR, PSI_TO_KPA, ATM_TO_KPA
from backend.data.registry import REGISTRY, psi_source_links

# record_type: 'test' (one experiment run) or a summary row such as 'test_day', 'condition_summary',
# 'session' or 'maintenance'. Only 'test' rows count as tests.
COLUMNS = ['test_id','investigation_id','series_id','record_type','source_ref','source_file','source_url','psi_record_url','family','hardware','platform','fuel_name','fuel_phase','material_class','x_o2','burner_x_o2','x_co2','x_he','x_n2','x_ar','x_xe','pressure_kpa','flow_cm_s','flow_direction','d0_mm','thickness_mm','density_kg_m3','gravity_g','oxygen_location','outcome_burned','outcome_extinguished','k_mm2_s','spread_rate_mm_s','fuel_flow_mg_s','fuel_fraction','d_ext_mm','o2_flow_mg_s','burn_time_s','flow_cm_s_values','spread_rate_mm_s_values','test_end','flame_color','adiabatic_flame_temp_k','stoichiometric_mixture_fraction']
NUMERIC = ['x_o2','burner_x_o2','x_co2','x_he','x_n2','x_ar','x_xe','pressure_kpa','flow_cm_s','d0_mm','thickness_mm','density_kg_m3','gravity_g','outcome_burned','outcome_extinguished','k_mm2_s','spread_rate_mm_s','fuel_flow_mg_s','fuel_fraction','d_ext_mm','o2_flow_mg_s','burn_time_s','adiabatic_flame_temp_k','stoichiometric_mixture_fraction']
FRACTIONS = ['x_o2','burner_x_o2','x_co2','x_he','x_n2','x_ar','x_xe','fuel_fraction','stoichiometric_mixture_fraction']
NONNEGATIVE = ['adiabatic_flame_temp_k','fuel_flow_mg_s','o2_flow_mg_s','d_ext_mm','burn_time_s','pressure_kpa','d0_mm','thickness_mm','density_kg_m3','gravity_g','k_mm2_s','spread_rate_mm_s']

@dataclass(frozen=True)
class ProvenanceEntry:
    source_file: str
    action: str
    detail: str
    affected_rows: int = 0
    def to_dict(self): return asdict(self)

@dataclass
class TestCollection:
    tests: pd.DataFrame
    provenance: list[ProvenanceEntry] = field(default_factory=list)
    sources: list[str] = field(default_factory=list)

def load_tests(data_dir: str | Path | None = None) -> TestCollection:
    """Return the curated tests, parsed once and cached in memory.

    Parsing every CSV takes ~0.3 s locally and >1 s on a small cloud CPU, and almost every dashboard
    route calls this, so the parsed result is cached. The cache key includes each file's modification
    time and size, so editing or re-importing a CSV is picked up on the next call. Callers get their own
    copy of the DataFrame and lists, so code that adds columns cannot change the cached data.
    """
    directory = (Path(data_dir) if data_dir is not None else DATA_DIR).resolve()
    paths = sorted(directory.glob('*.csv')) if directory.is_dir() else []
    stamp = tuple((p.name, p.stat().st_mtime_ns, p.stat().st_size) for p in paths)
    cached = _load_tests_cached(str(directory), stamp)
    return TestCollection(tests=cached.tests.copy(), provenance=list(cached.provenance), sources=list(cached.sources))


@lru_cache(maxsize=4)
def _load_tests_cached(directory: str, stamp: tuple) -> TestCollection:
    # `stamp` only invalidates the cache; the files are re-listed here.
    return _parse_tests(Path(directory))


def _parse_tests(directory: Path) -> TestCollection:
    paths = sorted(directory.glob('*.csv')) if directory.is_dir() else []
    provenance: list[ProvenanceEntry] = []
    tables = []
    for path in paths:
        try:
            df = pd.read_csv(path, dtype={'test_id':str,'investigation_id':str,'series_id':str,'source_ref':str}, low_memory=False)
        except (OSError, pd.errors.ParserError, UnicodeDecodeError, ValueError) as exc:
            provenance.append(ProvenanceEntry(str(path), 'read_error', str(exc)))
            continue
        if not {'investigation_id','test_id'} <= set(df):
            provenance.append(ProvenanceEntry(str(path),'schema_error','Missing test_id/investigation_id',len(df)))
            continue
        if df.empty:
            provenance.append(ProvenanceEntry(str(path),'empty_file','No rows'))
            continue
        df['investigation_id'] = df['investigation_id'].astype('string').str.strip()
        df['test_id'] = df['test_id'].astype('string').str.strip()
        # Explicit unit names have priority, no guessing whether a fraction is a percent.
        if 'x_o2' not in df and 'ambient_x_o2' in df:
            df['x_o2']=df['ambient_x_o2']
            provenance.append(ProvenanceEntry(str(path),'explicit_ambient_oxygen','ambient_x_o2 mapped to x_o2',int(df['x_o2'].notna().sum())))
        for col in FRACTIONS:
            pct = f'{col}_pct'
            if col not in df and pct in df:
                df[col] = pd.to_numeric(df[pct], errors='coerce') / 100
                provenance.append(ProvenanceEntry(str(path),'unit_conversion',f'{pct} -> {col} fraction',int(df[col].notna().sum())))
        if 'pressure_kpa' not in df:
            if 'pressure_psi' in df:
                df['pressure_kpa'] = pd.to_numeric(df['pressure_psi'],errors='coerce') * PSI_TO_KPA
                provenance.append(ProvenanceEntry(str(path),'unit_conversion','pressure_psi -> pressure_kpa',int(df['pressure_kpa'].notna().sum())))
            elif 'pressure_atm' in df:
                df['pressure_kpa'] = pd.to_numeric(df['pressure_atm'],errors='coerce') * ATM_TO_KPA
                provenance.append(ProvenanceEntry(str(path),'unit_conversion','pressure_atm -> pressure_kpa',int(df['pressure_kpa'].notna().sum())))
            elif 'pressure_k' in df: # old schema typo; explicit audit trail
                df['pressure_kpa'] = pd.to_numeric(df['pressure_k'],errors='coerce')
                provenance.append(ProvenanceEntry(str(path),'legacy_column','pressure_k interpreted as pressure_kpa',int(df['pressure_kpa'].notna().sum())))
        for col in COLUMNS:
            if col not in df: df[col] = pd.NA
        df['source_file'] = path.name
        file_psi = re.match(r'(PSI-\d+)', path.name, flags=re.IGNORECASE)
        if file_psi:
            links = psi_source_links(file_psi.group(1).upper())
            if links:
                df['source_url'] = df['source_url'].fillna(links['url']).replace('', links['url'])
                df['psi_record_url'] = df['psi_record_url'].fillna(links['psi_record_url']).replace('', links['psi_record_url'])
        df['record_type'] = df['record_type'].fillna('test')
        for col in NUMERIC:
            original = df[col].copy()
            df[col] = pd.to_numeric(df[col], errors='coerce')
            count = int((original.notna() & df[col].isna()).sum())
            if count: provenance.append(ProvenanceEntry(str(path),'invalid_number',col,count))
            invalid = ~df[col].isna() & ~df[col].map(lambda v: math.isfinite(float(v)) if pd.notna(v) else True)
            if col in FRACTIONS or col in ('outcome_burned','outcome_extinguished'):
                invalid |= df[col].notna() & ~df[col].between(0,1)
            if col in NONNEGATIVE:
                invalid |= df[col].notna() & (df[col]<0)
            if col in ('d0_mm','thickness_mm','density_kg_m3'):
                invalid |= df[col].notna() & (df[col] == 0)
            if col in ('outcome_burned','outcome_extinguished'):
                invalid |= df[col].notna() & ~df[col].isin((0,1))
            count = int(invalid.sum())
            if count:
                df.loc[invalid,col] = float('nan')
                provenance.append(ProvenanceEntry(str(path),'out_of_range',col,count))
        for key, group in df.groupby('investigation_id', dropna=False):
            info = REGISTRY.get(str(key))
            mask = df['investigation_id'].eq(key).fillna(False)
            if not info:
                provenance.append(ProvenanceEntry(str(path),'unknown_investigation',str(key),int(mask.sum())))
                continue
            links = psi_source_links(info.psi_id)
            if links:
                df.loc[mask, 'source_url'] = df.loc[mask, 'source_url'].fillna(links['url']).replace('', links['url'])
                df.loc[mask, 'psi_record_url'] = df.loc[mask, 'psi_record_url'].fillna(links['psi_record_url']).replace('', links['psi_record_url'])
            for column, value in [('family',info.family),('hardware',info.hardware),('platform',info.platform),('fuel_phase',info.fuel_phase),('material_class',info.material_class)]:
                df.loc[mask,column] = value
            # Oxygen source can differ per test (e.g. ACME CFI-G normal vs inverse flames): keep a
            # row's explicit value and use the registry value only where the CSV leaves it empty.
            o2_missing = mask & df['oxygen_location'].isna()
            df.loc[o2_missing,'oxygen_location'] = info.oxygen_location
            if info.platform in ('ISS','Cygnus'):
                gmissing = mask & df['gravity_g'].isna()
                if gmissing.any():
                    df.loc[gmissing,'gravity_g'] = 0.
                    provenance.append(ProvenanceEntry(str(path),'inferred_microgravity',f'{info.platform} platform, approximate 0g (not measured)',int(gmissing.sum())))
        # An x_o2 value on a burner-supplied row is ambiguous unless explicitly
        # identified as ambient_x_o2. It must NEVER be treated as the burner O2.
        burner_rows = df['oxygen_location'].eq('burner_supplied').fillna(False)
        if 'ambient_x_o2' not in df:
            ambiguous = burner_rows & df['x_o2'].notna()
            if ambiguous.any():
                df.loc[ambiguous,'x_o2'] = float('nan')
                provenance.append(ProvenanceEntry(str(path),'ambiguous_burner_oxygen',
                    'Unqualified x_o2 cleared for burner-supplied rows; use ambient_x_o2 and burner_x_o2 separately',int(ambiguous.sum())))
        if 'oxygen_location' in df:
            invalid_o2 = df['oxygen_location'].notna() & ~df['oxygen_location'].isin(('ambient','burner_supplied'))
            if invalid_o2.any():
                provenance.append(ProvenanceEntry(str(path),'invalid_oxygen_location','Unrecognized oxygen source',int(invalid_o2.sum())))
                df.loc[invalid_o2,'oxygen_location'] = pd.NA
        # Unknown source is missing, not a fabricated citation.
        tables.append(df[COLUMNS].copy())
        provenance.append(ProvenanceEntry(str(path),'loaded','Curated CSV rows imported',len(df)))
    if not tables:
        return TestCollection(pd.DataFrame(columns=COLUMNS),provenance,[str(p) for p in paths])
    all_tests = pd.concat(tables, ignore_index=True)
    invalid_ids = all_tests['test_id'].isna() | all_tests['investigation_id'].isna() | (all_tests['test_id'].str.len().fillna(0) == 0)
    if invalid_ids.any():
        provenance.append(ProvenanceEntry('multiple','missing_identifier','Rows without stable identifiers omitted',int(invalid_ids.sum())))
        all_tests = all_tests.loc[~invalid_ids].copy()
    duplicates = all_tests.duplicated(['investigation_id','test_id'],keep='first')
    if duplicates.any():
        provenance.append(ProvenanceEntry('multiple','duplicate_test','Only first matching investigation/test identifier kept; review CSVs',int(duplicates.sum())))
        all_tests = all_tests.loc[~duplicates].copy()
    return TestCollection(all_tests.reset_index(drop=True),provenance,[str(p) for p in paths])
