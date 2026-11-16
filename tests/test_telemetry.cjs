// All values below are SYNTHETIC TEST FIXTURES, never NASA observations.
const assert = require('node:assert/strict')
const path = require('node:path')
const dir = process.env.FLAME_TEST_JS
if (!dir) throw Error('FLAME_TEST_JS must point to compiled JS output')
const { parseTabularText, parseDelimited } = require(path.join(dir, 'csv.js'))
const { buildExperimentPoints, getTelemetrySeries, detectRateAnomalies, sampleChannelForPlot } = require(path.join(dir, 'analysis.js'))
const { suggestMapping, asNumber } = require(path.join(dir, 'mapping.js'))

function check(name, fn) { try { fn(); console.log('PASS', name) } catch(e) { console.error('FAIL', name); throw e } }
check('CSV BOM + quoted multiline and escaped quotes', () => {
  const a = parseDelimited('\uFEFFtest_id,note,x_o2,pressure_kpa\n001,"hello, ""NASA""\nline2",0.3,70\n', ',')
  assert.equal(a.rows.length, 1)
  assert.equal(a.rows[0].test_id, '001')
  assert.equal(a.rows[0].note, 'hello, "NASA"\nline2')
})
check('Flat JSON parser and no default measurements', () => {
  const a = parseTabularText('[{"test_id":"t1","x_o2":0.25}]', 'uploaded.json')
  assert.deepEqual(a.columns, ['test_id', 'x_o2'])
  assert.equal(a.rows[0].pressure_kpa, undefined)
})
check('Scientific number validation', () => {
  assert.equal(asNumber('1.0e-2'), 0.01)
  assert.equal(asNumber('21%'), null)
  assert.equal(asNumber('NaN'), null)
})
const conditions = { id: 'one', filename:'synthetic_conditions.csv', columns:['test_id','x_o2','pressure_kpa','regime','fuel_name'], rows:[
  {test_id:'001',x_o2:'0.21',pressure_kpa:'70',regime:'Stable Cool Flame',fuel_name:'methanol'},
  {test_id:'002',x_o2:'0.30',pressure_kpa:'80',regime:'',fuel_name:'methanol'},
], warnings:[] }
const conditionMap = suggestMapping(conditions.columns, conditions.rows, 'acme_cfi_g')
const points = buildExperimentPoints(conditions, conditionMap)
check('Correct condition mapping and no invented regimes', () => {
  assert.equal(conditionMap.x,'x_o2')
  assert.equal(conditionMap.y,'pressure_kpa')
  assert.equal(points[0].displayId,'001')
  assert.equal(points[1].regime,'Unknown / Unclassified')
})
const telemetry = { id:'two', filename:'synthetic_sensors.csv', columns:['test_id','time_s','temp_c','pressure_kpa','oxygen_pct'], rows:[
  {test_id:'001',time_s:'0',temp_c:'20',pressure_kpa:'80',oxygen_pct:'21'},
  {test_id:'001',time_s:'1',temp_c:'21',pressure_kpa:'79',oxygen_pct:'20'},
  {test_id:'001',time_s:'2',temp_c:'60',pressure_kpa:'78',oxygen_pct:'18'},
  {test_id:'002',time_s:'0',temp_c:'30',pressure_kpa:'70',oxygen_pct:'20'},
], warnings:[] }
const channels = ['temp_c','pressure_kpa','oxygen_pct']
const series = getTelemetrySeries(telemetry, points[0], 'test_id', 'test_id', 'time_s', channels, 's')
check('Exact test join and recorded-only sensor values', () => {
  assert.equal(series.samples.length,3)
  assert.deepEqual(series.samples.map(r => r.values.temp_c), [20,21,60])
  assert.equal(getTelemetrySeries(telemetry, { ...points[0], id:'test:does_not_exist' }, 'test_id','test_id','time_s',channels),null)
})
check('Threshold is explicit, no fabricated event classification', () => {
  const events = detectRateAnomalies(series,'temp_c',20)
  assert.equal(events.length,1)
  assert.equal(events[0].value,60)
  assert.equal(events[0].method,'absolute_first_difference_per_time')
  assert.equal(detectRateAnomalies(series,'temp_c',0).length,0)
})
check('Plot sampling uses only recorded data', () => {
  const samples = Array.from({ length: 100 }, (_,i) => ({t:i,values:{temp_c:i===50?999:i},row:{}}))
  const ds = sampleChannelForPlot({samples,channels:['temp_c'],isDateTime:false,timeUnit:'s'},'temp_c',20)
  assert(ds.y.includes(999))
  assert.equal(ds.x.length <= 22,true)
})
console.log('All scientific telemetry logic tests passed.')
