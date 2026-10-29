<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { analyzeFile, fetchDefault, fetchFigure } from './api'
import UploadPanel from './components/UploadPanel.vue'
import ContextCard from './components/ContextCard.vue'
import HumanValidation from './components/HumanValidation.vue'
import RiskScorecard from './components/RiskScorecard.vue'
import EngineeringBrief from './components/EngineeringBrief.vue'
import TelemetryChart from './components/TelemetryChart.vue'
import MaterialLeaderboard from './components/MaterialLeaderboard.vue'

const analysis = ref(null)
const figure = ref(null)
const loading = ref(false)
const error = ref('')
const sourceName = ref('Bundled telemetry')
const ignition = ref(null)
const extinction = ref(null)

function applyAnalysis(data) {
  analysis.value = data
  figure.value = data.figure
  ignition.value = data.events?.ignition_time ?? null
  extinction.value = data.events?.extinction_time ?? null
}

async function loadDefault({ keepError = false } = {}) {
  loading.value = true
  if (!keepError) error.value = ''
  try {
    applyAnalysis(await fetchDefault())
    sourceName.value = 'Bundled telemetry'
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

async function onUpload(file) {
  loading.value = true
  error.value = ''
  try {
    applyAnalysis(await analyzeFile(file))
    sourceName.value = file.name
    loading.value = false
  } catch (e) {
    error.value = `Failed to read uploaded file: ${e.message}`
    await loadDefault({ keepError: true })
  }
}

// Redraw the chart when the user overrides event times (debounced).
let timer = null
let requestSeq = 0
watch([ignition, extinction], ([ign, ext]) => {
  if (!analysis.value) return
  clearTimeout(timer)
  timer = setTimeout(async () => {
    const detected = analysis.value.events ?? {}
    if (ign === (detected.ignition_time ?? null) && ext === (detected.extinction_time ?? null)) {
      figure.value = analysis.value.figure
      return
    }
    const seq = ++requestSeq
    try {
      const res = await fetchFigure({
        dataset_id: analysis.value.dataset_id,
        ignition_time: ign,
        extinction_time: ext,
      })
      if (seq === requestSeq) figure.value = res.figure
    } catch (e) {
      error.value = e.message
    }
  }, 250)
})

const burnDuration = computed(() =>
  Math.max(0, (extinction.value ?? 0) - (ignition.value ?? 0)),
)

const leaderboardRows = computed(() =>
  analysis.value
    ? [
        {
          sample_id: analysis.value.sample_id,
          material_name: analysis.value.material_name,
          risk_score: analysis.value.risk.risk_score,
          risk_level: analysis.value.risk.risk_level,
        },
      ]
    : [],
)

onMounted(() => loadDefault())
</script>

<template>
  <div class="app">
    <header class="topbar">
      <div>
        <h1>🔥 Flame in Freefall</h1>
        <p class="subtitle">AI-powered fire safety insights from microgravity combustion telemetry</p>
      </div>
      <span v-if="loading" class="status"><span class="spinner" /> Analyzing…</span>
    </header>

    <div class="layout">
      <aside class="sidebar">
        <UploadPanel
          :source-name="sourceName"
          :disabled="loading"
          @upload="onUpload"
          @reset="loadDefault()"
        />
        <ContextCard
          v-if="analysis"
          :sample-id="analysis.sample_id"
          :material="analysis.material_name"
        />
        <HumanValidation
          v-if="analysis"
          v-model:ignition="ignition"
          v-model:extinction="extinction"
          :min-time="analysis.time_range.min"
          :max-time="analysis.time_range.max"
          :detected-ignition="analysis.events.ignition_time ?? null"
          :detected-extinction="analysis.events.extinction_time ?? null"
        />
      </aside>

      <main class="content">
        <div v-if="error" class="alert">{{ error }}</div>

        <template v-if="analysis">
          <section class="row">
            <RiskScorecard
              class="col-narrow"
              :risk-level="analysis.risk.risk_level"
              :risk-score="analysis.risk.risk_score"
              :peak-temp="analysis.events.peak_temp"
              :burn-duration="burnDuration"
            />
            <EngineeringBrief class="col-wide" :markdown="analysis.summary" />
          </section>

          <TelemetryChart :figure="figure" />
          <MaterialLeaderboard :rows="leaderboardRows" />
        </template>

        <div v-else-if="!loading && !error" class="card empty">
          No telemetry records available.
        </div>
      </main>
    </div>
  </div>
</template>
