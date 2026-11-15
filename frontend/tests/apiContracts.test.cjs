/* Contract checks against synthetic fixtures only; no NASA measurements. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const source = fs.readFileSync(path.join(__dirname, '../src/lib/api.ts'), 'utf8')
const output = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
} }).outputText
const mod = { exports: {} }
new Function('module', 'exports', output)(mod, mod.exports)
const api = mod.exports.api
let lastUrl = ''
const fake = (value) => ({ ok: true, json: async () => value })

async function run() {
  global.fetch = async (url) => {
    lastUrl = url
    return fake([{ investigation_id: 'TEST-1', family: 'gaseous', hardware: 'Mock hardware',
      safety_functions: ['prevention'], n_tests: 0, source_refs: [] }])
  }
  const catalog = await api.investigations()
  assert.deepEqual(catalog[0].fuels, [])
  assert.deepEqual(catalog[0].ranges, { x_o2: null, pressure_kpa: null, flow_cm_s: null })

  global.fetch = async (url) => {
    lastUrl = url
    return fake([{ investigation_id: 'TEST-1', family: 'gaseous', hardware: 'Mock hardware',
      safety_functions: ['prevention'], n_tests: 0, score: 0.2,
      breakdown: { atmos: 0, material: 0.4, scale: 0.3, data: 0, function: 0.3 },
      weights: { atmos: 0.2, material: 0.2, scale: 0.2, data: 0.2, function: 0.2 },
      flags: ['no_psi_tests_loaded'] }])
  }
  const weights = { S_atm: 0.2, S_mat: 0.2, S_scale: 0.2, S_data: 0.2, S_func: 0.2 }
  const rank = await api.rank('iss', weights, ['prevention'])
  assert.equal(rank[0].breakdown.S_atm, 0)
  assert.equal(rank[0].breakdown.S_mat, 0.4)
  const url = new URL(lastUrl, 'http://localhost')
  const sent = JSON.parse(url.searchParams.get('weights'))
  assert.deepEqual(Object.keys(sent).sort(), ['atmos','data','function','material','scale'])
  console.log('Frontend/backend API compatibility tests passed (synthetic fixtures).')
}
run().catch((error) => { console.error(error); process.exitCode = 1 })
