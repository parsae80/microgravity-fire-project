"""Streamlit dashboard entry point for microgravity fire analysis."""

from __future__ import annotations

from io import StringIO

import pandas as pd
import streamlit as st

from ai_engine.pipeline import run_analysis_pipeline
from config import CONFIG
from web_app.components.charts import build_telemetry_figure
from web_app.components.human_validation import render_human_validation_panel
from web_app.components.leaderboard import render_material_leaderboard


@st.cache_data
def load_default_data() -> pd.DataFrame:
    """Load bundled synthetic telemetry data."""
    return pd.read_csv(CONFIG.data_file)


def _load_input_df() -> pd.DataFrame:
    """Load telemetry from file uploader or bundled dataset."""
    uploaded = st.sidebar.file_uploader("Upload telemetry CSV", type=["csv"])
    if uploaded is None:
        return load_default_data()

    try:
        content = uploaded.getvalue().decode("utf-8")
        return pd.read_csv(StringIO(content))
    except Exception as exc:
        st.error(f"Failed to read uploaded file: {exc}")
        return load_default_data()


def main() -> None:
    """Render dashboard UI."""
    st.set_page_config(page_title=CONFIG.project_name, layout="wide")
    st.title("🔥 Flame in Freefall")
    st.caption("AI-powered fire safety insights from microgravity combustion telemetry")

    df = _load_input_df()
    if df.empty:
        st.error("No telemetry records available.")
        return

    material_name = str(df.get("material_name", pd.Series([CONFIG.default_material])).iloc[0])
    sample_id = str(df.get("sample_id", pd.Series(["unknown"])).iloc[0])

    st.sidebar.markdown("### Experiment Context")
    st.sidebar.write(f"**Sample ID:** {sample_id}")
    st.sidebar.write(f"**Material:** {material_name}")

    result = run_analysis_pipeline(
        df,
        material_metadata={"material_name": material_name, "sample_id": sample_id},
    )
    events = result["events"]

    override_ignition, override_extinction = render_human_validation_panel(
        min_time=float(df["timestamp"].min()),
        max_time=float(df["timestamp"].max()),
        detected_ignition=events.get("ignition_time"),
        detected_extinction=events.get("extinction_time"),
    )

    col_metrics, col_summary = st.columns([1, 2])
    with col_metrics:
        st.subheader("Risk Scorecard")
        st.metric("Risk Level", result["risk"]["risk_level"])
        st.metric("Risk Score", f"{result['risk']['risk_score']:.1f}")
        st.metric("Peak Temp (°C)", f"{events['peak_temp']:.1f}")
        st.metric(
            "Burn Duration (s)",
            f"{max(0.0, (override_extinction or 0) - (override_ignition or 0)):.1f}",
        )

    with col_summary:
        st.subheader("LLM Agent Engineering Brief")
        st.markdown(result["summary"])

    st.plotly_chart(
        build_telemetry_figure(
            df=df,
            ignition_time=override_ignition,
            extinction_time=override_extinction,
        ),
        use_container_width=True,
    )

    render_material_leaderboard(
        [
            {
                "sample_id": sample_id,
                "material_name": material_name,
                "risk_score": result["risk"]["risk_score"],
                "risk_level": result["risk"]["risk_level"],
            }
        ]
    )


if __name__ == "__main__":
    main()
