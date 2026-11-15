# Microgravity Combustion Toolkit

Python tools for checking combustion experiment conditions, performing basic calculations, and comparing research evidence. **This is not a validated fire-risk or flame-prediction system.**

## Get started

```bash
python -m pip install -e ".[dev]"
python -m pytest -q
```

For LLM integration, use `TOOL_DEFINITIONS.json` to register tools and `orchestrator_bridge.py` to execute calls. See `README_FOR_ORCHESTRATOR.md` for tool-selection rules. Uploading documentation alone does not enable execution.

## What the tools do

| Tool or module | Use it for |
|---|---|
| `pressure`, `oxygen`, `atmosphere` | Unit conversions and atmospheric calculations |
| `gravity`, `validation` | Operational gravity labels and input checks |
| `droplet` | Idealized constant-K d²-law calculations |
| `cases`, `provenance`, `quantities` | Structured experiment records, units, and source tracking |
| `prediction/applicability.py` | Check whether a particular model is suitable for a case |
| `prediction/dimensionless.py` | Calculate Grashof, Reynolds, and Richardson diagnostics |
| `prediction/evidence_flags.py` | Match cool-flame questions to supplied reviewed observations |
| `prediction/coefficient_transfer.py` | Assess coefficient reuse against documented conditions and validation windows |

The prediction tools check their own inputs. Missing evidence or unsupported conditions produce explicit results, not guessed predictions. The applicability gate can return `research_only`, `defer_to_tool`, or `blocked`; **`defer_to_tool` means the selected tool must run its own checks, not that prediction is approved.**

## Example

```python
from scientific_tools import calculate_d2_burning_time

# Example K supplied by the caller; not a universal fuel constant.
result = calculate_d2_burning_time(1.0, 0.5)
print(result.to_dict())
```

The d²-law estimates an idealized diameter endpoint, **not flame extinction**. For the constant-K applicability gate, zero flow is the default; a near-quiescent allowance up to 1 cm/s requires an explicit override and carries an uncertainty warning. This tolerance is a project convention, not a validated physical boundary.

## Files and next steps

- `scientific_tools/prediction/README.md` — concise prediction-tool usage and limitations.
- `README_FOR_ORCHESTRATOR.md` — which tools the LLM should call and how to interpret outcomes.
- `UPLOAD_GUIDE.md` — which files to provide to the orchestrator.
- `schemas/` and `examples/` — input formats and synthetic sample cases.
- `ROADMAP.md` — planned development and validation work.

**Data status:** The toolkit has an evidence-bundle interface, but no real NASA dataset is included in this release. Software tests do not establish experimental accuracy. Do not use these tools for safety-critical decisions.
