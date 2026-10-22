"""Leaderboard table for material flammability risk ranking."""

from __future__ import annotations

import pandas as pd
import streamlit as st


def render_material_leaderboard(rows: list[dict]) -> None:
    """Render sortable risk ranking for tested materials."""
    st.subheader("Material Flammability Leaderboard")
    if not rows:
        st.info("No leaderboard data available yet.")
        return

    board_df = pd.DataFrame(rows)
    for required in ["material_name", "risk_score", "risk_level"]:
        if required not in board_df.columns:
            st.error(f"Leaderboard data missing required column: {required}")
            return

    board_df = board_df.sort_values(by="risk_score", ascending=False).reset_index(drop=True)
    st.dataframe(board_df, use_container_width=True)
