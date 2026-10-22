#!/usr/bin/env python3
"""Generate synthetic microgravity combustion telemetry for the Flame in Freefall dashboard.

Produces 100 seconds of 10 Hz telemetry for several spaceflight materials, loosely
modelled on NASA SoFIE / Saffire burn experiments. One reference sample (MAT-001)
ignites at t = 25 s and extinguishes at t = 65 s; one material never ignites so the
pipeline's "no ignition" path can be tested.

Usage:
    python scripts/generate_mock_data.py
    python scripts/generate_mock_data.py --seed 7 --output data/mock_telemetry.csv
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = REPO_ROOT / "data" / "mock_telemetry.csv"

DURATION_S: float = 100.0
SAMPLE_RATE_HZ: int = 10

AMBIENT_TEMP_C: float = 22.0
AMBIENT_O2_PCT: float = 21.0
AMBIENT_PRESSURE_KPA: float = 101.3
BACKGROUND_LUX: float = 2.0
PRESSURE_PER_DEG_C: float = 0.004  # kPa rise per degree C of excess temperature

# Igniter heating applied to non-igniting samples (they warm up but never burn).
IGNITER_ON_S: float = 20.0
IGNITER_OFF_S: float = 30.0
IGNITER_HEAT_C: float = 15.0

COLUMNS: list[str] = [
    "timestamp",
    "chamber_temp_c",
    "oxygen_pct",
    "pressure_kPa",
    "light_intensity_lux",
    "sample_id",
    "material_name",
]


@dataclass(frozen=True)
class MaterialProfile:
    """Burn behaviour parameters for one synthetic material sample."""

    sample_id: str
    material_name: str
    ignites: bool
    ignition_s: float = 0.0
    extinction_s: float = 0.0
    peak_temp_c: float = AMBIENT_TEMP_C
    peak_lux: float = 0.0
    o2_consumed_pct: float = 0.0
    rise_tau_s: float = 1.5
    cool_tau_s: float = 4.0

    @property
    def burn_duration_s(self) -> float:
        """Nominal burn duration in seconds (0 for non-igniting samples)."""
        return self.extinction_s - self.ignition_s if self.ignites else 0.0


MATERIALS: tuple[MaterialProfile, ...] = (
    MaterialProfile(
        "MAT-001", "Cotton fabric", True,
        ignition_s=25.0, extinction_s=65.0,
        peak_temp_c=620.0, peak_lux=1800.0, o2_consumed_pct=1.2,
    ),
    MaterialProfile(
        "MAT-002", "PMMA", True,
        ignition_s=22.0, extinction_s=80.0,
        peak_temp_c=780.0, peak_lux=2600.0, o2_consumed_pct=2.0,
    ),
    MaterialProfile(
        "MAT-003", "Silicone rubber", True,
        ignition_s=28.0, extinction_s=52.0,
        peak_temp_c=460.0, peak_lux=1100.0, o2_consumed_pct=0.8,
    ),
    MaterialProfile(
        "MAT-004", "Nomex", True,
        ignition_s=31.0, extinction_s=43.0,
        peak_temp_c=340.0, peak_lux=600.0, o2_consumed_pct=0.3,
    ),
    MaterialProfile("MAT-005", "Kapton", False),
)


def time_axis() -> np.ndarray:
    """Return timestamps from 0.0 to 99.9 s at the configured sample rate."""
    n = int(DURATION_S * SAMPLE_RATE_HZ)
    return np.round(np.arange(n) / SAMPLE_RATE_HZ, 1)


def temperature_excess(profile: MaterialProfile, t: np.ndarray) -> np.ndarray:
    """Noise-free temperature above ambient (degrees C) over time."""
    excess = np.zeros_like(t)

    if not profile.ignites:
        on = (t >= IGNITER_ON_S) & (t < IGNITER_OFF_S)
        excess[on] = IGNITER_HEAT_C * (1 - np.exp(-(t[on] - IGNITER_ON_S) / 3.0))
        at_off = IGNITER_HEAT_C * (1 - np.exp(-(IGNITER_OFF_S - IGNITER_ON_S) / 3.0))
        post = t >= IGNITER_OFF_S
        excess[post] = at_off * np.exp(-(t[post] - IGNITER_OFF_S) / 6.0)
        return excess

    amplitude = profile.peak_temp_c - AMBIENT_TEMP_C
    duration = profile.burn_duration_s

    # Fast rise after ignition, then a slight decline as the fuel is consumed.
    burn = (t >= profile.ignition_s) & (t < profile.extinction_s)
    tb = t[burn] - profile.ignition_s
    excess[burn] = amplitude * (1 - np.exp(-tb / profile.rise_tau_s)) * (1 - 0.08 * tb / duration)

    # Exponential cool-down back to ambient after extinction.
    at_extinction = amplitude * (1 - np.exp(-duration / profile.rise_tau_s)) * 0.92
    post = t >= profile.extinction_s
    excess[post] = at_extinction * np.exp(-(t[post] - profile.extinction_s) / profile.cool_tau_s)
    return excess


def light_intensity(profile: MaterialProfile, t: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Flame luminosity (lux): background noise, plus a flickering flame while burning."""
    lux = BACKGROUND_LUX + rng.normal(0.0, 0.5, t.size)

    if profile.ignites:
        burn = (t >= profile.ignition_s) & (t < profile.extinction_s)
        tb = t[burn] - profile.ignition_s
        flame = profile.peak_lux * (1 - np.exp(-tb / 0.3))
        flicker = 1 + 0.08 * np.sin(2 * np.pi * 1.3 * tb) + rng.normal(0.0, 0.03, tb.size)
        lux[burn] += flame * flicker

        # Flame light dies out much faster than the temperature.
        post = t >= profile.extinction_s
        lux[post] += profile.peak_lux * np.exp(-(t[post] - profile.extinction_s) / 0.4)

    return np.clip(lux, 0.0, None)


def oxygen_level(profile: MaterialProfile, t: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Chamber oxygen (%): consumed linearly during the burn, stays depleted afterwards."""
    o2 = np.full_like(t, AMBIENT_O2_PCT)
    if profile.ignites:
        fraction_burned = np.clip((t - profile.ignition_s) / profile.burn_duration_s, 0.0, 1.0)
        o2 -= profile.o2_consumed_pct * fraction_burned
    return o2 + rng.normal(0.0, 0.02, t.size)


def generate_sample(profile: MaterialProfile, rng: np.random.Generator) -> pd.DataFrame:
    """Build the full telemetry table for one material sample."""
    t = time_axis()
    excess = temperature_excess(profile, t)

    temp = AMBIENT_TEMP_C + excess + rng.normal(0.0, 0.3, t.size) + rng.normal(0.0, 1.0, t.size) * 0.015 * excess
    pressure = AMBIENT_PRESSURE_KPA + PRESSURE_PER_DEG_C * excess + rng.normal(0.0, 0.02, t.size)

    return pd.DataFrame(
        {
            "timestamp": t,
            "chamber_temp_c": np.round(temp, 2),
            "oxygen_pct": np.round(oxygen_level(profile, t, rng), 3),
            "pressure_kPa": np.round(pressure, 3),
            "light_intensity_lux": np.round(light_intensity(profile, t, rng), 1),
            "sample_id": profile.sample_id,
            "material_name": profile.material_name,
        },
        columns=COLUMNS,
    )


def generate_dataset(seed: int = 42) -> pd.DataFrame:
    """Generate telemetry for every material, each with its own reproducible random stream."""
    frames = [
        generate_sample(profile, np.random.default_rng([seed, index]))
        for index, profile in enumerate(MATERIALS)
    ]
    return pd.concat(frames, ignore_index=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--seed", type=int, default=42, help="Random seed (default: 42)")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help=f"Output CSV (default: {DEFAULT_OUTPUT})")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    df = generate_dataset(seed=args.seed)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(args.output, index=False)

    print(f"Wrote {len(df):,} rows to {args.output}")
    for profile in MATERIALS:
        if profile.ignites:
            print(
                f"  {profile.sample_id}  {profile.material_name:<16} "
                f"ignition {profile.ignition_s:>5.1f}s  extinction {profile.extinction_s:>5.1f}s  "
                f"peak ~{profile.peak_temp_c:.0f}°C"
            )
        else:
            print(f"  {profile.sample_id}  {profile.material_name:<16} no ignition")


if __name__ == "__main__":
    main()
