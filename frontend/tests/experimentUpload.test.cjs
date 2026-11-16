/* Synthetic fixture unit checks for browser-independent dataset utilities.
 * All values below are invented test fixtures, NOT NASA observations. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const source = fs.readFileSync(path.join(__dirname, '../src/lib/experimentUpload.ts'), 'utf8')
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const moduleObject = { exports: {} }
new Function('module', 'exports', output)(moduleObject, moduleObject.exports)
const d = moduleObject.exports

const csv = 'test_id,time_s,x_o2,pressure_kpa,temperature_C,regime,source_ref\n' +
  'A,0,0.21,101,200,Stable Cool Flame,SYNTHETIC\n' +
  'A,1,0.21,101,217,Stable Cool Flame,SYNTHETIC\n' +
  'B,0,0.30,80,250,Hot Flame Extinction,SYNTHETIC\n' +
  'B,1,0.30,80,248,Hot Flame Extinction,SYNTHETIC\n'

const parsed = d.parseUserData(csv, 'synthetic.csv')
assert.equal(parsed.rows.length, 4)
const mapping = d.inferMapping(parsed, 'ACME-CFI-G')
assert.equal(mapping.x, 'x_o2')
assert.equal(mapping.y, 'pressure_kpa')
assert.equal(mapping.time, 'time_s')
assert.equal(mapping.experiment, 'test_id')
const points = d.plotRecords(parsed, mapping)
assert.equal(points.records.length, 2)
assert.equal(points.records[0].rows.length, 2)
const events = d.detectStepChanges(points.records[0].rows, 'time_s', 'temperature_C', 15)
assert.equal(events.length, 1)
assert.equal(events[0].delta, 17)
assert.equal(d.num(''), null)
assert.equal(d.num('0'), 0)
assert.equal(d.parseUserData('run,pressure\n"Test, A",101\n','synthetic.csv').rows[0].run, 'Test, A')
const nameless = d.parseUserData('time_s,x_o2,pressure_kpa\n0,0.2,100\n1,0.2,100\n','synthetic.csv')
assert.equal(d.plotRecords(nameless, d.inferMapping(nameless, 'ACME-CFI-G')).records[0].rows.length, 2)
assert.throws(() => d.parseUserData('a,a\n1,2', 'synthetic.csv'), /unique/)
console.log('Data Lab tests passed (synthetic fixtures; no NASA measurements).')

// Spreadsheet conversion checks use locally defined fixtures, never NASA data.
const workbookGrid = [
  ['Experiment workbook title'],
  ['Notes'],
  ['test_id', 'time_s', 'pressure_kpa'],
  ['A', 0, 101.325],
  ['A', 1, 100],
]
assert.equal(d.suggestHeaderRow(workbookGrid), 3)
const sheet = d.parseSpreadsheetGrid(workbookGrid, 'fixture.xlsx / Sheet 1', 3)
assert.equal(sheet.rows.length, 2)
assert.equal(sheet.rows[0].pressure_kpa, 101.325)
assert.throws(() => d.parseSpreadsheetGrid(workbookGrid, 'fixture.xlsx', 1), /header row/)
console.log('Spreadsheet grid conversion tests passed (synthetic fixtures).')
