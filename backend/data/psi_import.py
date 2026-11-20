"""Convert NASA PSI experimental tables into the dashboard's curated test CSV format.

Raw tables (downloaded from https://psi.nasa.gov) live in data/nasa_psi/experiments/raw/ and are never edited.
Each converter writes the cleaned table to data/nasa_psi/experiments/cleaned/ under the same file name,
which backend.data.loader reads.
Nothing is guessed: unparseable or impossible values become empty, and a summary of every problem is
printed when the converter runs.

Usage:  python -m backend.data.psi_import            (converts every supported investigation)
        python -m backend.data.psi_import flex cfig bass2 saffire samer bre cfi same daft flex2 slice bass spice
                                            cld efield sflame flamedesign
"""
from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

from backend.config import BASE_DIR
from backend.data.registry import psi_source_links

EXPERIMENTS_DIR = BASE_DIR / 'data' / 'nasa_psi' / 'experiments'
RAW_DIR = EXPERIMENTS_DIR / 'raw'
OUT_DIR = EXPERIMENTS_DIR / 'cleaned'

MMHG_TO_KPA = 0.133322368
MISSING_MARKERS = {'', '-', '–', '—', 'n/a', 'na', 'none', 'nan'}


@dataclass
class Report:
    investigation_id: str
    psi_id: str
    doi: str
    source_file: str
    rows_in: int = 0
    rows_out: int = 0
    notes: list[str] = field(default_factory=list)
    issues: list[dict] = field(default_factory=list)

    def flag(self, test_id: str, column: str, raw: object, problem: str, action: str) -> None:
        self.issues.append({'test_id': test_id, 'column': column, 'raw': None if pd.isna(raw) else str(raw),
                            'problem': problem, 'action': action})


def read_raw(path: Path) -> pd.DataFrame:
    """PSI exports are UTF-8 or Windows-1252 (en dashes as 0x96); read either, all as text."""
    for encoding in ('utf-8-sig', 'cp1252'):
        try:
            return pd.read_csv(path, dtype=str, encoding=encoding, keep_default_na=False)
        except UnicodeDecodeError:
            continue
    raise ValueError(f'Cannot decode {path}')


def number(value: str, report: Report, test_id: str, column: str) -> float | None:
    """Parse a number; '~6' is kept as 6 but flagged approximate, dashes/blank are missing."""
    text = str(value).strip()
    if text.lower() in MISSING_MARKERS:
        return None
    approximate = text.startswith('~')
    text = text.lstrip('~').strip()
    try:
        result = float(text)
    except ValueError:
        report.flag(test_id, column, value, 'not a number', 'left empty')
        return None
    if approximate:
        report.flag(test_id, column, value, 'approximate value in source', 'kept as number')
    return result


# --- FLEX (PSI-69) ---------------------------------------------------------------------------------

FLEX_FILE = 'PSI-69_Experimental table_FLEX.csv'
FLEX_COLUMNS = ['flex_test', 'flex_identifier', 'test_date', 'test_gmt', 'fuel', 'pressure_mmhg',
                'x_o2', 'x_n2', 'x_co2', 'x_he', 'd0_mm', 'd_ext_mm', 'k_mm2_s', 'burn_time_s', 'test_end']
FLEX_END = {'extinction': 1, 'completion': 0}  # 'disruption': flame outcome not determined


def convert_flex(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / FLEX_FILE
    report = Report('FLEX', 'PSI-69', '10.60555/mbq8-0451', path.name)
    raw = read_raw(path)
    if raw.shape[1] != len(FLEX_COLUMNS):
        raise ValueError(f'{path.name}: expected {len(FLEX_COLUMNS)} columns, found {raw.shape[1]}')
    # Positional rename: the export lost subscripts ('O' = O2, 'CO' = CO2) and the K unit superscript.
    raw.columns = FLEX_COLUMNS
    report.rows_in = len(raw)
    report.notes += [
        "Columns renamed by position: the export dropped subscripts ('O', 'N', 'CO', 'He' initial ambient "
        "composition are O2, N2, CO2 and He mole fractions).",
        "'Burning rate; mm' is the d^2-law burning-rate constant K, stored as k_mm2_s (mm^2/s); the "
        'superscript was lost in the export. Values 0.05-1.06 are consistent with mm^2/s.',
        'Ambient pressure converted from mmHg to kPa (x 0.133322).',
        "outcome_extinguished: 'Extinction' = 1, 'Completion' (burned out) = 0, 'Disruption' = empty "
        '(the droplet broke apart, so flame extinction was not determined).',
        'All listed tests ignited (each has a recorded end state), so outcome_burned = 1.',
        'gravity_g is left empty; the loader records ISS tests as approximate 0 g (not measured).',
    ]

    seen_ids: dict[str, str] = {}
    rows = []
    for _, r in raw.iterrows():
        test_id = f"FLEX-{str(r['flex_test']).strip()}"
        identifier = str(r['flex_identifier']).strip()
        if identifier in seen_ids:
            report.flag(test_id, 'flex_identifier', identifier, f'same identifier as {seen_ids[identifier]}',
                        'kept; rows are distinguished by FLEX test number')
        seen_ids.setdefault(identifier, test_id)

        values = {c: number(r[c], report, test_id, c)
                  for c in ('pressure_mmhg', 'x_o2', 'x_n2', 'x_co2', 'x_he', 'd0_mm', 'd_ext_mm', 'k_mm2_s', 'burn_time_s')}
        pressure = values['pressure_mmhg']
        if pressure is not None and pressure <= 0:
            report.flag(test_id, 'pressure_mmhg', r['pressure_mmhg'], 'pressure must be positive', 'left empty')
            pressure = None
        gases = [values[c] for c in ('x_o2', 'x_n2', 'x_co2', 'x_he')]
        if all(g is not None for g in gases) and abs(sum(gases) - 1) > 0.02:
            report.flag(test_id, 'composition', round(sum(gases), 3), 'mole fractions do not sum to 1 (+/-0.02)',
                        'kept as reported')
        if values['d0_mm'] is not None and values['d0_mm'] <= 0:
            report.flag(test_id, 'd0_mm', r['d0_mm'], 'initial diameter must be positive', 'left empty')
            values['d0_mm'] = None

        end = str(r['test_end']).strip()
        if end.lower() not in (*FLEX_END, 'disruption'):
            report.flag(test_id, 'test_end', end, 'unrecognised test end', 'outcome left empty')
        rows.append({
            'test_id': test_id,
            'investigation_id': 'FLEX',
            # Test day = session; models split train/test by series so same-day tests never straddle the split.
            'series_id': str(r['test_date']).strip() or identifier,
            'source_ref': f'PSI-69 (DOI {report.doi}), experimental table, FLEX test {r["flex_test"]}',
            'flex_identifier': identifier,
            'fuel_name': str(r['fuel']).strip().lower() or None,
            'x_o2': values['x_o2'], 'x_n2': values['x_n2'], 'x_co2': values['x_co2'], 'x_he': values['x_he'],
            'pressure_kpa': round(pressure * MMHG_TO_KPA, 3) if pressure is not None else None,
            'd0_mm': values['d0_mm'],
            'k_mm2_s': values['k_mm2_s'],
            'outcome_burned': 1,
            'outcome_extinguished': FLEX_END.get(end.lower()),
            # Extra FLEX fields (kept for the tests API and future models; ignored by the core loader).
            'd_ext_mm': values['d_ext_mm'],
            'burn_time_s': values['burn_time_s'],
            'test_end': end or None,
            'test_date': str(r['test_date']).strip() or None,
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- ACME CFI-G (PSI-159) ----------------------------------------------------------------------------

CFIG_NORMAL_FILE = 'PSI-159_Experimental table_CFI-G_Normal Flames.csv'
CFIG_INVERSE_FILE = 'PSI-159_Experimental table_CFI-G_Inverse Flames.csv'
BAR_TO_KPA = 100.0
YES = {'yes', 'flash'}
NO = {'no'}
CFIG_END = {'se': 1, 'ft': 0}  # self-extinguished / flow terminated while still burning


def _yes_no(value: str) -> bool | None:
    text = str(value).strip().lower()
    return True if text in YES or text.startswith('yes') else False if text in NO or text.startswith('no') else None


def _cfig(path: Path, inverse: bool) -> tuple[pd.DataFrame, Report]:
    kind = 'Inverse' if inverse else 'Normal'
    report = Report('ACME-CFI-G', 'PSI-159', '', path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]  # collapse double spaces in headers
    blank = raw.apply(lambda r: all(not str(v).strip() for v in r), axis=1)
    report.rows_in = len(raw)
    if blank.any():
        report.notes.append(f'{int(blank.sum())} completely empty rows dropped.')
    raw = raw[~blank]
    report.notes += [
        'approx p (bar) converted to kPa (x 100).',
        'Normal flames: fuel (diluted with N2) flows from the spherical burner into the chamber, so XO2 is '
        'the AMBIENT oxygen (oxygen_location = ambient, x_o2 = XO2 before test).' if not inverse else
        'Inverse flames: an O2/N2 mixture flows from the burner into a chamber of fuel and N2, so XO2 is '
        'BURNER oxygen (oxygen_location = burner_supplied, burner_x_o2 = XO2); ambient x_o2 is left empty.',
        "outcome_burned: 'Hot ignition' Yes/flash (or a reported cool flame) = 1, No = 0.",
        "outcome_extinguished: 'SE' self-extinguished = 1, 'FT' flow terminated while burning = 0, '-' = empty.",
        'gravity_g is left empty; the loader records ISS tests as approximate 0 g (not measured).',
    ]
    xo2_col = 'XO2' if inverse else 'XO2 before test'
    end_col = 'Self -ext or flow term' if inverse else 'Self-ext or flow term'
    rows = []
    for _, r in raw.iterrows():
        test = ''.join(str(r['Test']).split())
        test_id = f'CFI-G-{kind[0]}-{test}'
        xo2 = number(r[xo2_col], report, test_id, xo2_col)
        pressure = number(r['approx p (bar)'], report, test_id, 'approx p (bar)')
        if pressure is not None and pressure <= 0:
            report.flag(test_id, 'approx p (bar)', r['approx p (bar)'], 'pressure must be positive', 'left empty')
            pressure = None
        fuel_raw = str(r['Fuel']).strip()
        fuel = fuel_raw.split('%')[-1].strip().lower() or None  # '30% butane' -> butane (dilution kept below)
        hot = _yes_no(r['Hot ignition'])
        cool = _yes_no(r.get('Cool flame?', '')) if not inverse else None
        if str(r['Hot ignition']).strip().lower() == 'flash':
            report.flag(test_id, 'Hot ignition', r['Hot ignition'], 'brief flash only', 'counted as burned')
        burned = 1 if (hot or cool) else 0 if hot is False else None
        if hot is None:
            report.flag(test_id, 'Hot ignition', r['Hot ignition'], 'unrecognised value', 'outcome left empty')
        end = str(r[end_col]).strip().lower()
        for col in ('Tad (K)', 'Zst'):
            if str(r[col]).strip().startswith('#'):
                report.flag(test_id, col, r[col], 'spreadsheet error in source', 'left empty')
        row = {
            'test_id': test_id,
            'investigation_id': 'ACME-CFI-G',
            'series_id': f'{kind} flames, day {str(r["Day"]).strip()}',
            'source_ref': f'PSI-159, experimental table ({kind} Flames), test {str(r["Test"]).strip()}',
            'fuel_name': fuel,
            'oxygen_location': 'burner_supplied' if inverse else 'ambient',
            'x_o2': None if inverse else xo2,
            'burner_x_o2': xo2 if inverse else None,
            'pressure_kpa': round(pressure * BAR_TO_KPA, 3) if pressure is not None else None,
            'outcome_burned': burned,
            'outcome_extinguished': CFIG_END.get(end) if burned else None,
            # Extra CFI-G fields (ignored by the core loader).
            'flame_type': kind.lower(),
            'fuel_as_reported': fuel_raw,
            'fuel_fraction': number(r['Xf before test' if inverse else 'Xf'], report, test_id, 'Xf'),
            'cool_flame': None if inverse else ('yes' if cool else 'no' if cool is False else None),
            'burn_time_s': number(r['burn time (sec)'], report, test_id, 'burn time (sec)'),
            'adiabatic_flame_temp_k': None if str(r['Tad (K)']).strip().startswith('#') else number(r['Tad (K)'], report, test_id, 'Tad (K)'),
            'stoichiometric_mixture_fraction': None if str(r['Zst']).strip().startswith('#') else number(r['Zst'], report, test_id, 'Zst'),
            'comments': str(r['Comments']).strip() or None,
        }
        if inverse:
            row['o2_flow_mg_s'] = number(r['O2 flow rate (mg/s)'], report, test_id, 'O2 flow rate (mg/s)')
            row['fuel_burn_rate_mg_s'] = number(r['HC burnrate (mg/s)'], report, test_id, 'HC burnrate (mg/s)')
            row['flame_color'] = str(r['Color']).strip().lower() if str(r['Color']).strip() not in ('', '-') else None
        else:
            row['fuel_flow_mg_s'] = number(r['mHC (mg/s)'], report, test_id, 'mHC (mg/s)')
        rows.append(row)
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


def convert_cfig(raw_dir: Path = RAW_DIR) -> list[tuple[pd.DataFrame, Report]]:
    return [_cfig(raw_dir / CFIG_NORMAL_FILE, inverse=False), _cfig(raw_dir / CFIG_INVERSE_FILE, inverse=True)]


# --- BASS-II (PSI-25) -------------------------------------------------------------------------------

BASS2_FILE = 'PSI-25_Experimental table_BASS-II.csv'
BASS2_DOI = '10.60555/4qc4-de67'
# Tables transcribed from the BASS-II Summary Report (NASA/TM-20210011385), with their PDF page numbers.
BASS2_REPORT_FILE = EXPERIMENTS_DIR / 'supplements' / 'PSI-25_BASS-II_TM-20210011385_tables.csv'
BASS2_REPORT = 'NASA/TM-20210011385 (BASS-II Summary Report)'
# Table 7.1 comments -> (outcome_burned, outcome_extinguished). '' = flame burned, ending not summarised.
BASS2_RESULT = {'': (1, None), 'quenched': (1, 1), 'blow-off': (1, 1), 'no blowoff': (1, 0), 'no ignition': (0, None),
                'reused, did not ignite': (0, None), 'reused, ignited': (1, None), 'reused, one-sided flame': (1, None)}
INCH_MM = 25.4
_FRACTION_INCH = re.compile(r'(\d+)\s*/\s*(\d+)\s*"?')
_DECIMAL_INCH = re.compile(r'(\d*\.?\d+)\s*"')


def _bass2_sample(text: str, report: Report, test_id: str) -> dict:
    """Parse free-text sample descriptions such as '2 cm wide PMMA 3 mm thick' or '1/4" black rod'."""
    t = ' '.join(text.split())
    low = t.lower()
    out: dict = {'material_as_reported': t}
    out['fuel_name'] = ('sibal' if 'sibal' in low else 'nomex' if 'nomex' in low else 'japan wax' if 'wax' in low
                        else 'pmma')  # every other BASS-II sample is acrylic (PMMA), per the fact sheet
    if 'rod' in low:
        out['sample_shape'] = 'rod'
        m = _FRACTION_INCH.search(low)
        d = _DECIMAL_INCH.search(low)
        if m:
            out['diameter_mm'] = round(int(m.group(1)) / int(m.group(2)) * INCH_MM, 2)
            if '"' not in low[m.start():m.end() + 1]:
                report.flag(test_id, 'Fuel Sample Material', t, 'rod diameter has no inch mark', 'read as inches')
        elif d:
            out['diameter_mm'] = round(float(d.group(1)) * INCH_MM, 2)
        out['color'] = 'black' if 'blac' in low else 'clear' if 'clear' in low else None
    elif 'spher' in low:
        out['sample_shape'] = 'spherical section'
        m = re.search(r'(\d+(?:\.\d+)?)\s*cm', low)
        out['diameter_mm'] = float(m.group(1)) * 10 if m else None
    elif 'candle' in low:
        out['sample_shape'] = 'candle'
    else:
        out['sample_shape'] = 'fabric strip' if out['fuel_name'] in ('sibal', 'nomex') else 'flat sample'
        width = re.search(r'(\d+(?:\.\d+)?)\s*cm(?:\s*wide)?', low)
        out['width_mm'] = float(width.group(1)) * 10 if width else None
        micron = re.search(r'(\d+)\s*micron', low)
        mm = re.search(r'(\d+(?:\.\d+)?)\s*mm', low)
        out['thickness_mm'] = int(micron.group(1)) / 1000 if micron else float(mm.group(1)) if mm else None
        if '1 sided' in low or '2 sided' in low:
            out['sides'] = 1 if '1 sided' in low else 2
    return out


def _bass2_date(r: pd.Series, report: Report, test_id: str) -> str | None:
    """BASS-II flew in 2014; a 2018 date with a matching 2014 GMT day is a typing error."""
    date = str(r['Date']).strip()
    match = re.fullmatch(r'(\d+)/(\d+)/2018', date)
    if match:
        fixed = f'{match.group(1)}/{match.group(2)}/2014'
        report.flag(test_id, 'Date', date, 'year 2018 is outside the 2014 BASS-II flights', f'read as {fixed}')
        return fixed
    return date or None


def convert_bass2(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / BASS2_FILE
    report = Report('BASS-II', 'PSI-25', BASS2_DOI, path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    report.notes += [
        'x_o2 = calibrated initial O2 % by volume / 100 (measured in the MSG before the test).',
        'Sample type, size and colour are parsed from the free-text material column; rod sizes are inches '
        '(converted to mm). Unparsed text stays in material_as_reported.',
        "'Fan display' and 'Air display' have no documented units and often list several settings per test "
        "(e.g. '10 5 3 0ext'); they are kept as reported and NOT used as flow_cm_s.",
        'No pressure and no burned/extinguished columns exist in this table, so those stay empty.',
        "CO readings 'OR', 'over' and '>500' (over range) and negative CO values are left empty.",
    ]

    def gas(value: str, test_id: str, column: str, ppm: bool = False) -> float | None:
        text = str(value).strip()
        if text.lower() in ('or', 'over') or text.startswith('>'):
            report.flag(test_id, column, value, 'sensor over range', 'left empty')
            return None
        result = number(text, report, test_id, column)
        if result is not None and result < 0:
            report.flag(test_id, column, value, 'negative concentration', 'left empty')
            return None
        return result

    rows = []
    for _, r in raw.iterrows():
        test_id = f"BASS-II-{str(r['Test #']).strip()}"
        sample = _bass2_sample(r['Fuel Sample Material'], report, test_id)
        o2_initial = gas(r['Calibrated initial O2 % by vol'], test_id, 'initial O2')
        o2_final = gas(r['Calibrated final O2 % by vol'], test_id, 'final O2')
        if o2_initial is not None and o2_final is not None and o2_final > o2_initial + 1:
            report.flag(test_id, 'final O2', r['Calibrated final O2 % by vol'], 'final O2 above initial O2',
                        'kept as reported')
        rows.append({
            'test_id': test_id,
            'investigation_id': 'BASS-II',
            # Test date = session; models split train/test by series so same-day tests never straddle the split.
            'series_id': _bass2_date(r, report, test_id) or f"{str(r['PI']).strip()} tests",
            'source_ref': f"PSI-25 (DOI {BASS2_DOI}), experimental table, BASS-II test {str(r['Test #']).strip()}",
            'fuel_name': sample.pop('fuel_name'),
            'x_o2': round(o2_initial / 100, 4) if o2_initial is not None else None,
            'thickness_mm': sample.pop('thickness_mm', None),
            # Extra BASS-II fields (ignored by the core loader).
            'principal_investigator': str(r['PI']).strip(),
            'test_date': _bass2_date(r, Report('', '', '', ''), test_id),
            'sample_number': str(r['Sample #']).strip() or None,
            **sample,
            'final_o2_pct': o2_final,
            'initial_co2_pct': gas(r['Initial CO2 % by vol'], test_id, 'initial CO2'),
            'final_co2_pct': gas(r['Final CO2 % by vol'], test_id, 'final CO2'),
            'initial_co_ppm': gas(r['Initial CO (ppm)'], test_id, 'initial CO', ppm=True),
            'final_co_ppm': gas(r['Final CO (ppm)'], test_id, 'final CO', ppm=True),
            'flow_restrictor': str(r['Flow restrictor']).strip() or None,
            'fan_display_as_reported': ' '.join(str(r['Fan display']).split()) or None,
            'air_display_as_reported': ' '.join(str(r['Air display']).split()) or None,
        })
    df = pd.DataFrame(rows)
    df = _merge_bass2_report(df, report)
    report.rows_out = len(df)
    return df, report


def _merge_bass2_report(df: pd.DataFrame, report: Report) -> pd.DataFrame:
    """Add pressure, airflow, spread rates and outcomes from the BASS-II Summary Report (NASA/TM-20210011385)."""
    report.notes += [
        f'Pressure 101.325 kPa (1 atm) from {BASS2_REPORT}: the glovebox gas calculations use P = 1 atm (p. 19) and tests '
        'are described at "20.7 percent O2, 1 atm" (p. 30). Stored with pressure_source.',
        f'Airflow, spread rate, burn time and outcomes for tests M1-M20 (Table 5.1, p. 65, opposed flow) and T1-T29 '
        f'(Table 7.1, p. 104, concurrent flow) come from {BASS2_REPORT}. When a test stepped through several airflows, '
        'flow_cm_s and spread_rate_mm_s are the first step; every step is kept in flow_cm_s_values / spread_rate_mm_s_values.',
        "Table 7.1 outcomes: 'Quenched' and 'Blow-off' = burned and extinguished; 'No blowoff' = burned, not extinguished; "
        "'No ignition' / 'did not ignite' = not burned; blank or 'Reused, ignited' = burned, ending not summarised.",
        'The four original-BASS rows at the bottom of Table 7.1 are not merged (their run numbers do not map to BASS ids).',
    ]
    df['pressure_kpa'] = ATM_KPA
    df['pressure_source'] = f'{BASS2_REPORT}, pp. 19 and 30 (MSG at 1 atm)'
    if not BASS2_REPORT_FILE.is_file():
        report.notes.append(f'{BASS2_REPORT_FILE.name} not found; report data not merged.')
        return df
    extra = pd.read_csv(BASS2_REPORT_FILE, dtype=str, keep_default_na=False)
    extra = extra[~extra['test'].str.startswith('BASS-GMT')]
    df = df.set_index('test_id')
    for _, e in extra.iterrows():
        test_id = f"BASS-II-{e['test']}"
        if test_id not in df.index:
            report.flag(test_id, 'report table', e['test'], 'test not in the PSI table', 'skipped')
            continue
        flows = [float(v) for v in e['flow_cm_s_values'].split(';') if v.strip()]
        spreads = [float(v) for v in e['spread_rate_mm_s_values'].split(';') if v.strip()]
        df.loc[test_id, 'flow_cm_s'] = flows[0] if flows else None
        df.loc[test_id, 'flow_cm_s_values'] = e['flow_cm_s_values'] or None
        df.loc[test_id, 'report_table'] = f"{e['table']}, p. {e['pdf_page']}"
        df.loc[test_id, 'report_o2_pct'] = float(e['initial_o2_pct']) if e['initial_o2_pct'] else None
        if e['table'] == 'Table 5.1':
            df.loc[test_id, 'flow_direction'] = 'opposed'
            df.loc[test_id, 'spread_rate_mm_s'] = spreads[0] if spreads else None
            df.loc[test_id, 'spread_rate_mm_s_values'] = e['spread_rate_mm_s_values'] or None
            df.loc[test_id, 'burn_time_s'] = round(float(e['burn_time_min']) * 60, 1) if e['burn_time_min'] else None
            df.loc[test_id, 'outcome_burned'] = 1
            if pd.isna(df.loc[test_id, 'sides']):
                df.loc[test_id, 'sides'] = int(e['sides'])
            elif int(df.loc[test_id, 'sides']) != int(e['sides']):
                report.flag(test_id, 'sides', e['sides'], 'report and PSI table disagree on burning sides', 'kept PSI table value')
        else:
            df.loc[test_id, 'flow_direction'] = 'concurrent'
            result = e['result_as_reported'].strip()
            burned, extinguished = BASS2_RESULT.get(result.lower(), (None, None))
            if result.lower() not in BASS2_RESULT:
                report.flag(test_id, 'result', result, 'unrecognised report comment', 'outcome left empty')
            df.loc[test_id, 'outcome_burned'] = burned
            df.loc[test_id, 'outcome_extinguished'] = extinguished
            df.loc[test_id, 'result_as_reported'] = result or None
        table_width = df.loc[test_id, 'width_mm']
        report_width = float(e['width_cm']) * 10 if e['width_cm'] else None
        if report_width and pd.notna(table_width) and abs(report_width - table_width) > 2.5:
            report.flag(test_id, 'width', e['width_cm'], f'report width {report_width:g} mm vs PSI table {table_width:g} mm',
                        'kept PSI table value')
    return df.reset_index()


# --- Saffire-I, -II, -III (PSI-98, -99, -100) ---------------------------------------------------------

SAFFIRE_FILES = {
    'Saffire-I': ('PSI-98', 'PSI-98_Experimental table_SAFFIRE-1.csv'),
    'Saffire-II': ('PSI-99', 'PSI-99_Experimental table_SAFFIRE-2.csv'),
    'Saffire-III': ('PSI-100', 'PSI-100_Experimental table_SAFFIRE-3.csv'),
}
_LENGTH_TO_MM = {'mm': 1.0, 'cm': 10.0, 'm': 1000.0}


def _saffire_column(columns: list[str], *starts: str) -> str | None:
    """Find a column by its start, ignoring case, spaces and the '?-g' (lost micro sign) prefix."""
    for column in columns:
        name = ' '.join(column.split()).lower()
        if any(name.startswith(start) for start in starts):
            return column
    return None


def _value(text: str, report: Report, test_id: str, column: str, default_unit: str | None = None,
           ) -> tuple[float | None, str | None]:
    """Parse '20 cm/s', '0.27 mm', '~ 21.5', '21.5 - 21.7', '22.1 to 22.0'. Returns (number, unit)."""
    raw = ' '.join(str(text).split())
    low = raw.lower()
    if low in MISSING_MARKERS or low.startswith(('n/a', 'see ', 'note', 'insignificant', 'complete', 'acceleratory')):
        return None, None
    span = re.match(r'~?\s*(\d*\.?\d+)\s*(?:-|to)\s*(\d*\.?\d+)', low)
    if span:
        first, second = float(span.group(1)), float(span.group(2))
        if ' to ' in low:  # 'start to end' during the test: use the starting value
            report.flag(test_id, column, raw, 'value changed during test', f'used starting value {first}')
            return first, default_unit
        report.flag(test_id, column, raw, 'range in source', f'used midpoint {round((first + second) / 2, 3)}')
        return round((first + second) / 2, 3), default_unit
    match = re.match(r'(~)?\s*(\d*\.?\d+)\s*([a-z/]+)?', low)
    if not match:
        report.flag(test_id, column, raw, 'not a number', 'left empty')
        return None, None
    digits = match.group(2)
    if re.fullmatch(r'0\d+', digits):  # '037 mm' lost its decimal point
        value = float('0.' + digits[1:])
        report.flag(test_id, column, raw, 'missing decimal point', f'read as {value}')
    else:
        value = float(digits)
    if match.group(1):
        report.flag(test_id, column, raw, 'approximate value in source', 'kept as number')
    return value, (match.group(3) or default_unit)


def _mm(text: str, report: Report, test_id: str, column: str, default_unit: str) -> float | None:
    two = re.match(r'\s*(\S+)\s+and\s+\S+\s*([a-z]+)\s*$', str(text).lower())
    if two:  # '0.85 and 0.37 mm' (two materials in one sample): first value, shared unit
        report.flag(test_id, column, text, 'two materials in one sample', f'first value used ({two.group(1)} {two.group(2)})')
        text = f'{two.group(1)} {two.group(2)}'
    value, unit = _value(text, report, test_id, column, default_unit)
    if value is None:
        return None
    factor = _LENGTH_TO_MM.get(unit or default_unit)
    if factor is None:
        report.flag(test_id, column, text, f'unknown length unit {unit!r}', 'left empty')
        return None
    return round(value * factor, 3)


def convert_saffire(raw_dir: Path = RAW_DIR) -> list[tuple[pd.DataFrame, Report]]:
    results = []
    for investigation_id, (psi_id, file_name) in SAFFIRE_FILES.items():
        path = raw_dir / file_name
        report = Report(investigation_id, psi_id, '', file_name)
        raw = read_raw(path)
        cols = list(raw.columns)
        c = {key: _saffire_column(cols, *starts) for key, starts in {
            'sample': ('sample number',), 'material': ('material',), 'thickness': ('sample thickness', 'samle thickness'),
            'length': ('sample length',), 'width': ('sample width',), 'flow': ('air flow',), 'o2': ('percent o2',),
            'ign_power': ('ignition power',), 'ign_time': ('ignition time',), 'burn_time': ('burn time',),
            'direction': ('flow direction', 'direction'), 'ug_burn': ('?-g burn length',),
            'ug_spread': ('?-g spread length',), 'g_burn': ('1-g burn length',), 'g_spread': ('1-g spread rate',),
        }.items()}
        unit_in_header = {key: (re.search(r'\((cm|mm|m)\)', ' '.join(c[key].split())) or [None, None])[1] if c[key] else None
                          for key in ('thickness', 'length', 'width')}
        report.rows_in = len(raw)
        notes = [str(v).strip() for v in raw[c['sample']] if str(v).strip().lower().startswith('note')]
        is_test = raw[c['sample']].str.strip().str.match(r'^(S\d+|\d+-\d+)$')
        dropped = raw.loc[~is_test, c['sample']].str.strip().tolist()
        if dropped:
            report.notes.append(f'Dropped non-test rows (flow-visualization records and footnotes): {dropped}')
        report.notes += [f'Source footnote: {n}' for n in notes]
        report.notes += [
            'Units written inside cells (cm, mm, cm/s, W, s) are parsed; lengths are stored in mm.',
            'No pressure column exists; pressure_kpa stays empty.',
            "outcome_burned (Saffire-II): microgravity burn length > 0 = 1; '~ 0' with 'Insignificant' burn time = 0. "
            'Saffire-I samples burned for 420 s and 70 s = 1. Saffire-III has no outcome data.',
            'spread_rate_mm_s is the microgravity spread rate where reported.',
        ]
        if investigation_id == 'Saffire-I':
            report.notes.append('Saffire-I lists SIBAL thickness as 0.37 cm and length 40.6 / width 94 cm; Saffire-II gives '
                                'SIBAL as 0.37 mm and the fact sheet gives 0.4 m wide x 1 m long. Values are kept as '
                                'reported and flagged.')
        previous_material = None
        rows = []
        for _, r in raw[is_test].iterrows():
            sample = str(r[c['sample']]).strip()
            test_id = f'{investigation_id}-{sample}'
            material = ' '.join(str(r[c['material']]).split())
            if not material:
                report.flag(test_id, 'Material', '', 'blank material (merged cell in source)',
                            f'used previous row: {previous_material}')
                material = previous_material
            previous_material = material
            thickness = _mm(r[c['thickness']], report, test_id, 'thickness', unit_in_header['thickness'] or 'mm')
            if investigation_id == 'Saffire-I' and thickness is not None:
                report.flag(test_id, 'thickness', r[c['thickness']], 'header says cm; SIBAL is 0.37 mm in Saffire-II',
                            'kept as reported (3.7 mm)')
            length = _mm(r[c['length']], report, test_id, 'length', unit_in_header['length'] or 'cm')
            width = _mm(r[c['width']], report, test_id, 'width', unit_in_header['width'] or 'cm')
            if investigation_id == 'Saffire-I':
                report.flag(test_id, 'length/width', f'{r[c["length"]]} / {r[c["width"]]}',
                            'length and width appear swapped vs fact sheet (0.4 m wide x 1 m long)', 'kept as reported')
            flow, _ = _value(r[c['flow']], report, test_id, 'air flow', 'cm/s')
            o2 = _value(r[c['o2']], report, test_id, 'O2', '%')[0] if c['o2'] else None
            burn_time_text = ' '.join(str(r[c['burn_time']]).split()) if c['burn_time'] else ''
            ug_burn_text = ' '.join(str(r[c['ug_burn']]).split()) if c['ug_burn'] else ''
            ug_burn_cm, _ = _value(ug_burn_text, report, test_id, 'micro-g burn length', 'cm') if ug_burn_text else (None, None)
            spread, spread_unit = _value(r[c['ug_spread']], report, test_id, 'micro-g spread', 'mm/s') if c['ug_spread'] else (None, None)
            if investigation_id == 'Saffire-II':
                burned = 1 if (ug_burn_cm or 0) > 0 else 0 if burn_time_text.lower() == 'insignificant' else None
            elif investigation_id == 'Saffire-I':
                burned = 1
            else:
                burned = None
            rows.append({
                'test_id': test_id,
                'investigation_id': investigation_id,
                'series_id': investigation_id,
                'source_ref': f'{psi_id}, experimental table, {investigation_id} sample {sample}',
                'fuel_name': ('sibal' if 'sibal' in material.lower() else material.lower()) if material else None,
                'material_as_reported': material,
                'x_o2': round(o2 / 100, 4) if o2 is not None else None,
                'flow_cm_s': flow,
                'flow_direction': ' '.join(str(r[c['direction']]).split()).lower() or None,
                'thickness_mm': thickness,
                'outcome_burned': burned,
                'spread_rate_mm_s': spread if spread_unit in (None, 'mm/s') else None,
                # Extra Saffire fields (ignored by the core loader).
                'length_mm': length,
                'width_mm': width,
                'ignition_power_w': _value(r[c['ign_power']], report, test_id, 'ignition power', 'W')[0] if c['ign_power'] else None,
                'ignition_time_s': _value(r[c['ign_time']], report, test_id, 'ignition time', 's')[0] if c['ign_time'] else None,
                'burn_time_s': _value(burn_time_text, report, test_id, 'burn time', 's')[0] if burn_time_text else None,
                'burn_time_as_reported': burn_time_text or None,
                'microgravity_burn_length_as_reported': ug_burn_text or None,
                'normal_gravity_burn_length_as_reported': ' '.join(str(r[c['g_burn']]).split()) or None if c['g_burn'] else None,
                'normal_gravity_spread_rate_as_reported': ' '.join(str(r[c['g_spread']]).split()) or None if c['g_spread'] else None,
            })
        df = pd.DataFrame(rows)
        report.rows_out = len(df)
        results.append((df, report))
    return results


# --- SAME-R (PSI-101) -------------------------------------------------------------------------------

SAMER_FILE = 'PSI-101_Experimental table_SAME-R.csv'
SAMER_YEAR = '2010'  # SAME fact sheet: SAME-R flew on Expedition 24, July-September 2010


def _samer_tags(description: str) -> dict:
    """Plain-language test conditions from the free-text description (kept alongside the original)."""
    low = description.lower()
    heating = ('high' if re.search(r'high ?t|htemp|high temp|high rt', low) else 'mid' if 'mid t' in low
               else 'low' if 'low temp' in low else 'baseline' if re.search(r'baseline|b\.l\.', low) else None)
    flow = 'none' if 'no flow' in low else 'low' if 'low flow' in low else None
    return {
        'heating_level': heating,
        'flow_condition': flow,
        'smoke_aged': 'aging' in low or 'ageing' in low or 'aged' in low,
        'shuttle_detector_used': 'sts' in low,
        'ptrak_used': False if 'no ptrak' in low else None,
        'reburn': 'reburn' in low,
    }


def convert_samer(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / SAMER_FILE
    report = Report('SAME-R', 'PSI-101', '', path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    report.notes += [
        'SAME-R heats material samples to make smoke (no flame), so there is no oxygen, pressure or burn outcome.',
        'flow_cm_s = inlet velocity (cm/s). Rt/R0 is the heater resistance ratio, which sets the sample temperature.',
        "Test numbers ending in 'a' are further aging measurements of the same smoke, not new samples; they "
        'take the heating and flow tags of their parent test.',
        f'Dates in the table have no year; {SAMER_YEAR} is added from the SAME fact sheet (Expedition 24, '
        'July-September 2010).',
        'heating_level, flow_condition and the other tags are read from the free-text description, which is '
        'kept unchanged in description_as_reported.',
    ]
    test_numbers = raw['SAME Test #'].str.strip()
    duplicated = test_numbers.duplicated(keep=False)
    rows = []
    tags_by_test: dict[tuple[str, str], dict] = {}
    for index, r in raw.iterrows():
        number_text = str(r['SAME Test #']).strip()
        material = str(r['Sample Type']).strip()
        test_id = f'SAME-R-{number_text}' + (f'-{material.lower()}' if duplicated[index] else '')
        if duplicated[index]:
            report.flag(test_id, 'SAME Test #', number_text, 'test number used for two materials',
                        'material added to test_id')
        description = ' '.join(str(r['Description']).split())
        date = str(r['Date']).strip()
        tags = _samer_tags(description)
        parent = (material, number_text[:-1])
        if number_text.endswith('a') and parent in tags_by_test:
            tags = {**tags_by_test[parent], 'smoke_aged': True}  # aging follow-up keeps its parent test's conditions
        tags_by_test[(material, number_text)] = tags
        rows.append({
            'test_id': test_id,
            'investigation_id': 'SAME-R',
            'series_id': material,
            'source_ref': f'PSI-101, experimental table, SAME-R test {number_text} ({material})',
            'fuel_name': material.lower(),
            'flow_cm_s': number(r['Inlet velocity (cm/s)'], report, test_id, 'Inlet velocity (cm/s)'),
            # Extra SAME-R fields (ignored by the core loader).
            'test_number': number_text,
            'aging_measurement': number_text.endswith('a'),
            'test_date': f'{date}-{SAMER_YEAR}' if date else None,
            'heater_resistance_ratio': number(r['Rt/R0'], report, test_id, 'Rt/R0'),
            'duration_s': number(r['Duration (sec)'], report, test_id, 'Duration (sec)'),
            'primary_aging_s': number(r['Primary aging time (sec)'], report, test_id, 'Primary aging time (sec)'),
            'primary_mixing_s': number(r['Primary mixing time (sec)'], report, test_id, 'Primary mixing time (sec)'),
            'net_aging_s': number(r['Net aging time (sec)'], report, test_id, 'Net aging time (sec)'),
            'description_as_reported': description or None,
            **tags,
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- Shared helpers for summary tables ---------------------------------------------------------------

_MONTHS = {m: i for i, m in enumerate(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], 1)}
_GAS = {'ch4': 'methane', 'c2h4': 'ethylene', 'c2h6': 'ethane', 'c3h8': 'propane', 'h2': 'hydrogen',
        'c12h26': 'n-dodecane'}


def _date(year: str, month: str, day: str) -> str | None:
    month_number = int(month) if str(month).strip().isdigit() else _MONTHS.get(str(month).strip().lower()[:3])
    try:
        return f'{int(year):04d}-{month_number:02d}-{int(day):02d}'
    except (TypeError, ValueError):
        return None


def _yyddd(text: str) -> str | None:
    """PSI 'test day' YYDDD (two-digit year + day of year, GMT) -> ISO date."""
    import datetime
    t = str(text).strip()
    if not re.fullmatch(r'\d{5}', t):
        return None
    return (datetime.date(2000 + int(t[:2]), 1, 1) + datetime.timedelta(days=int(t[2:]) - 1)).isoformat()


def _summary_report(investigation_id: str, psi_id: str, path: Path, kind: str) -> Report:
    report = Report(investigation_id, psi_id, '', path.name)
    report.notes.append(f"Rows are '{kind}' records, not individual tests: they are kept for the catalog and "
                        'Prometheus AI but are not counted as tests and carry no single-test O2 or pressure values.')
    return report


# --- ACME BRE (PSI-20) -----------------------------------------------------------------------------------

BRE_FILE = 'PSI-20_Experimental table_ACME BRE.csv'


def convert_bre(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / BRE_FILE
    report = _summary_report('ACME-BRE', 'PSI-20', path, 'test_day')
    raw = read_raw(path)
    report.rows_in = len(raw)
    report.notes += ["Table note: oxygen (diluted with N2 by volume) varied between tests; the listed values are the "
                     "approximate concentrations of tests that ignited. Chamber pressures varied but are not listed.",
                     "'3400%' and '2100%' are spreadsheet formatting errors for 34% and 21%."]
    rows = []
    for _, r in raw.iterrows():
        date = _date(r['Year'], r['Month'], r['Date'])
        test_id = f'ACME-BRE-day-{date}'
        values = []
        for part in str(r['Oxygen Conc (percent)']).split(';'):
            text = part.strip().rstrip('%')
            if not text:
                continue
            value = float(text)
            if value > 100 and value % 100 == 0:
                report.flag(test_id, 'Oxygen Conc (percent)', part.strip(), 'percent formatted twice', f'read as {value / 100:g}%')
                value /= 100
            values.append(value)
        bottle = ' '.join(str(r['Fuel Bottle']).split())
        gas = re.search(r'(c\d*h\d+)', bottle.lower())
        conc = re.match(r'\s*(\d+(?:\.\d+)?)\s*%', bottle)
        rows.append({
            'test_id': test_id, 'investigation_id': 'ACME-BRE', 'record_type': 'test_day', 'series_id': date[:4] if date else None,
            'source_ref': f'PSI-20, experimental table, ACME BRE test day {date}',
            'fuel_name': _GAS.get(gas.group(1)) if gas else None, 'oxygen_location': 'ambient',
            'test_date': date, 'burner_diameter_mm': number(r['Burner Size (mm)'], report, test_id, 'Burner Size (mm)'),
            'fuel_bottle_as_reported': bottle, 'fuel_fraction_in_bottle': float(conc.group(1)) / 100 if conc else None,
            'ambient_o2_pct_values': '; '.join(f'{v:g}' for v in values) or None,
            'ambient_o2_pct_min': min(values) if values else None, 'ambient_o2_pct_max': max(values) if values else None,
            'flames_ignited': number(r['Flames Ignited'], report, test_id, 'Flames Ignited'),
            'notes': ' '.join(str(r['Notes']).split()) or None,
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- CFI (PSI-39) ---------------------------------------------------------------------------------------

CFI_FILE = 'PSI-39_Experimental table_CFI.csv'
ATM_KPA = 101.325


def _cfi_fuel(text: str) -> tuple[str | None, str | None]:
    """'[.60]/[.40] C12H26/iso-dodecane' -> ('n-dodecane/iso-dodecane', '60/40'); 'C12H26' -> ('n-dodecane', None)."""
    t = ' '.join(text.split())
    mix = re.match(r'\[(\.\d+)\]\s*/\s*\[(\.\d+)\]\s*c12h26\s*/\s*iso-dodecane', t.lower())
    if mix:
        return 'n-dodecane/iso-dodecane', f'{round(float(mix.group(1)) * 100)}/{round(float(mix.group(2)) * 100)}'
    return (_GAS.get(t.lower()), None) if t else (None, None)


def convert_cfi(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / CFI_FILE
    report = Report('CFI', 'PSI-39', '10.60555/m6pj-a914', path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    duplicate = raw.apply(lambda r: tuple(v.strip() for v in r), axis=1).duplicated()
    for number_text in raw.loc[duplicate, 'Flex Number']:
        report.flag(f'CFI-{number_text}', 'row', number_text, 'row repeated word for word in the export', 'second copy dropped')
    raw = raw[~duplicate]
    report.notes += ['Pressure text (e.g. "1.25 atm") converted to kPa. Fuel C12H26 is n-dodecane; mixtures keep '
                     'their n-dodecane/iso-dodecane ratio.', 'The table lists conditions only (no burn or extinction outcome).']
    rows = []
    for _, r in raw.iterrows():
        test_id = f"CFI-{str(r['Flex Number']).strip()}"
        pressure = re.match(r'\s*(\d*\.?\d+)\s*atm', str(r['Pressure']))
        if not pressure:
            report.flag(test_id, 'Pressure', r['Pressure'], 'unrecognised pressure', 'left empty')
        fuel, ratio = _cfi_fuel(r['Fuel'])
        fiber = str(r['Fiber']).strip().lower()
        rows.append({
            'test_id': test_id, 'investigation_id': 'CFI', 'record_type': 'test', 'series_id': str(r['Test Date']).strip(),
            'source_ref': f"PSI-39 (DOI {report.doi}), experimental table, CFI test {str(r['Flex Number']).strip()}",
            'fuel_name': fuel, 'oxygen_location': 'ambient',
            'x_o2': number(r['Oxygen'], report, test_id, 'Oxygen'), 'x_n2': number(r['Nitrogen'], report, test_id, 'Nitrogen'),
            'x_he': number(r['Helium'], report, test_id, 'Helium'),
            'pressure_kpa': round(float(pressure.group(1)) * ATM_KPA, 3) if pressure else None,
            'fuel_mixture_ratio': ratio, 'fiber_supported': {'yes': True, 'no': False}.get(fiber),
            'test_date': str(r['Test Date']).strip() or None, 'cir_test_point': str(r['CIR']).strip() or None,
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- SAME (PSI-102) -------------------------------------------------------------------------------------

SAME_FILE = 'PSI-102_Experimental table_SAME.csv'


def convert_same(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / SAME_FILE
    report = Report('SAME', 'PSI-102', '', path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    report.notes += ["Samples 1-4 (Teflon) are individual tests. Rows 5-8 say each other material was run under 'the same "
                     "conditions as 1-4'; they are kept as condition_summary records (one per material), not expanded "
                     'into guessed tests.', 'SAME heated samples to make smoke (no flame): no O2, pressure or burn outcome.']
    rows = []
    for _, r in raw.iterrows():
        sample = str(r['Sample #']).strip()
        material_text = ' '.join(str(r['Sample Material']).split())
        summary = 'same conditions' in material_text.lower()
        material = material_text.split(':')[0].strip()
        test_id = f'SAME-{sample}'
        rows.append({
            'test_id': test_id, 'investigation_id': 'SAME', 'record_type': 'condition_summary' if summary else 'test',
            'series_id': material, 'source_ref': f'PSI-102, experimental table, SAME sample {sample} ({material})',
            'fuel_name': material.lower(),
            'flow_cm_s': None if summary else number(r['Air Flow (cm/s)'], report, test_id, 'Air Flow (cm/s)'),
            'weight_loss_rate_mg_min': None if summary else number(r['Weight loss rate (mg/min)'], report, test_id, 'Weight loss rate'),
            'aging_min': None if summary else number(r['Aging Duration (minutes)'], report, test_id, 'Aging Duration'),
            'conditions_as_reported': 'same conditions as samples 1-4' if summary else None,
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- DAFT / DAFT-2 (PSI-47) ------------------------------------------------------------------------------

DAFT_FILE = 'PSI-47_Experimental table_DAFT.csv'


def convert_daft(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / DAFT_FILE
    report = _summary_report('DAFT', 'PSI-47', path, 'session')
    raw = read_raw(path)
    report.rows_in = len(raw)
    rows = []
    for _, r in raw.iterrows():
        session = str(r['Session Name']).strip()
        day = re.match(r'GMT\s*(\d+)\s*\((\d{4})\)', str(r['Actual Day']).strip())
        hardware = ' '.join(str(r['Hardware Description']).split())
        rows.append({
            'test_id': f'DAFT-{session}', 'investigation_id': 'DAFT', 'record_type': 'session', 'series_id': session,
            'source_ref': f'PSI-47, experimental table, DAFT session {session}',
            'fuel_name': 'arizona road dust' if 'arizona road dust' in str(r['Sample Material']).lower() else None,
            'instrument': 'P-Trak' if 'p-trak' in hardware.lower() else 'DustTrak' if 'dusttrak' in hardware.lower() else None,
            'gmt_day': int(day.group(1)) if day else None, 'year': int(day.group(2)) if day else None,
            'hardware_as_reported': hardware, 'sample_as_reported': ' '.join(str(r['Sample Material']).split()),
            'sampled_location': ' '.join(str(r['Sampled Location']).split()),
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- FLEX-2 (PSI-68) -------------------------------------------------------------------------------------

FLEX2_FILE = 'PSI-68_Experimental table_Flex2.csv'


def _values(text: str) -> list[float]:
    return [float(v) for v in re.findall(r'\d*\.?\d+', str(text))]


def convert_flex2(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / FLEX2_FILE
    report = _summary_report('FLEX-2', 'PSI-68', path, 'condition_summary')
    report.doi = '10.60555/byp8-h018'
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    report.notes.append('Each row is the planned condition range for one fuel; values are kept as ranges and lists.')
    rows = []
    for index, r in raw.iterrows():
        fuel_text = ' '.join(str(r['Sample (Fuel Type)']).split())
        name = re.sub(r'\s*\((pure|mixture)\)\s*$', '', fuel_text, flags=re.I)
        d0, o2, p_atm, flow = (_values(r[c]) for c in ('Initial Droplet Diameter (mm)', 'Oxygen Mole Fraction',
                                                       'Ambient Pressure (atm)', 'Flow Velocity (cm/s)'))
        rows.append({
            'test_id': f'FLEX-2-conditions-{index + 1}', 'investigation_id': 'FLEX-2', 'record_type': 'condition_summary',
            'series_id': 'mixture' if 'mixture' in fuel_text.lower() else 'pure fuel',
            'source_ref': f'PSI-68 (DOI {report.doi}), experimental table, conditions for {name}',
            'fuel_name': name.lower(), 'oxygen_location': 'ambient',
            'ambient_gases': ' '.join(str(r['Ambient Gas Mixture']).split()),
            'o2_fraction_values': '; '.join(f'{v:g}' for v in o2), 'pressure_atm_values': '; '.join(f'{v:g}' for v in p_atm),
            'd0_mm_min': min(d0) if d0 else None, 'd0_mm_max': max(d0) if d0 else None,
            'flow_cm_s_min': min(flow) if flow else None, 'flow_cm_s_max': max(flow) if flow else None,
            'ambient_temperature_c': number(r['Ambient Temperature (C)'], report, f'FLEX-2-conditions-{index + 1}', 'temperature'),
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- SLICE (PSI-106) -------------------------------------------------------------------------------------

SLICE_FILE = 'PSI-106_Experimental table_Slice.csv'


def convert_slice(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / SLICE_FILE
    report = _summary_report('SLICE', 'PSI-106', path, 'test_day')
    raw = read_raw(path)
    report.rows_in = len(raw)
    rows = []
    for _, r in raw.iterrows():
        date_text = ' '.join(str(r['Test Date']).split())
        match = re.match(r'(\d{4})-([A-Z]{3})-(\d{2})', date_text)
        date = _date(match.group(1), match.group(2), match.group(3)) if match else None
        fuel_text = ' '.join(str(r['Fuel Type']).split())
        gas = re.search(r'(\d+)%\s*(c\d*h\d+)', fuel_text.lower())
        test_id = f'SLICE-day-{date}'
        if 'spice testing' in date_text.lower():
            report.flag(test_id, 'Test Date', date_text, 'last day also included SPICE tests', 'kept as SLICE day; noted')
        rows.append({
            'test_id': test_id, 'investigation_id': 'SLICE', 'record_type': 'test_day', 'series_id': date[:7] if date else None,
            'source_ref': f'PSI-106, experimental table, SLICE test day {date}',
            'fuel_name': _GAS.get(gas.group(2)) if gas else None, 'oxygen_location': 'ambient',
            'fuel_fraction_in_bottle': int(gas.group(1)) / 100 if gas else None,
            'test_date': date, 'fuel_as_reported': fuel_text,
            'day_notes': (date_text[len(match.group(0)):].strip() if match and len(date_text) > len(match.group(0))
                          and date_text[len(match.group(0)):].strip().lower() != 'slice testing with' else None),
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- BASS (PSI-26) --------------------------------------------------------------------------------------

BASS_FILE = 'PSI-26_Experimental table_BASS.csv'


def _bass_sample(text: str) -> dict:
    t = ' '.join(text.split())
    low = t.lower()
    fuel = ('sibal' if 'sibal' in low else 'nomex' if 'nomex' in low else 'ultem' if 'ultem' in low
            else 'japan wax' if 'japan' in low else 'paraffin wax' if 'paraf' in low or 'parraf' in low
            else 'wax' if 'wax' in low or 'candle' in low else 'pmma')
    shape = ('sphere' if 'sphere' in low else 'candle' if 'candle' in low else 'slab' if 'slab' in low
             else 'sheet' if 'sheet' in low else 'fabric strip' if fuel in ('sibal', 'nomex') else 'flat sample')
    size = re.search(r'(\d+(?:\.\d+)?)\s*cm', low)
    out = {'fuel_name': fuel, 'sample_shape': shape, 'material_as_reported': t,
           'ignition': 'wake' if 'wake' in low else None,
           'flow_direction': 'opposed' if 'oppos' in low or 'oppsed' in low else None}
    if size:
        out['diameter_mm' if shape == 'sphere' else 'width_mm'] = float(size.group(1)) * 10
    return out


def convert_bass(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / BASS_FILE
    report = Report('BASS', 'PSI-26', '', path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    report.notes += ['The BASS table lists the sample burned in each test (material, shape, size, wake ignition, opposed '
                     'flow); it has no oxygen, airflow or outcome columns.',
                     "Spheres without a named material are PMMA (BASS fact sheet: solid spheres of PMMA)."]
    rows, seen = [], set()
    for _, r in raw.iterrows():
        run, test = str(r['As Run Test #']).strip(), str(r['Test #']).strip()
        test_id = f'BASS-{run}-{test}'
        if test_id in seen:
            report.flag(test_id, 'test id', test_id, 'repeated run/test number', 'date added to id')
            test_id = f"{test_id}-{str(r['Date']).strip().replace('/', '-')}"
        seen.add(test_id)
        material = ' '.join(str(r['Fuel Sample Material']).split())
        maintenance = 'clean' in material.lower()
        if maintenance:
            report.flag(test_id, 'Fuel Sample Material', material, 'not a burn test', "record_type 'maintenance'")
        sample = {} if maintenance else _bass_sample(material)
        rows.append({
            'test_id': test_id, 'investigation_id': 'BASS', 'record_type': 'maintenance' if maintenance else 'test',
            'series_id': str(r['Date']).strip(), 'source_ref': f'PSI-26, experimental table, BASS as-run test {run} (test {test})',
            'fuel_name': sample.get('fuel_name'), 'flow_direction': sample.get('flow_direction'),
            'test_date': str(r['Date']).strip() or None, 'sample_number': str(r['Sample #']).strip() or None,
            'sample_shape': sample.get('sample_shape'), 'diameter_mm': sample.get('diameter_mm'),
            'width_mm': sample.get('width_mm'), 'ignition': sample.get('ignition'),
            'material_as_reported': material or None,
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- SPICE (PSI-107) ------------------------------------------------------------------------------------

SPICE_FILE = 'PSI-107_Experimental table_Spice.csv'


def convert_spice(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    path = raw_dir / SPICE_FILE
    report = Report('SPICE', 'PSI-107', '', path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    duplicate = raw.apply(lambda r: tuple(v.strip() for v in r), axis=1).duplicated()
    if duplicate.any():
        report.notes.append(f'{int(duplicate.sum())} rows repeated word for word in the export were dropped.')
    raw = raw[~duplicate]
    report.notes += ['Each row is one flame setting (fuel flow and coflow air speed) during an ignition; several settings '
                     'can share one ignition. flow_cm_s is the coflow air speed.',
                     "Fuel such as '75 % Propylene' is 75% propylene; the diluent is not stated in the table. The "
                     'fraction is kept in fuel_fraction.', 'No outcome column: smoke points are not in this table.']
    rows, counter = [], {}
    for _, r in raw.iterrows():
        day, ignition = str(r['GMT date']).strip(), str(r['GMT ignition']).strip()
        key = (day, ignition)
        counter[key] = counter.get(key, 0) + 1
        test_id = f"SPICE-{day}-{ignition.replace(':', '')}-{counter[key]}"
        fuel_text = ' '.join(str(r['Fuel']).split())
        fraction = re.match(r'(\d+)\s*%\s*(.+)', fuel_text)
        air = number(r['Air Rate (cm/s)'], report, test_id, 'Air Rate (cm/s)')
        if air is not None and air < 0:
            report.flag(test_id, 'Air Rate (cm/s)', r['Air Rate (cm/s)'], 'negative air speed', 'left empty')
            air = None
        rows.append({
            'test_id': test_id, 'investigation_id': 'SPICE', 'record_type': 'test', 'series_id': f'GMT day {day}',
            'source_ref': f'PSI-107, experimental table, SPICE GMT day {day}, ignition {ignition}',
            'fuel_name': (fraction.group(2) if fraction else fuel_text).lower(), 'oxygen_location': 'ambient',
            'flow_cm_s': air,
            'fuel_fraction': int(fraction.group(1)) / 100 if fraction else 1.0,
            'gmt_day': int(day) if day.isdigit() else None, 'ignition_gmt': ignition or None,
            'flame_off_gmt': str(r['GMT Flame Off']).strip() or None,
            'nozzle_diameter_mm': number(r['Nozzle (mm)'], report, test_id, 'Nozzle (mm)'),
            'fuel_flow_sccm': number(r['Fuel Rate (sccm)'], report, test_id, 'Fuel Rate (sccm)'),
            'fuel_flow_mg_s': number(r['Fuel Rate (mg/s)'], report, test_id, 'Fuel Rate (mg/s)'),
            'hydrocarbon_flow_mg_s': number(r['HC Fuel Rate (mg/s)'], report, test_id, 'HC Fuel Rate (mg/s)'),
        })
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


# --- ACME CLD Flame, E-FIELD Flames, s-Flame (PSI-21, -22, -23): test-day summaries ---------------------

CLD_FILE = 'PSI-21_Experimental table_CLD Flame.csv'
EFIELD_FILE = 'PSI-22_Experimental table_ACME E-FIELD Flames.csv'
SFLAME_FILE = 'PSI-23_Experimental table_ACME s-Flame.csv'


def _fix_autofill(text: str, expected: str, report: Report, test_id: str, column: str) -> str:
    """Spreadsheet drag-fill turned 'CH4' into CH5, CH6... and 'N2' into N3, N4...; restore the stated gas."""
    pattern = {'CH4': r'\bCH(\d+)\b', 'C2H4': r'\bC2H(\d+)\b', 'N2': r'\bN(\d+)\b'}[expected]
    fixed = re.sub(pattern, expected, text)
    if fixed != text:
        report.flag(test_id, column, text, 'spreadsheet autofill changed the formula', f'read as {fixed}')
    return fixed


def _acme_days(path: Path, investigation_id: str, psi_id: str, columns: dict[str, str]) -> tuple[pd.DataFrame, Report]:
    report = _summary_report(investigation_id, psi_id, path, 'test_day')
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()).rstrip('*') for c in raw.columns]
    report.rows_in = len(raw)
    notes = [' '.join(str(n).split()) for n in raw.get('Notes', []) if str(n).strip()]
    report.notes += [f'Table note: {n}' for n in notes]
    rows: list[dict] = []
    seen = set()
    for _, r in raw.iterrows():
        day = str(r[columns['day']]).strip()
        if not day:  # continuation line: more fuel concentrations used on the day above
            extra = str(r.get(columns.get('extra_conc', ''), '')).strip()
            if rows and extra:
                rows[-1]['fuel_concentrations'] = '; '.join(filter(None, [rows[-1].get('fuel_concentrations'), extra]))
            continue
        date = _yyddd(day)
        test_id = f'{investigation_id}-day-{date or day}'
        signature = tuple(str(v).strip() for k, v in r.items() if k != 'Notes')
        if signature in seen:
            report.flag(test_id, 'row', day, 'test day repeated in the table', 'second copy dropped')
            rows.append({'_skip_continuations': True})
            continue
        seen.add(signature)
        test_type = ' '.join(str(r.get('Test Type', '')).split())
        expected = 'C2H4' if 'ethylene' in test_type.lower() else 'CH4' if 'methane' in test_type.lower() else None
        bottle = ' '.join(str(r[columns['bottle']]).split())
        if expected:
            bottle = _fix_autofill(bottle, expected, report, test_id, columns['bottle'])
        bottle = _fix_autofill(bottle, 'N2', report, test_id, columns['bottle'])
        gases = [_GAS.get(g) for g in re.findall(r'(c\d*h\d+|h2)\b', bottle.lower())]
        row = {
            'test_id': test_id, 'investigation_id': investigation_id, 'record_type': 'test_day',
            'series_id': test_type or None, 'source_ref': f'{psi_id}, experimental table, {investigation_id} test day {day}',
            'fuel_name': '/'.join(g for g in gases if g) or None, 'oxygen_location': 'ambient',
            'test_date': date, 'test_type': test_type or None, 'fuel_bottle': bottle or None,
            'fuel_concentrations': ' '.join(str(r.get(columns.get('conc', ''), '')).split()) or None,
            'flames_ignited': number(r[columns['ignited']], report, test_id, columns['ignited']),
        }
        if 'atmosphere' in columns:
            atmosphere = _fix_autofill(' '.join(str(r[columns['atmosphere']]).split()), 'N2', report, test_id, columns['atmosphere'])
            o2 = [float(v) for v in re.findall(r'~?(\d+)%\s*(?:and\s*)?', atmosphere.split('O2')[0])]
            row.update(atmosphere=atmosphere, ambient_o2_pct_values='; '.join(f'{v:g}' for v in o2) or None,
                       diluent='helium' if 'with he' in atmosphere.lower() else 'nitrogen' if 'with n2' in atmosphere.lower() else None)
        for key in ('polarity', 'fuel_mfc', 'n2_mfc'):
            if key in columns:
                row[key] = ' '.join(str(r[columns[key]]).split()) or None
        rows.append(row)
    rows = [row for row in rows if not row.get('_skip_continuations')]
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


def convert_cld(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    return _acme_days(raw_dir / CLD_FILE, 'ACME-CLD', 'PSI-21',
                      {'day': 'Test Day', 'bottle': 'Fuel Bottle', 'conc': 'Fuel conc. Range', 'ignited': 'Flames ignited',
                       'fuel_mfc': 'Fuel MFC', 'n2_mfc': 'N2 MFC'})


def convert_efield(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    return _acme_days(raw_dir / EFIELD_FILE, 'ACME-E-FIELD', 'PSI-22',
                      {'day': 'Test Day', 'bottle': 'Fuel Bottle', 'conc': 'Fuel Conc', 'extra_conc': 'Fuel Conc',
                       'ignited': 'Flames Ignited', 'polarity': 'Mesh Polarity'})


def convert_sflame(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, Report]:
    return _acme_days(raw_dir / SFLAME_FILE, 'ACME-s-Flame', 'PSI-23',
                      {'day': 'Test Day', 'bottle': 'Fuel Bottle', 'ignited': 'Flames Ignited', 'atmosphere': 'Atmosphere'})


# --- ACME Flame Design (PSI-10) -------------------------------------------------------------------------

FD_NORMAL_FILE = 'PSI-10_Experimental table_Flame Design_Normal Flame.csv'
FD_INVERSE_FILE = 'PSI-10_Experimental table_Flame Design_Inverse Flame.csv'
_FD_MARKERS = {'ramp': 'ramped flow', 'ramped': 'ramped flow', 'low o2': 'low O2 (not quantified)'}


def _flame_design(path: Path, inverse: bool) -> tuple[pd.DataFrame, Report]:
    kind = 'Inverse' if inverse else 'Normal'
    report = Report('ACME-Flame-Design', 'PSI-10', '', path.name)
    raw = read_raw(path)
    raw.columns = [' '.join(str(c).split()) for c in raw.columns]
    report.rows_in = len(raw)
    report.notes += [
        'Normal flames: fuel flows from the spherical burner into an O2/N2 chamber, so XO2 is ambient oxygen.' if not inverse else
        'Inverse flames: an O2/N2 mixture flows from the burner into an ethylene/N2 chamber, so XO2 is burner oxygen.',
        "Cells marked RAMP/RAMPED (flow ramped during the test) or 'LOW O2' are kept in flow_mode, not as numbers.",
        'pmean (atm) converted to kPa. No burn or extinction outcome column exists in this table.']
    rows = []
    for _, r in raw.iterrows():
        test = str(r['Test']).strip()
        test_id = f'ACME-Flame-Design-{kind[0]}-{test}'
        o2_col = 'XO2' if inverse else 'XO2 (init)'
        flow_cols = ['XO2', 'mO2 (mg/s)', 'mN2 (mg/s)'] if inverse else ['Xfuel', 'mfuel (mg/s)', 'mN2 (mg/s)']
        marker = next((_FD_MARKERS[str(r[c]).strip().lower()] for c in flow_cols if str(r[c]).strip().lower() in _FD_MARKERS), None)

        def value(column: str) -> float | None:
            return None if str(r[column]).strip().lower() in _FD_MARKERS else number(r[column], report, test_id, column)

        o2 = value(o2_col)
        pressure = value('pmean (atm)')
        row = {
            'test_id': test_id, 'investigation_id': 'ACME-Flame-Design', 'record_type': 'test',
            'series_id': f'{kind} flames, day {str(r["Day"]).strip()}',
            'source_ref': f'PSI-10, experimental table ({kind} Flame), test {test}',
            'fuel_name': 'ethylene' if inverse else _GAS.get(str(r['Fuel']).strip().lower(), str(r['Fuel']).strip().lower()),
            'oxygen_location': 'burner_supplied' if inverse else 'ambient',
            'x_o2': None if inverse else o2, 'burner_x_o2': o2 if inverse else None,
            'pressure_kpa': round(pressure * ATM_KPA, 3) if pressure is not None else None,
            'flame_type': kind.lower(), 'flow_mode': marker or 'steady',
            'adiabatic_flame_temp_k': value('Tad (K)'), 'stoichiometric_mixture_fraction': value('mean Zst'),
        }
        if inverse:
            row.update(o2_flow_mg_s=value('mO2 (mg/s)'), n2_flow_mg_s=value('mN2 (mg/s)'),
                       ambient_ethylene_fraction=value('XC2H4 initial'))
        else:
            row.update(fuel_fraction=value('Xfuel'), fuel_flow_mg_s=value('mfuel (mg/s)'), n2_flow_mg_s=value('mN2 (mg/s)'),
                       ambient_o2_final=value('XO2 (final)'))
        rows.append(row)
    df = pd.DataFrame(rows)
    report.rows_out = len(df)
    return df, report


def convert_flame_design(raw_dir: Path = RAW_DIR) -> list[tuple[pd.DataFrame, Report]]:
    return [_flame_design(raw_dir / FD_NORMAL_FILE, inverse=False), _flame_design(raw_dir / FD_INVERSE_FILE, inverse=True)]


CONVERTERS = {
    'flex': lambda raw_dir: [convert_flex(raw_dir)],
    'cfig': convert_cfig,
    'bass2': lambda raw_dir: [convert_bass2(raw_dir)],
    'saffire': convert_saffire,
    'samer': lambda raw_dir: [convert_samer(raw_dir)],
    'bre': lambda raw_dir: [convert_bre(raw_dir)],
    'cfi': lambda raw_dir: [convert_cfi(raw_dir)],
    'same': lambda raw_dir: [convert_same(raw_dir)],
    'daft': lambda raw_dir: [convert_daft(raw_dir)],
    'flex2': lambda raw_dir: [convert_flex2(raw_dir)],
    'slice': lambda raw_dir: [convert_slice(raw_dir)],
    'bass': lambda raw_dir: [convert_bass(raw_dir)],
    'spice': lambda raw_dir: [convert_spice(raw_dir)],
    'cld': lambda raw_dir: [convert_cld(raw_dir)],
    'efield': lambda raw_dir: [convert_efield(raw_dir)],
    'sflame': lambda raw_dir: [convert_sflame(raw_dir)],
    'flamedesign': convert_flame_design,
}


def write(name: str, raw_dir: Path = RAW_DIR, out_dir: Path = OUT_DIR) -> list[Report]:
    out_dir.mkdir(parents=True, exist_ok=True)
    reports = []
    for df, report in CONVERTERS[name](raw_dir):
        links = psi_source_links(report.psi_id)
        df['source_file'] = report.source_file
        df['source_url'] = links.get('url', '')
        df['psi_record_url'] = links.get('psi_record_url', '')
        df.to_csv(out_dir / report.source_file, index=False)  # same name as the raw PSI file
        reports.append(report)
    return reports


def main(argv: list[str]) -> int:
    names = argv or list(CONVERTERS)
    unknown = [n for n in names if n not in CONVERTERS]
    if unknown:
        print(f'Unknown investigation(s): {unknown}. Supported: {sorted(CONVERTERS)}')
        return 2
    for name in names:
        for report in write(name):
            problems: dict[str, int] = {}
            for issue in report.issues:
                problems[issue['problem']] = problems.get(issue['problem'], 0) + 1
            print(f'{report.source_file}: {report.rows_in} rows in -> {report.rows_out} rows out')
            for problem, count in sorted(problems.items(), key=lambda kv: -kv[1]):
                print(f'  {count:4d} x {problem}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
