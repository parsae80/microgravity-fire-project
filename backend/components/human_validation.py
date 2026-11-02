"""Human-in-the-loop validation controls for event overrides."""

from __future__ import annotations

from typing import Optional

import streamlit as st


def render_human_validation_panel(
    min_time: float,
    max_time: float,
    detected_ignition: Optional[float],
    detected_extinction: Optional[float],
) -> tuple[Optional[float], Optional[float]]:
    """Render manual override sliders for ignition/extinction times."""
    st.subheader("Human-in-the-Loop Event Review")

    enable_override = st.checkbox("Enable manual overrides", value=False)
    if not enable_override:
        return detected_ignition, detected_extinction

    ignition_default = float(detected_ignition) if detected_ignition is not None else min_time
    extinction_default = float(detected_extinction) if detected_extinction is not None else max_time

    manual_ignition = st.slider(
        "Override ignition time (s)",
        min_value=float(min_time),
        max_value=float(max_time),
        value=float(ignition_default),
        step=0.1,
    )
    manual_extinction = st.slider(
        "Override extinction time (s)",
        min_value=float(min_time),
        max_value=float(max_time),
        value=float(extinction_default),
        step=0.1,
    )

    if manual_extinction < manual_ignition:
        st.warning("Extinction time cannot be earlier than ignition; using detected values instead.")
        return detected_ignition, detected_extinction

    return manual_ignition, manual_extinction
