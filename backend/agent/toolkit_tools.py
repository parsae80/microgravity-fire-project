"""Microgravity Combustion Toolkit calculations exposed as Prometheus AI tools.

The toolkit (backend/microgravity_combustion_toolkit) ships JSON tool definitions and a dispatcher
(orchestrator_bridge.execute_tool). Only calculations that need no reviewed evidence bundle are
registered here: unit conversions, atmosphere comparison, gravity labels, input checks and the
idealized d2-law droplet formulas. The model must not do this arithmetic itself.
"""
from __future__ import annotations

import json
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any

TOOLKIT_DIR = Path(__file__).resolve().parents[1] / 'microgravity_combustion_toolkit'
TOOLKIT_TOOLS = (
    'convert_pressure', 'normalize_oxygen', 'calculate_partial_o2', 'compare_atmospheres', 'classify_gravity',
    'calculate_d2_burning_time', 'calculate_d2_diameter', 'validate_conditions',
)


@lru_cache(maxsize=1)
def _bridge() -> Any:
    # The toolkit imports itself as the top-level package `scientific_tools`.
    if str(TOOLKIT_DIR) not in sys.path:
        sys.path.insert(0, str(TOOLKIT_DIR))
    import orchestrator_bridge
    return orchestrator_bridge


@lru_cache(maxsize=1)
def definitions() -> dict[str, dict[str, Any]]:
    items = json.loads((TOOLKIT_DIR / 'TOOL_DEFINITIONS.json').read_text())
    by_name = {}
    for item in items:
        fn = item.get('function', item)
        if fn['name'] in TOOLKIT_TOOLS:
            by_name[fn['name']] = fn
    return by_name


def run(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    result = _bridge().execute_tool(name, arguments)
    # Keep the answer-relevant parts; drop echoed inputs and empty lists to save model context.
    return {k: v for k, v in result.items() if k not in ('inputs', 'software_version') and v not in ([], {}, None)}


def build_toolkit_tools() -> list[Any]:
    """LangChain tools whose argument schemas come straight from TOOL_DEFINITIONS.json."""
    from langchain_core.tools import StructuredTool

    tools = []
    for name, spec in definitions().items():
        async def call(_name: str = name, **kwargs: Any) -> dict[str, Any]:
            return run(_name, kwargs)
        tools.append(StructuredTool.from_function(
            coroutine=call, name=name,
            description=f"Microgravity Combustion Toolkit calculation. {spec['description']}",
            args_schema=spec['parameters']))
    return tools
