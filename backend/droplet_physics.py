"""Textbook droplet-combustion estimates (classical d² law) to compare with the data-trained models.

These are approximate, idealised quantities, not NASA measurements and not the trained model:
- Spalding transfer number B = [Y_O2,∞ ΔH_c / ν_O2 + c_p,g (T∞ − T_boil)] / L_v
- gas thermal diffusivity α = k_g / (ρ_g c_p,g) of the ambient mixture at a film temperature
- textbook burning-rate constant K = 8 k_g / (ρ_l c_p,g) · ln(1 + B)

Property values are typical literature values (cf. Turns, *An Introduction to Combustion*, fuel and gas property
appendices), rounded; gas properties are taken at one film temperature, and mixture rules are simple (mass-weighted
c_p, mole-weighted k). The classical formula ignores radiation, sooting and transient heating, so it usually
over-predicts the K measured in microgravity.
"""
from __future__ import annotations

import math

R_UNIVERSAL = 8.314  # J/(mol K)
T_AMBIENT_K = 300.0
T_FILM_K = 1000.0  # single film temperature for gas properties (stated on the page)

# Liquid fuels burned in FLEX. ν_O2 = kg O2 per kg fuel at stoichiometry.
FUELS = {
    'heptane': {'formula': 'C7H16', 'mw': 100.2, 't_boil_k': 371.6, 'l_v_j_kg': 316e3, 'dh_c_j_kg': 44.9e6,
                'rho_l_kg_m3': 684.0, 'nu_o2': 11 * 32.0 / 100.2},
    'methanol': {'formula': 'CH3OH', 'mw': 32.04, 't_boil_k': 337.8, 'l_v_j_kg': 1100e3, 'dh_c_j_kg': 20.1e6,
                 'rho_l_kg_m3': 791.0, 'nu_o2': 1.5 * 32.0 / 32.04},
}
FUELS['n-heptane'] = FUELS['heptane']

# Ambient gas species near T_FILM_K: molar mass (g/mol), conductivity (W/m K), heat capacity (J/kg K).
GASES = {
    'o2': {'mw': 32.0, 'k': 0.0719, 'cp': 1090.0},
    'n2': {'mw': 28.01, 'k': 0.0667, 'cp': 1167.0},
    'co2': {'mw': 44.01, 'k': 0.0680, 'cp': 1234.0},
    'he': {'mw': 4.003, 'k': 0.354, 'cp': 5193.0},
}


def _mixture(x_o2: float, x_co2: float, x_he: float) -> dict | None:
    x = {'o2': x_o2, 'co2': x_co2, 'he': x_he}
    x['n2'] = 1.0 - sum(x.values())  # balance is nitrogen
    if x['n2'] < -1e-9 or any(v < 0 for v in x.values()):
        return None
    mw = sum(x[s] * GASES[s]['mw'] for s in x)
    y = {s: x[s] * GASES[s]['mw'] / mw for s in x}  # mass fractions
    return {'mw': mw, 'y_o2': y['o2'],
            'cp': sum(y[s] * GASES[s]['cp'] for s in x),
            'k': sum(x[s] * GASES[s]['k'] for s in x)}


def droplet_estimates(inputs: dict) -> dict:
    """Spalding B, gas thermal diffusivity and textbook K for a FLEX fuel; {} when inputs are insufficient."""
    x_o2, p_kpa = inputs.get('x_o2'), inputs.get('pressure_kpa')
    if x_o2 is None or p_kpa is None or float(p_kpa) <= 0:
        return {}
    mix = _mixture(float(x_o2), float(inputs.get('x_co2') or 0), float(inputs.get('x_he') or 0))
    if mix is None:
        return {}
    rho_g = float(p_kpa) * 1e3 * mix['mw'] * 1e-3 / (R_UNIVERSAL * T_FILM_K)
    out = {'alpha_film_m2_s': mix['k'] / (rho_g * mix['cp']), 'film_temperature_k': T_FILM_K,
           'estimate_note': 'Textbook estimate (classical d² law, typical property values); not a measurement.'}
    fuel = FUELS.get(str(inputs.get('fuel_name') or '').strip().lower())
    if fuel:
        b = (mix['y_o2'] * fuel['dh_c_j_kg'] / fuel['nu_o2'] + mix['cp'] * (T_AMBIENT_K - fuel['t_boil_k'])) / fuel['l_v_j_kg']
        if b > 0:
            out['spalding_B'] = b
            out['k_textbook_mm2_s'] = 8 * mix['k'] / (fuel['rho_l_kg_m3'] * mix['cp']) * math.log1p(b) * 1e6
    return out
