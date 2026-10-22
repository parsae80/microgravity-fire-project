"""LLM agent wrapper for executive fire safety summaries."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass
class FireSafetySummarizerAgent:
    """Generate structured mission safety summaries using an LLM or fallback logic."""

    model_name: str = "gemini-2.5-pro"

    def summarize(self, analysis_payload: dict) -> str:
        """Return an executive briefing from analysis payload.

        Uses a Gemini model when `GOOGLE_API_KEY` is available, otherwise returns a
        deterministic mock summary suitable for local/offline workflows.
        """
        api_key = os.getenv("GOOGLE_API_KEY")
        if not api_key:
            return self._mock_summary(analysis_payload)

        try:
            from google import genai

            client = genai.Client(api_key=api_key)
            prompt = self._build_prompt(analysis_payload)
            response = client.models.generate_content(model=self.model_name, contents=prompt)
            text = getattr(response, "text", "").strip()
            return text or self._mock_summary(analysis_payload)
        except Exception:
            return self._mock_summary(analysis_payload)

    @staticmethod
    def _build_prompt(analysis_payload: dict) -> str:
        return (
            "You are an aerospace fire safety analyst. Provide a concise executive "
            "engineering briefing with sections: Experiment Overview, Key Events, "
            "Risk Assessment, Operational Recommendations.\n"
            f"Telemetry analysis payload: {analysis_payload}"
        )

    @staticmethod
    def _mock_summary(analysis_payload: dict) -> str:
        events = analysis_payload.get("events", {})
        risk = analysis_payload.get("risk", {})
        material = analysis_payload.get("material", {})
        return (
            "### Executive Engineering Briefing\n"
            f"- **Material**: {material.get('material_name', 'Unknown')}\n"
            f"- **Ignition**: {events.get('ignition_time', 'Not detected')} s\n"
            f"- **Extinction**: {events.get('extinction_time', 'Not detected')} s\n"
            f"- **Peak Temperature**: {events.get('peak_temp', 'N/A')} °C\n"
            f"- **Burn Duration**: {events.get('burn_duration', 'N/A')} s\n"
            f"- **Risk Level**: {risk.get('risk_level', 'UNKNOWN')} "
            f"(score={risk.get('risk_score', 'N/A')})\n\n"
            "Primary concern is microgravity flame persistence and delayed oxygen "
            "depletion behavior. Recommend additional suppression threshold checks "
            "for autonomous spacecraft safety systems."
        )
