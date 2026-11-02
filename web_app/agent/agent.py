"""Fire-safety agent: Claude with tool use over the backend.

Two styles: "brief" (structured engineering brief) and "chat" (conversational
answers with history). LLM_PROVIDER=anthropic + ANTHROPIC_API_KEY enables the
agent; without them a deterministic template brief is built from the same tools.
Every number in the final answer is checked against tool outputs, user inputs
and the conversation so far.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

from web_app.agent.tools import TOOL_SPECS, run_tool
from web_app.config import CONFORMAL_ALPHA, HABITATS

MODEL = os.environ.get("LLM_MODEL", "claude-sonnet-5-5")
MAX_STEPS = 6
MAX_HISTORY_TURNS = 8

_SHARED_RULES = """Rules:
1. Call tools to gather evidence before stating anything about data, tests, predictions, rankings or gaps. Never answer those from memory.
2. Every number you write must come from a tool result, the user's inputs or earlier messages (rounding is fine). Never invent values.
3. PSI has no Moon or Mars combustion data. For partial gravity, describe only the bounds between microgravity and 1 g results.
4. Say plainly when a model is not trained, data is missing, or coverage is 'extrapolation'.
5. Cite evidence with investigation/test IDs and document sources returned by tools.
6. This is research decision support, never a certified safety rating. Rockets and propellants are out of scope."""

BRIEF_PROMPT = f"""You are the Flame in Freefall engineering-brief agent. You write fire-safety research briefs \
for crewed habitats using ONLY NASA PSI data exposed through your tools.
{_SHARED_RULES}
Format: markdown with sections ## Situation, ## Evidence, ## Model outlook, ## Gaps & uncertainty, \
## Recommended next steps. About 250 words."""

CHAT_PROMPT = f"""You are the Flame in Freefall assistant, a fire-safety research agent for crewed habitats \
(spacecraft, space stations, Moon and Mars bases, pressurized rovers). You answer questions in a chat, using \
ONLY NASA PSI data exposed through your tools.
{_SHARED_RULES}
7. Brief explanations of combustion concepts (e.g. why flames turn round without gravity) are fine without tools, \
but add no numbers to them.
Style: conversational and concise, under about 150 words unless the user asks for more. Use short markdown \
bullets when they help. No fixed section headings."""

_NUMBER = re.compile(r"(?<![\w.\-])\d+(?:\.\d+)?")


def _client():
    if os.environ.get("LLM_PROVIDER", "").lower() != "anthropic" or not os.environ.get("ANTHROPIC_API_KEY"):
        return None
    try:
        import anthropic
    except ImportError:
        return None
    return anthropic.Anthropic()


def _collect_numbers(obj: Any, out: list[float]) -> None:
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        out.append(float(obj))
    elif isinstance(obj, str):
        out.extend(float(n) for n in _NUMBER.findall(obj))
    elif isinstance(obj, dict):
        for v in obj.values():
            _collect_numbers(v, out)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            _collect_numbers(v, out)


def check_grounding(text: str, sources: list[Any]) -> dict:
    pool: list[float] = []
    for s in sources:
        _collect_numbers(s, pool)
    body = re.sub(r"\[\d+\]", "", text)
    ungrounded = []
    for raw in _NUMBER.findall(body):
        n = float(raw)
        if n.is_integer() and n <= 10:      # list markers, small counts
            continue
        if not any(abs(n - v) <= max(0.025 * abs(v), 0.05) or abs(n - 100 * v) <= max(0.025 * abs(100 * v), 0.05)
                   for v in pool):
            ungrounded.append(raw)
    return {"ok": not ungrounded, "ungrounded": sorted(set(ungrounded))[:10]}


def _summarize(out: dict) -> str:
    if "error" in out:
        return f"error: {out['error']}"
    if "top" in out:
        return f"{len(out['top'])} investigations ranked"
    if "predictions" in out:
        return ", ".join(f"{p['model']}: {p['status']}" for p in out["predictions"]) or "no models"
    if "untested_conditions_near_habitats" in out:
        return f"{len(out['untested_conditions_near_habitats'])} gap regions"
    if "passages" in out:
        return f"{len(out['passages'])} passages"
    if "models" in out:
        return f"{len(out['models'])} models"
    return ", ".join(out.keys())


def _context(habitat: str, family: str | None, inputs: dict) -> dict:
    return {"habitat": habitat, "family": family, "inputs": inputs if family else None}


def _history_messages(history: list[dict] | None) -> list[dict]:
    """Prior turns as alternating user/assistant messages, starting with a user turn."""
    msgs: list[dict] = []
    for turn in (history or [])[-MAX_HISTORY_TURNS:]:
        role, content = turn.get("role"), str(turn.get("content", "")).strip()
        if role not in ("user", "assistant") or not content:
            continue
        if msgs and msgs[-1]["role"] == role:
            msgs[-1]["content"] += "\n\n" + content
        else:
            msgs.append({"role": role, "content": content})
    while msgs and msgs[0]["role"] != "user":
        msgs.pop(0)
    if msgs and msgs[-1]["role"] == "user":   # the current message is appended separately
        msgs.pop()
    return msgs


def run_agent(task: str, habitat: str, family: str | None, inputs: dict,
              history: list[dict] | None = None, style: str = "brief") -> dict:
    client = _client()
    if client is None:
        return template_brief(task, habitat, family, inputs,
                              warning="LLM not configured: template answer generated from the same tools.")

    system = CHAT_PROMPT if style == "chat" else BRIEF_PROMPT
    context = _context(habitat, family, inputs)
    prior = _history_messages(history)
    messages: list[dict] = prior + [{"role": "user", "content":
                                     f"{task}\n\n(UI context, user inputs not measurements: {json.dumps(context)})"}]
    trace: list[dict] = []
    sources: list[Any] = [context, [m["content"] for m in prior]]

    try:
        resp = None
        for _ in range(MAX_STEPS):
            resp = client.messages.create(model=MODEL, max_tokens=1500, system=system,
                                          tools=TOOL_SPECS, messages=messages)
            messages.append({"role": "assistant", "content": resp.content})
            if resp.stop_reason != "tool_use":
                break
            results = []
            for block in resp.content:
                if block.type == "tool_use":
                    out = run_tool(block.name, block.input)
                    sources.append(out)
                    trace.append({"tool": block.name, "input": block.input, "summary": _summarize(out)})
                    results.append({"type": "tool_result", "tool_use_id": block.id, "content": json.dumps(out)})
            messages.append({"role": "user", "content": results})
        else:
            messages.append({"role": "user", "content": "Answer now using the evidence gathered."})
            resp = client.messages.create(model=MODEL, max_tokens=1500, system=system, tools=TOOL_SPECS,
                                          tool_choice={"type": "none"}, messages=messages)
        answer = "".join(getattr(b, "text", "") for b in resp.content).strip()
    except Exception as exc:  # noqa: BLE001 - fall back so the demo never breaks
        return template_brief(task, habitat, family, inputs,
                              warning=f"Agent error ({type(exc).__name__}); template answer shown.")

    grounding = check_grounding(answer, sources)
    warnings = [] if grounding["ok"] else ["Some numbers could not be traced to tool outputs; verify before use."]
    return {"answer": answer, "mode": "agent", "model": MODEL, "steps": len(trace), "trace": trace,
            "grounding": grounding, "warnings": warnings}


def _f(v: Any, d: int = 1) -> str:
    return "—" if v is None else f"{v:.{d}f}"


def template_brief(task: str, habitat: str, family: str | None, inputs: dict, warning: str | None = None) -> dict:
    trace: list[dict] = []

    def call(name: str, **args: Any) -> dict:
        out = run_tool(name, args)
        trace.append({"tool": name, "input": args, "summary": _summarize(out)})
        return out

    h = HABITATS[habitat]
    ranked = call("rank_investigations", habitat=habitat, top_k=3)
    hv = ranked.get("habitat", {})
    lines = ["## Situation",
             f"Question: {task}",
             f"Habitat: {h.label}, O₂ {_f(hv.get('o2_pct'), 0)}% at {_f(hv.get('pressure_psi'))} psi"
             + (f", gravity {h.gravity_g} g." if h.gravity_g is not None else ".")
             + (" The atmosphere is an assumption." if h.assumption else ""),
             "", "## Evidence"]
    for r in ranked.get("top", []):
        flags = f"; flags: {', '.join(r['flags'])}" if r["flags"] else ""
        lines.append(f"- **{r['investigation_id']}** ({r['family']}): relevance {_f(r['score'], 2)}, "
                     f"{r['n_tests_loaded']} tests loaded{flags}")

    if family:
        pred = call("predict_fire", family=family, inputs=inputs, habitat=habitat)
        lines += ["", "## Model outlook"]
        conf = f"{round((1 - CONFORMAL_ALPHA) * 100)}%"
        for p in pred.get("predictions", []):
            if p["status"] != "ok":
                lines.append(f"- {p['model']}: {p.get('message') or p['status']}")
            elif "probability_pct" in p:
                lines.append(f"- {p['model']}: {_f(p['probability_pct'], 0)}% ({conf} set: "
                             f"{', '.join(p['conformal_set']) or 'empty'}); coverage: {p['coverage']}")
            else:
                lo, hi = p["interval"]
                lines.append(f"- {p['model']}: {_f(p['value'], 2)} {p['units']} ({conf} interval "
                             f"{_f(lo, 2)}–{_f(hi, 2)}); coverage: {p['coverage']}")
        if pred.get("gravity_bounds"):
            lines.append(f"- Gravity: {pred['gravity_bounds']['note']}")

    gaps = call("evidence_gaps", top_k=3)
    lines += ["", "## Gaps & uncertainty",
              f"- Microgravity ambient-O₂ tests loaded: {gaps.get('microgravity_ambient_tests_loaded', 0)}"]
    for g in gaps.get("untested_conditions_near_habitats", []):
        lines.append(f"- Untested: O₂ {_f(g['o2_pct'][0], 0)}–{_f(g['o2_pct'][1], 0)}%, "
                     f"{_f(g['pressure_psi'][0])}–{_f(g['pressure_psi'][1])} psi (near {g['nearest_habitat']})")
    lines += ["", "## Recommended next steps",
              "- Review the PSI records and NTRS reports of the top-ranked investigations.",
              "- Prioritize the untested conditions above for future partial-gravity tests (LUCI, FM2).",
              "- Treat all outputs as research decision support, not a certified safety rating."]

    return {"answer": "\n".join(lines), "mode": "template", "model": None, "steps": len(trace), "trace": trace,
            "grounding": {"ok": True, "ungrounded": []}, "warnings": [warning] if warning else []}
