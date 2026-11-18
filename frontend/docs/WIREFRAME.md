# Dashboard wireframe — desktop and mobile

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Prometheus                                               Story · Ask AI │
├─────────────────────────────────────────────────────────────────────────┤
│ NASA SPACE APPS • SCIENTIFIC EVIDENCE                                 │
│ Prometheus                                 [Mission environment] [Mode]│
│ From combustion evidence to mission priorities                       │
├─────────────────┬─────────────────┬─────────────────┬─────────────────┤
│ 01 Evidence     │ 02 Mission      │ 03 Scenario     │ 04 Experimental │
│ Explorer        │ Ranking         │ Lab             │ Data Lab        │
├─────────────────┴─────────────────┴─────────────────┴─────────────────┤
│ Shared safety-function focus: [✓ Prevention] [✓ Detection] [✓ Supp.]  │
│                                               [Methods & Data ↗]       │
├────────────────────────┬────────────────────────────────────────────────┤
│ Contextual controls    │ Workspace content                              │
│                        │                                                │
│ EVIDENCE               │ Evidence catalog / side-by-side / source IDs    │
│ • Search / fuel / type │                                                │
│ • Geometry / units     │ MISSION                                         │
│ • O₂ / flow / sensors  │ Ranked cards + 5-factor breakdown              │
│                        │                                                │
│ RANKING                │ SCENARIO                                        │
│ • 5 weights            │ [Conditions] [Envelope] [Flame]                 │
│ • Formula disclosure   │ Model coverage, what-ifs, illustrative view    │
│                        │                                                │
│ DATA LAB               │ DATA LAB                                        │
│ • Upload               │ Scatter → click experiment → channels          │
│ • Type (ref only)      │ Synchronized time-series and event rules       │
│ • Confirm mapping      │                                                │
├────────────────────────┴────────────────────────────────────────────────┤
│ Research support · unknowns, partial gravity and provenance visible   │
└─────────────────────────────────────────────────────────────────────────┘

Mobile: header → vertically stacked/2-column workspace cards → safety chips
→ contextual controls → full-width evidence/plots. No hover-only essential actions.

Story page `/` and global chat remain unchanged.
```

## User journeys

**Mission planning:** choose habitat → select safety function(s) → rank investigations → inspect underlying evidence → select a condition in the Scenario Lab. Scores are transparent; gaps remain visible.

**Experimental analysis:** upload CSV/TSV/JSON → choose NASA *investigation type* for schema suggestions → confirm mapped axes/time/IDs → click plot point → inspect sourced metadata, true time-series if available → enable explicit anomaly rule. No upload is required to see empty states.
