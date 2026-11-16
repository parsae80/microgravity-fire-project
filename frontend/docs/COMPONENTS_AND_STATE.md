# Component hierarchy and state strategy

```text
RootLayout
├─ SiteHeader (existing)
├─ StoryPage (existing, unchanged)
├─ DashboardPage
│  ├─ Habitat selector / audience toggle     [Zustand]
│  ├─ Workspace navigation                    [Zustand: tab]
│  ├─ Methods & Data secondary entry
│  ├─ SafetyFocusFilter                       [Zustand: functions]
│  └─ Active workspace (lazy React component)
│     ├─ EvidenceExplorer                    [api.investigations]
│     │  ├─ Local typed scientific filters   [component state]
│     │  ├─ Evidence catalog / comparison
│     │  └─ Test-level compare               [api.compare]
│     ├─ MissionRanking                      [api.rank]
│     │  ├─ Weight sliders                   [Zustand: weights]
│     │  ├─ Component & source flags
│     │  └─ Inspect evidence action          [Zustand: evidenceQuery/tab]
│     ├─ ScenarioLab
│     │  ├─ FireSandbox                       [existing]
│     │  ├─ HabitatEnvelope                   [existing]
│     │  └─ FlameScene3D                     [existing]
│     ├─ ExperimentalDataLab
│     │  ├─ Local upload and schema suggestions
│     │  ├─ User mapping editor
│     │  ├─ Plotly 2D / optional 3D
│     │  ├─ Selected record / synchronized time-series
│     │  └─ Optional existing server telemetry analysis
│     └─ MethodsData
│        └─ ModelCard                         [existing]
└─ ChatWidget                               [existing, unchanged]
```

## State ownership

**Shared Zustand:** `tab`, `habitatKey`, `habitats`, `audience`, `functions`, `weights`, `family`, `inputs`, `gravityView`, `evidenceQuery`, and existing chat state. The two research-facing workspaces read one common safety function list and habitat context. ScenarioLab reuses the same `family/inputs` as the existing prediction sandbox and flame visualizer.

**Component-local state:** evidence filter panel (fuel, sizes, sensors), comparison picks, Data Lab File/parsed rows/mappings, selected experiment, plot camera toggle, replay time range, hover timestamp, anomaly threshold. Large user datasets must NOT live in global chat state or be sent to the agent implicitly.

**Backend-controlled state:** real investigation summaries, rankings, model-card metrics, and provenance. API failures display explicit error; the upload lab works locally without backend.

**URL migration:** the dashboard recognizes legacy `?tab=explore|envelope|sandbox|telemetry|visualizer|models`; new internal names are `evidence|ranking|scenario|data|methods`.

**API boundary:** frontend-only redesign. No changes to teammate-owned `/api/agent` or existing FastAPI routers. The optional legacy `/api/telemetry` POST remains behind a user-initiated advanced action.
