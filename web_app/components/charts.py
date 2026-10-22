"""Charting utilities for telemetry visualization."""

from __future__ import annotations

from typing import Optional

import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots


def build_telemetry_figure(
    df: pd.DataFrame,
    ignition_time: Optional[float] = None,
    extinction_time: Optional[float] = None,
) -> go.Figure:
    """Create synchronized telemetry charts with event marker lines."""
    fig = make_subplots(
        rows=3,
        cols=1,
        shared_xaxes=True,
        vertical_spacing=0.06,
        subplot_titles=("Chamber Temperature (°C)", "Oxygen (%)", "Light Intensity (lux)"),
    )

    fig.add_trace(
        go.Scatter(x=df["timestamp"], y=df["chamber_temp_c"], name="Temp", line=dict(color="#e4572e")),
        row=1,
        col=1,
    )
    fig.add_trace(
        go.Scatter(x=df["timestamp"], y=df["oxygen_pct"], name="O₂", line=dict(color="#4c78a8")),
        row=2,
        col=1,
    )
    fig.add_trace(
        go.Scatter(
            x=df["timestamp"],
            y=df["light_intensity_lux"],
            name="Light",
            line=dict(color="#54a24b"),
        ),
        row=3,
        col=1,
    )

    for event_time, label, color in [
        (ignition_time, "Ignition", "#d62728"),
        (extinction_time, "Extinction", "#9467bd"),
    ]:
        if event_time is not None:
            fig.add_vline(x=event_time, line_dash="dash", line_color=color)
            fig.add_annotation(
                x=event_time,
                y=1.03,
                yref="paper",
                text=label,
                showarrow=False,
                font=dict(color=color),
            )

    fig.update_layout(height=800, legend=dict(orientation="h", y=1.08), margin=dict(t=70, b=40))
    fig.update_xaxes(title_text="Time (s)", row=3, col=1)
    return fig
