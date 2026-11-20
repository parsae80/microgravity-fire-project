'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { Card, Notice } from '@/components/ui'
import { api } from '@/lib/api'
import type { DatasetInfo } from '@/lib/types'
import { useAppStore } from '@/store/useAppStore'
import {
  EMPTY_MAPPING, INVESTIGATIONS, MAX_FILE_BYTES, detectStepChanges, inferMapping,
  num, numericColumns, parseSpreadsheetGrid, parseUserData, plotRecords,
  selectedMeasurements, suggestHeaderRow, telemetryGroups,
  scientificCoverage, scientificProfile,
  scientificSeriesInsights, scientificStatistics, scientificGroupSummary,
  scientificDerivedFeatures,
  buildInsightCharts, INSIGHT_SECTIONS, suggestInvestigationType, engineeredDatasetStatistics, engineerRecordFeatures,
  engineerSelectedTimeSeries, extractionPriorityStatus,
  type DataRow, type InsightChart, type InvestigationType, type Mapping, type ParsedData,
} from '@/lib/experimentUpload'

const Plot = dynamic(() => import('@/components/Plot'), {
  ssr: false, loading: () => <p className="p-4 text-sm text-slate-200">Loading scientific chart…</p>,
})
const COLORS = ['#ff995e', '#7dc4ff', '#75e4b8', '#ffdf83', '#c6afff', '#ffb2cf']
const AXIS = { gridcolor:'rgba(189,207,231,0.15)', zerolinecolor:'rgba(189,207,231,0.2)' }
const PLOT_STYLE = {
  paper_bgcolor:'rgba(0,0,0,0)', plot_bgcolor:'rgba(255,255,255,0.018)',
  font:{color:'#e6ebf4',size:12}, margin:{l:72,r:28,t:25,b:72},
}
const cardPalette = [
  { border:'border-orange-400/40', text:'text-orange-200', bg:'bg-orange-500/10' },
  { border:'border-sky-400/40', text:'text-sky-200', bg:'bg-sky-500/10' },
  { border:'border-emerald-400/40', text:'text-emerald-200', bg:'bg-emerald-500/10' },
  { border:'border-amber-400/40', text:'text-amber-200', bg:'bg-amber-500/10' },
]
type Sheet = { sheet: string; data: unknown[][] }
const display = (value: unknown) => value == null || value === '' ? 'Not supplied' : String(value)
const compact = (n: number) => n.toLocaleString('en-US',{ maximumFractionDigits: 5 })
const escapeText = (value: string) => value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')

function KeyMeasurements({ entries }: { entries: {label:string;value:string;unit:string;note:string}[] }) {
  return <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
    {entries.map((entry,index) => {
      const tone = cardPalette[index % cardPalette.length]
      return <div key={`${entry.label}-${index}`} className={`min-w-0 rounded-xl border ${tone.border} ${tone.bg} p-4`}>
        <div className="text-xs font-semibold text-slate-200">{entry.label}</div>
        <div className={`mt-2 break-words font-display text-2xl font-semibold tabular-nums md:text-3xl ${tone.text}`}>
          {entry.value} {entry.unit && <span className="text-[1rem] font-medium text-slate-100">{entry.unit}</span>}
        </div>
        <p className="mt-2 text-[11px] leading-4 text-slate-300">{entry.note}</p>
      </div>
    })}
  </div>
}

function summarizeForAgent(data: ParsedData, mapping: Mapping, kind: InvestigationType): string {
  if (data.series?.length) {
    const items = data.series.map((s) => `${s.label}: ${s.points.length} paired samples, time ${compact(s.points[0].time)}–${compact(s.points[s.points.length-1].time)} s; ${s.metric} ${compact(Math.min(...s.points.map((p) => p.value)))}–${compact(Math.max(...s.points.map((p) => p.value)))} ${s.unit || '(unit unspecified)'}.`)
    return [`Uploaded file: ${data.filename}. Source supplied by user, not independently verified.`,
      'Structure: independent time/value series; source column pairs are not synchronized.',
      ...items, scientificProfile(kind).cautions].join('\n').slice(0,3800)
  }
  const numeric = numericColumns(data).slice(0,10).map((column) => {
    const values = data.rows.map((r) => num(r[column])).filter((n):n is number => n !== null)
    if (!values.length) return ''
    return `${column}: ${values.length}/${data.rows.length} nonempty, min ${compact(Math.min(...values))}, max ${compact(Math.max(...values))}.`
  }).filter(Boolean)
  const testColumn = mapping.experiment ? `Test identifiers: column '${mapping.experiment}'.` : 'No verified test identifier column.'
  const insights = buildInsightCharts(data,kind,mapping).filter(c=>c.insight).slice(0,10).map(c=>`${c.title}: ${c.insight}`)
  return [`Uploaded file: ${data.filename}. User-supplied; not independently verified.`,
    `${data.rows.length} table rows, ${data.columns.length} columns. ${testColumn}`,
    'Observed numerical ranges (never infer regime, conditions or trends beyond these statistics):',
    ...numeric, ...scientificStatistics(data,kind).map(s => `${s.label}: ${s.value}. ${s.note}`),
    ...(insights.length?['Locally computed chart insights (descriptive only):',...insights]:[]),
    scientificProfile(kind).cautions].join('\n').slice(0,3800)
}

const SECTION_HINT: Record<string,string> = {
  'Summary statistics':'Recommended PSI summary statistics computed from your rows',
  'Measured relationships':'Two source-recorded variables plotted against each other',
  'Engineered features':'Values derived from uploaded columns with explicit units',
  'Time-resolved behaviour':'Per-test curves; needs an elapsed-time column mapped',
}

export default function ExperimentalDataLab() {
  const openChat = useAppStore((s) => s.openChat)
  // Where the analysed table came from: a cleaned NASA PSI table from this project, or the user's own file.
  const [source,setSource] = useState<{kind:'nasa';info:DatasetInfo}|{kind:'upload'}|null>(null)
  const [datasets,setDatasets] = useState<DatasetInfo[]>([])
  const [datasetChoice,setDatasetChoice] = useState('')
  useEffect(()=>{api.datasets().then(setDatasets).catch(()=>setDatasets([]))},[])
  async function loadDataset(file:string) {
    setDatasetChoice(file)
    setData(null);setSheets([]);setParseError('');setSelectedId('');setSelectedSourceRow(null);setSelectedSeriesId('')
    const info=datasets.find(d=>d.file===file)
    if(!file||!info){setSource(null);return}
    setLoading(true)
    try {
      const parsed=parseUserData(await api.datasetText(file),file)
      const reference=(INVESTIGATIONS as string[]).includes(info.investigation_id??'')?info.investigation_id as InvestigationType:(suggestInvestigationType(file)??'Other / unknown')
      setKind(reference);adopt(parsed,reference);setSource({kind:'nasa',info})
    } catch(e){setParseError((e as Error).message);setSource(null)}
    finally{setLoading(false)}
  }
  const [kind,setKind] = useState<InvestigationType>('Other / unknown')
  const [data,setData] = useState<ParsedData|null>(null)
  const [sheets,setSheets] = useState<Sheet[]>([])
  const [sheetIndex,setSheetIndex] = useState(0)
  const [headerRow,setHeaderRow] = useState(1)
  const [mapping,setMapping] = useState<Mapping>(EMPTY_MAPPING)
  const [parseError,setParseError] = useState('')
  const [loading,setLoading] = useState(false)
  const [selectedId,setSelectedId] = useState('')
  const [selectedSourceRow,setSelectedSourceRow] = useState<number|null>(null)
  const [view3d,setView3d] = useState(false)
  const [cursor,setCursor] = useState<number|null>(null)
  const [timeRange,setTimeRange] = useState<[number,number]|null>(null)
  const [detect,setDetect] = useState(false)
  const [detectedChannel,setDetectedChannel] = useState('')
  const [threshold,setThreshold] = useState('')
  const [seriesMetric,setSeriesMetric] = useState('')
  const [selectedSeriesId,setSelectedSeriesId] = useState('')
  const [seriesCursor,setSeriesCursor] = useState<{time:number; value:number}|null>(null)
  const [insightChoice,setInsightChoice] = useState('')
  const [odThreshold,setOdThreshold] = useState('')

  function adopt(parsed:ParsedData, reference:InvestigationType) {
    setData(parsed)
    setMapping(inferMapping(parsed,reference))
    setSelectedId('');setSelectedSourceRow(null);setCursor(null);setTimeRange(null);setView3d(false)
    setSelectedSeriesId(parsed.series?.[0]?.id ?? '')
    setSeriesMetric(parsed.series?.[0]?.metric ?? '')
    setSeriesCursor(null)
    setInsightChoice('')
    setParseError('')
  }
  async function upload(file:File|null) {
    setData(null);setSheets([]);setParseError('');setSelectedId('');setSelectedSourceRow(null);setSelectedSeriesId('')
    setDatasetChoice('');setSource(file?{kind:'upload'}:null)
    if (!file) return
    if (file.size>MAX_FILE_BYTES) {setParseError('Maximum file size: 10 MB. Split large files before analysis.');return}
    const ext=file.name.split('.').pop()?.toLowerCase()
    if (!['csv','tsv','json','xlsx'].includes(ext??'')) {setParseError('Upload a .csv, .tsv, .json or .xlsx file.');return}
    setLoading(true)
    try {
      if (ext==='xlsx') {
        // read-excel-file 9.x default export loads [{ sheet, data }, ...].
        // Older readSheetNames() APIs were removed; preserve the 9.x workflow.
        const excel = await import('read-excel-file/browser')
        const workbook = await excel.default(file)
        const entries:Sheet[] = workbook.map((item) => ({sheet:item.sheet,data:item.data as unknown[][]}))
        if (!entries.length) throw new Error('No worksheets found.')
        setSheets(entries);setSheetIndex(0)
        const chosen=suggestHeaderRow(entries[0].data);setHeaderRow(chosen)
        adopt(parseSpreadsheetGrid(entries[0].data,`${file.name} / ${entries[0].sheet}`,chosen),kind)
      } else adopt(parseUserData(await file.text(),file.name),kind)
    } catch (e) {setParseError((e as Error).message)}
    finally {setLoading(false)}
  }
  function chooseSheet(index:number) {
    const item=sheets[index];if (!item) return
    setSheetIndex(index);const row=suggestHeaderRow(item.data);setHeaderRow(row)
    try {adopt(parseSpreadsheetGrid(item.data,`${item.sheet}`,row),kind)}
    catch(e){setData(null);setParseError((e as Error).message)}
  }
  function chooseHeader(row:number) {
    setHeaderRow(row);const item=sheets[sheetIndex];if (!item) return
    try {adopt(parseSpreadsheetGrid(item.data,item.sheet,row),kind)}
    catch(e){setData(null);setParseError((e as Error).message)}
  }

  const numeric=useMemo(()=>data?numericColumns(data):[],[data])
  const profile=useMemo(()=>scientificProfile(kind),[kind])
  const coverage=useMemo(()=>data?scientificCoverage(data,kind):[],[data,kind])
  const odValue=Number(odThreshold)
  const scienceCharts=useMemo<InsightChart[]>(()=>data?buildInsightCharts(data,kind,mapping,{opticalDensityThreshold:odValue>0?odValue:undefined}):[],[data,kind,mapping,odValue])
  const currentScienceChart=useMemo(()=>scienceCharts.find(chart=>chart.key===insightChoice)??scienceCharts[0]??null,[scienceCharts,insightChoice])
  const sectionCounts=useMemo(()=>INSIGHT_SECTIONS.map(section=>({section,charts:scienceCharts.filter(c=>c.section===section)})).filter(s=>s.charts.length>0),[scienceCharts])
  const scienceStats=useMemo(()=>{
    if(!data)return []
    const base=scientificStatistics(data,kind)
    const engineered=engineeredDatasetStatistics(data,kind).map(f=>({key:`eng-${f.key}`,label:`${f.label}: median`,value:`${compact(f.value)} ${f.unit}`,
      note:`Median of ${f.n} valid rows. ${f.method}.`,provenance:'computed_from_uploaded_rows' as const}))
    return [...base,...engineered]
  },[data,kind])
  const extraction=useMemo(()=>data?extractionPriorityStatus(data,kind):[],[data,kind])
  const hasOpticalDensity=useMemo(()=>coverage.some(item=>item.key==='opticalDensity'&&item.columns.length>0),[coverage])
  const groupSummary=useMemo(()=>data?scientificGroupSummary(data,kind,mapping):null,[data,kind,mapping])
  const seriesInsights=useMemo(()=>data?scientificSeriesInsights(data):[],[data])
  const currentSeriesInsights=useMemo(()=>seriesInsights.filter(item=>data?.series?.some(s=>s.id===item.seriesId&&s.metric===seriesMetric)),[seriesInsights,data,seriesMetric])
  const points=useMemo(()=>data&&!data.series?plotRecords(data,mapping):{records:[],omitted:0,grouped:false},[data,mapping])
  const selected=useMemo(()=>points.records.find((r)=>r.id===selectedId)??points.records[0],[points,selectedId])
  const can3d=!!mapping.z&&points.records.some((r)=>r.z!==null)
  useEffect(()=>{if(!can3d)setView3d(false)},[can3d])
  const selectedRow=useMemo(()=>{
    if(!selected||!data)return null
    const candidate=selectedSourceRow===null?null:data.rows[selectedSourceRow]
    return candidate&&selected.rows.includes(candidate)?candidate:selected.primary
  },[selected,data,selectedSourceRow])
  const cards=useMemo(()=>selectedRow?selectedMeasurements(selectedRow,mapping):[],[selectedRow,mapping])
  const derived=useMemo(()=>{
    if(!selectedRow||!data)return []
    const base=scientificDerivedFeatures(selectedRow,data)
    const duplicate=new Set([...(base.some(b=>b.key==='oxygen-before-after')?['oxygen-drop']:[]),...(base.some(b=>b.key==='length-diameter')?['length-over-diameter']:[])])
    const record=engineerRecordFeatures(selectedRow,data,kind).filter(f=>!duplicate.has(f.key))
    const series=selected&&selected.rows.length>2?engineerSelectedTimeSeries(selected.rows,data,kind,mapping):[]
    return [...base,...[...record,...series].map(f=>({key:f.key,label:f.label,value:`${compact(f.value)} ${f.unit}`,note:f.method}))]
  },[selectedRow,data,kind,selected,mapping])
  const metrics=useMemo(()=>[...new Set(data?.series?.map((s)=>s.metric)??[])],[data])
  const visibleSeries=useMemo(()=>data?.series?.filter((s)=>s.metric===seriesMetric)??[],[data,seriesMetric])
  const selectedSeries=useMemo(()=>data?.series?.find((s)=>s.id===selectedSeriesId)??visibleSeries[0],[data,selectedSeriesId,visibleSeries])
  const seriesValues=useMemo(()=>selectedSeries?.points.map((p)=>p.value)??[],[selectedSeries])
  const telemetry=useMemo(()=>{
    if(!selected||!mapping.time||selected.rows.length<2)return null
    const list=selected.rows.map((row)=>({row,time:num(row[mapping.time])}))
      .filter((v):v is {row:DataRow;time:number}=>v.time!==null).sort((a,b)=>a.time-b.time)
    return list.length>=2?list:null
  },[selected,mapping.time])
  const groups=useMemo(()=>telemetryGroups(numeric,mapping),[numeric,mapping])
  const anomalies=useMemo(()=>detect&&telemetry&&detectedChannel
    ?detectStepChanges(telemetry.map((v)=>v.row),mapping.time,detectedChannel,Number(threshold)):[],
    [detect,telemetry,detectedChannel,mapping.time,threshold])

  const traces=useMemo(()=>{
    const regimes=[...new Set(points.records.map((r)=>r.regime||'Unknown / Unclassified'))]
    const result=regimes.map((regime,i)=>{
      const matches=points.records.filter((r)=>r.regime===regime&&(!view3d||r.z!==null))
      return {type:view3d?'scatter3d':'scattergl',mode:'markers',name:regime,
        x:matches.map((r)=>r.x),y:matches.map((r)=>r.y),
        ...(view3d?{z:matches.map((r)=>r.z)}:{}),
        customdata:matches.map((r)=>r.id),text:matches.map((r)=>r.label),
        marker:{size:view3d?5:9,color:COLORS[i%COLORS.length],opacity:0.86},
        hovertemplate:`%{text}<br>${escapeText(mapping.x)}: %{x}<br>${escapeText(mapping.y)}: %{y}<extra>%{fullData.name}</extra>`}
    })
    const active=selectedId?points.records.find((r)=>r.id===selectedId):null
    if(active&&(!view3d||active.z!==null))result.push({type:view3d?'scatter3d':'scattergl',mode:'markers',name:'Selected',
      x:[active.x],y:[active.y],...(view3d?{z:[active.z]}:{}),customdata:[active.id],text:[active.label],
      marker:{size:view3d?9:16,color:'#fff1b8',opacity:1},hovertemplate:'Selected %{text}<extra></extra>'})
    return result
  },[points,selectedId,view3d,mapping.x,mapping.y])

  const selectedAnnotation=useMemo(()=>{
    if(view3d||!selectedId||!selected)return []
    // Plotly annotations anchor to the selected dot and reposition using its internal engine.
    const first=cards.slice(0,2).map((c)=>`${escapeText(c.label)}: <b>${escapeText(c.value)} ${escapeText(c.unit)}</b>`).join('<br>')
    return [{ x:selected.x,y:selected.y,xref:'x',yref:'y',showarrow:true,arrowhead:2,ax:48,ay:-66,
      bordercolor:'#ff995e',borderwidth:1,borderpad:9,bgcolor:'#182235',font:{color:'#f8fafc',size:12},
      align:'left',text:`<b>${escapeText(selected.label.slice(0,55))}</b><br>${first}` }]
  },[selectedId,selected,view3d,cards])

  const updateMapping=(key:keyof Mapping,value:string)=>{
    setMapping((prev)=>({...prev,[key]:value}));setSelectedId('');setSelectedSourceRow(null);setCursor(null);setTimeRange(null);setInsightChoice('')
  }
  const askDataset=()=>{
    if(!data)return
    openChat(`Analyze this user-uploaded scientific dataset using ONLY the supplied summary. Do not claim to have read its full file or verified NASA provenance. Identify useful questions, limitations and which additional fields could support scientific comparison.\n\n${summarizeForAgent(data,mapping,kind)}`)
  }
  const askSelection=()=>{
    if(!data)return
    const content=data.series&&selectedSeries
      ?`Curve: ${selectedSeries.label}; ${selectedSeries.points.length} observed pairs; source header columns ${selectedSeries.sourceColumns.map((n)=>n+1).join(', ')}. Range ${seriesValues.length?`${compact(Math.min(...seriesValues))}–${compact(Math.max(...seriesValues))}`:'not supplied'} ${selectedSeries.unit}; source classification: ${selectedSeries.origin}, ${selectedSeries.originEvidence}.`
      :selected?`Test/record: ${selected.label}. Regime: ${selected.regime} (user-provided only). Source field: ${selected.source??'not supplied'}. Values: ${Object.entries(selectedRow??selected.primary).slice(0,22).map(([k,v])=>`${k}=${display(v)}`).join('; ').slice(0,1700)}`:''
    if(!content)return
    openChat(`Interpret this selected entry from a user-uploaded file, using ONLY these supplied values. Distinguish source-reported observations from derived interpretation. Do not assume NASA verification or infer a flame regime from conditions. If time series is unavailable say so.\n\n${content}`)
  }

  return <div className="space-y-5">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Experimental Data Lab</h2>
      <p className="mt-1 text-sm text-slate-200">Explore experimental conditions, recorded measurements and calculated descriptive features for a NASA PSI test table or your own file.</p>
    </header>
    <Notice tone="info">Analyse a NASA PSI test table from this project (cleaned: units converted, problems flagged) or upload your own file. Your own files are parsed locally in the browser and are never uploaded to our server.</Notice>
    <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card title="NASA PSI dataset">
          <label htmlFor="psi-dataset" className="block text-sm font-medium text-slate-100">Choose a test table</label>
          <select id="psi-dataset" className="lab-input mt-2" value={datasetChoice} onChange={(e)=>void loadDataset(e.target.value)}>
            <option value="">{datasets.length?'Select a NASA PSI table…':'No PSI tables available'}</option>
            {[...datasets].sort((a,b)=>(a.investigation_id??a.file).localeCompare(b.investigation_id??b.file)).map(d=>{
              const tests=d.record_types.test??0, summary=d.n_rows-tests
              const flavour=d.file.match(/_(Normal|Inverse) Flames?\.csv$/)?.[1]
              return <option key={d.file} value={d.file}>
                {d.investigation_id??d.file}{flavour?` (${flavour.toLowerCase()})`:''}{d.psi_id?` · ${d.psi_id}`:''} · {tests?`${tests} tests`:`${summary} summary rows`}
              </option>
            })}
          </select>
          {source?.kind==='nasa'&&<div className="mt-3 space-y-1 text-xs text-slate-300">
            <p className="font-semibold text-slate-100">{source.info.title ?? source.info.investigation_id}</p>
            <p>{source.info.n_rows.toLocaleString()} rows · {source.info.n_columns} columns{(source.info.record_types.test??0)<source.info.n_rows?` · ${source.info.n_rows-(source.info.record_types.test??0)} are test-day or summary rows, not individual tests`:''}</p>
            {source.info.doi&&<a href={`https://doi.org/${source.info.doi}`} target="_blank" rel="noopener noreferrer" className="text-orange-300 underline underline-offset-2">{source.info.psi_id} dataset (DOI) ↗</a>}
            <a href={api.datasetUrl(source.info.file)} download={source.info.file}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-orange-400/60 px-3 py-1 text-xs font-semibold text-orange-200 hover:bg-orange-500/10">↓ Download this table (CSV)</a>
          </div>}
          <p className="mt-3 text-xs text-slate-400">Or upload your own file below.</p>
        </Card>
        <Card title="Upload data">
          <label htmlFor="experimental-file" className="block text-sm font-medium text-slate-100">CSV, TSV, JSON or Excel (.xlsx)</label>
          <input id="experimental-file" type="file" accept=".csv,.tsv,.json,.xlsx" onChange={(e)=>void upload(e.target.files?.[0]??null)}
            className="mt-2 block w-full text-xs text-white file:mr-3 file:rounded-md file:border-0 file:bg-orange-400 file:px-3 file:py-2 file:font-semibold file:text-slate-950" />
          <p className="mt-2 text-xs text-slate-300">10 MB maximum. Up to 40,000 rows (or paired measurements).</p>
          <label className="mt-4 block text-sm text-slate-100">Investigation type (mapping reference only)
            <select value={kind} onChange={(e)=>{const next=e.target.value as InvestigationType;setKind(next);if(data&&!data.series)setMapping(inferMapping(data,next))}} className="lab-input mt-2">
              {INVESTIGATIONS.map((name)=><option value={name} key={name}>{name}</option>)}
            </select>
          </label>
          {sheets.length>0&&<div className="mt-3 space-y-3">
            <label className="block text-xs text-slate-200">Worksheet
              <select className="lab-input mt-1" value={sheetIndex} onChange={(e)=>chooseSheet(Number(e.target.value))}>
                {sheets.map((sheet,i)=><option key={sheet.sheet} value={i}>{sheet.sheet}</option>)}
              </select>
            </label>
            <label className="block text-xs text-slate-200">Header row
              <input className="lab-input mt-1" type="number" min="1" max={sheets[sheetIndex]?.data.length??1} value={headerRow} onChange={(e)=>chooseHeader(Number(e.target.value))} />
            </label>
          </div>}
          {loading&&<p role="status" className="mt-3 text-sm text-white">Reading file locally…</p>}
          {parseError&&<div className="mt-3"><Notice tone="error">{parseError}</Notice></div>}
          {data&&<p className="mt-3 text-sm text-emerald-200">{data.series?`${data.series.length} distinct curves · ${data.rows.length.toLocaleString()} paired samples`:`${data.rows.length.toLocaleString()} rows · ${data.columns.length} columns`} loaded.</p>}
        </Card>
        {data?.series?<Card title="Recorded series">
          <p className="mb-3 text-xs text-slate-300">This file has repeated time/value headings. Each paired curve retains its own timestamps, unit, and source-column location.</p>
          <label className="block text-sm text-white">Measurement
            <select className="lab-input mt-2" value={seriesMetric} onChange={(e)=>{setSeriesMetric(e.target.value);setSelectedSeriesId('');setSeriesCursor(null)}}>
              {metrics.map((metric)=><option key={metric} value={metric}>{metric}</option>)}
            </select>
          </label>
          <div className="mt-3 space-y-2">{visibleSeries.map((s)=><button type="button" key={s.id}
            className={`block w-full rounded-lg border p-3 text-left text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-300 ${selectedSeries?.id===s.id?'border-orange-400 bg-orange-400/10 text-white':'border-slate-600 bg-slate-900/50 text-slate-200 hover:border-slate-400'}`}
            onClick={()=>{setSelectedSeriesId(s.id);setSeriesCursor(null)}}>{s.label}<span className="mt-1 block text-[11px] text-slate-300">{s.points.length} pairs · source columns {s.sourceColumns.map((v)=>v+1).join(' and ')}</span></button>)}</div>
          <Notice tone="warn">“Simulation” is taken from an explicit source header. Other series are labelled recorded/unlabelled; do not assume they were independently verified experiments.</Notice>
        </Card>:data?<Card title="Choose chart axes">
          {([['x','Horizontal axis'],['y','Vertical axis']] as [keyof Mapping,string][]).map(([key,label])=><label className="mb-3 block text-sm text-white" key={key}>{label}
            <select className="lab-input mt-1" value={mapping[key]} onChange={(e)=>updateMapping(key,e.target.value)}>
              <option value="">Choose numerical column</option>{numeric.map((c)=><option value={c} key={c}>{c}</option>)}
            </select>
          </label>)}
          <details><summary className="cursor-pointer text-sm font-semibold text-orange-200">Advanced column mapping</summary>
            <div className="mt-3 space-y-3">{([
              ['experiment','Experiment/test ID',data.columns],['time','Elapsed time',numeric],
              ['z','3D axis',numeric],['regime','Source-reported regime',data.columns],
              ['fuel','Fuel/material',data.columns],['source','Source/DOI/PSI',data.columns],
            ] as [keyof Mapping,string,string[]][]).map(([key,label,options])=><label className="block text-xs text-slate-200" key={key}>{label}
              <select className="lab-input mt-1" value={mapping[key]} onChange={(e)=>updateMapping(key,e.target.value)}>
                <option value="">Not supplied</option>{options.map((c)=><option key={c} value={c}>{c}</option>)}
              </select>
            </label>)}</div>
          </details>
        </Card>:null}
      </div>

      <div className="min-w-0 space-y-4">
        {data?.series? <>
          <Card title="Recorded time-series comparison">
            <p className="mb-2 text-xs text-slate-200">Each curve is an independent source-provided time/value pair. No interpolation or cross-series synchronization is assumed.</p>
            {visibleSeries.length>0&&<Plot data={visibleSeries.map((s,i)=>({
              type:'scattergl',mode:'lines+markers',name:s.label,
              x:s.points.map((p)=>p.time),y:s.points.map((p)=>p.value),
              customdata:s.points.map(()=>s.id),
              line:{color:COLORS[i%COLORS.length],width:2,dash:s.origin==='simulation'?'dot':'solid'},
              marker:{color:COLORS[i%COLORS.length],size:4},
              hovertemplate:`${escapeText(s.label)}<br>Time: %{x} s<br>${escapeText(s.metric)}: %{y} ${escapeText(s.unit)}<extra></extra>`,
            }))} layout={{...PLOT_STYLE,autosize:true,height:440,uirevision:`series-${seriesMetric}`,
              xaxis:{...AXIS,title:'Time (s)'},yaxis:{...AXIS,title:`${seriesMetric} (${visibleSeries[0]?.unit||'unit not specified'})`},
              legend:{orientation:'h',y:-0.24}}} config={{responsive:true,displaylogo:false,scrollZoom:true}}
              useResizeHandler style={{width:'100%'}}
              onClick={(e:{points?:Array<{customdata?:unknown;x?:unknown;y?:unknown}>})=>{
                const point=e.points?.[0]
                if(typeof point?.customdata==='string')setSelectedSeriesId(point.customdata)
                if(typeof point?.x==='number'&&typeof point.y==='number')setSeriesCursor({time:point.x,value:point.y})
              }}/>} 
            <p className="mt-2 text-xs text-slate-300">Click a curve point to inspect its source series. Solid curves are not explicitly marked “Simulation”; dashed curves are.</p>
          </Card>
          {currentSeriesInsights.length>0&&<Card title="Scientific curve insights">
            <p className="mb-3 text-xs text-slate-200">Derived descriptive statistics from the time/value pairs for <strong className="text-white">{seriesMetric}</strong>. Source-labelled simulations remain distinct from unlabelled curves. Maxima are not extinction or hazard thresholds.</p>
            <Plot data={[{
              type:'bar',x:currentSeriesInsights.map(item=>item.label),y:currentSeriesInsights.map(item=>item.peak),
              marker:{color:currentSeriesInsights.map(item=>item.origin==='simulation'?'#7dc4ff':'#ff995e')},
              customdata:currentSeriesInsights.map(item=>item.seriesId),
              hovertemplate:'%{x}<br>Peak: %{y}<extra>Computed from uploaded curve</extra>',
            }]} layout={{...PLOT_STYLE,autosize:true,height:300,margin:{l:72,r:20,t:18,b:135},
              xaxis:{...AXIS,title:'Uploaded curve',tickangle:-25,automargin:true},
              yaxis:{...AXIS,title:`Peak ${seriesMetric} (${visibleSeries[0]?.unit||'unit not supplied'})`},showlegend:false}}
              config={{responsive:true,displaylogo:false}} useResizeHandler style={{width:'100%'}}
              onClick={(e:{points?:Array<{customdata?:unknown}>})=>{const id=e.points?.[0]?.customdata;if(typeof id==='string')setSelectedSeriesId(id)}}/>
            <details className="mt-3 rounded-lg border border-slate-700 bg-slate-900/40 p-3 text-xs text-slate-200">
              <summary className="cursor-pointer font-semibold text-orange-200">Peak time, median and source type for each curve</summary>
              <div className="mt-3 overflow-x-auto"><table className="w-full text-left"><thead className="text-slate-300"><tr><th className="pb-2 pr-3">Curve</th><th className="pb-2 pr-3">Peak time (s)</th><th className="pb-2 pr-3">Median</th><th className="pb-2">Source type</th></tr></thead>
                <tbody>{currentSeriesInsights.map(entry=><tr key={entry.seriesId} className="border-t border-slate-700"><td className="py-2 pr-3 text-white">{entry.label}</td><td className="py-2 pr-3">{compact(entry.timeAtPeak)}</td><td className="py-2 pr-3">{compact(entry.median)} {entry.unit}</td><td className="py-2">{entry.origin==='simulation'?'Source-labelled simulation':'Not labelled simulation'}</td></tr>)}</tbody>
              </table></div>
            </details>
            {visibleSeries.some(item=>item.metric==='Flame diameter')&&<p className="mt-3 text-xs text-amber-200">A source variable labelled flame diameter (such as df / Dflame) is not liquid-droplet diameter. No d²-law burning rate is inferred from it.</p>}
          </Card>}
          {selectedSeries&&<Card title="Selected series">
            <p className="text-[1rem] font-semibold text-white">{selectedSeries.label}</p>
            <p className="mt-1 text-xs text-slate-300">Original columns {selectedSeries.sourceColumns.map((n)=>n+1).join(' / ')} · {selectedSeries.origin==='simulation'?'Explicitly headed “Simulation”':'Not marked “Simulation” in source'}</p>
            <div className="mt-4"><KeyMeasurements entries={[
              {label:'Samples',value:selectedSeries.points.length.toLocaleString(),unit:'',note:'Actual paired rows with both values'},
              {label:'Time span',value:compact(selectedSeries.points[selectedSeries.points.length-1].time-selectedSeries.points[0].time),unit:'s',note:'Derived from first and last recorded times'},
              {label:`Maximum ${selectedSeries.metric.toLowerCase()}`,value:compact(Math.max(...seriesValues)),unit:selectedSeries.unit,note:'Derived maximum of this source series; not a reported limit'},
              {label:seriesCursor?'Selected point':'Pressure condition',value:seriesCursor?compact(seriesCursor.value):selectedSeries.condition??'Not supplied',unit:seriesCursor?selectedSeries.unit:'',note:seriesCursor?`At time ${compact(seriesCursor.time)} s`:'As written in adjacent source-table heading'},
            ]}/></div>
          </Card>}
          <Card title="Source-provided time-series">
            <p className="text-sm text-emerald-200">Time-dependent curves are available in the comparison chart above.</p>
            <p className="mt-1 text-xs text-slate-300">Source-labelled simulations are model outputs, not recorded sensor telemetry. Unlabelled curves remain separate, and time axes are not assumed to be synchronized.</p>
          </Card>
        </>:<>
          <Card title="Experimental conditions">
            {!data?<div className="flex min-h-64 items-center justify-center rounded-lg border border-dashed border-slate-600 text-sm text-slate-200">Upload a dataset to inspect the scientific measurements.</div>:
              !mapping.x||!mapping.y||mapping.x===mapping.y?<Notice tone="warn">Choose two different numeric axes.</Notice>:
              !points.records.length?<Notice tone="warn">No matching numeric records for these axes.</Notice>:<>
                {can3d&&<label className="mb-2 flex items-center justify-end gap-2 text-xs text-slate-200"><input type="checkbox" checked={view3d} onChange={(e)=>setView3d(e.target.checked)}/> 3D (recorded third variable)</label>}
                <Plot data={traces} layout={{...PLOT_STYLE,autosize:true,height:430,
                  annotations:selectedAnnotation,legend:{orientation:'h',y:-0.25},
                  ...(view3d?{scene:{xaxis:{title:mapping.x},yaxis:{title:mapping.y},zaxis:{title:mapping.z}}}:
                    {xaxis:{...AXIS,title:mapping.x},yaxis:{...AXIS,title:mapping.y}})}}
                  config={{responsive:true,displaylogo:false,scrollZoom:true}} useResizeHandler style={{width:'100%'}}
                  onClick={(event:{points?:Array<{customdata?:unknown}>})=>{
                    const id=event.points?.[0]?.customdata
                    if(typeof id==='string'){setSelectedId(id);setSelectedSourceRow(null)}
                  }}/>
                <p className="mt-2 text-xs text-slate-300">{points.records.length} plotted records; {points.omitted} rows excluded from selected axes. Click a dot for a highlighted scientific summary. Regime colors come only from uploaded labels.</p>
              </>}
          </Card>
          {data&&<Card title="Scientific measurement views">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-sm font-semibold text-white">{profile.title}</p>
                <p className="mt-1 text-xs text-slate-300">Charts follow the PSI key-measurement guide for this investigation family and use only uploaded values. They are descriptive, not predictive models.</p>
              </div>
              <span className="rounded-full border border-slate-600 px-3 py-1 text-xs font-medium text-slate-200">{scienceCharts.length} available chart{scienceCharts.length===1?'':'s'}</span>
            </div>
            {sectionCounts.length>0&&<div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Chart categories">
              {sectionCounts.map(({section,charts},index)=>{
                const active=currentScienceChart?.section===section
                const tone=cardPalette[index%cardPalette.length]
                return <button type="button" key={section} title={SECTION_HINT[section]} onClick={()=>setInsightChoice(charts[0].key)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-300 ${active?`${tone.border} ${tone.bg} ${tone.text}`:'border-slate-600 text-slate-300 hover:border-slate-400'}`}>
                  {section} · {charts.length}</button>
              })}
            </div>}
            {profile.summaryStatistics.length>0&&<details className="mb-3 rounded-lg border border-slate-700 bg-slate-900/40 p-3 text-xs text-slate-200">
              <summary className="cursor-pointer font-semibold text-orange-200">Recommended summary statistics for this family</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{profile.summaryStatistics.map(item=><li key={item}>{item}</li>)}</ul>
              <p className="mt-2 text-slate-400">Each is charted under “Summary statistics” when the needed columns (and outcome labels or time column) exist in your file.</p>
            </details>}
            {profile.family==='detection'&&hasOpticalDensity&&<label className="mb-3 block text-xs text-slate-100">Optical-density threshold for “time to threshold” (optional, same units as your column)
              <input className="lab-input mt-1" type="number" min="0" step="any" value={odThreshold} onChange={e=>setOdThreshold(e.target.value)} placeholder="e.g. 0.4"/>
              <span className="mt-1 block text-[11px] text-slate-400">No threshold is assumed. Requires a mapped elapsed-time column.</span>
            </label>}
            {currentScienceChart?<>
              <label className="mb-3 block text-sm font-semibold text-white">Choose a scientific insight
                <select className="lab-input mt-2" value={currentScienceChart.key} onChange={e=>setInsightChoice(e.target.value)}>
                  {sectionCounts.map(({section,charts})=><optgroup key={section} label={section}>
                    {charts.map(chart=><option key={chart.key} value={chart.key}>{chart.title}</option>)}
                  </optgroup>)}
                </select>
              </label>
              {currentScienceChart.insight&&<p className="mb-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-2 text-xs text-emerald-100"><strong className="text-emerald-200">Insight: </strong>{currentScienceChart.insight}</p>}
              {currentScienceChart.kind==='bar'?<>
                <Plot data={currentScienceChart.series.map((s,i)=>({type:'bar',name:s.name,x:currentScienceChart.categories,y:s.values,
                  text:s.n.map(n=>n?`n=${n}`:''),textposition:'auto',marker:{color:COLORS[i%COLORS.length]},
                  hovertemplate:`%{x}<br>${escapeText(s.name)}: %{y}<br>%{text}<extra>Uploaded data</extra>`}))}
                  layout={{...PLOT_STYLE,autosize:true,height:380,barmode:currentScienceChart.barmode,margin:{l:72,r:20,t:18,b:110},
                    showlegend:currentScienceChart.series.length>1,legend:{orientation:'h',y:-0.38},
                    xaxis:{...AXIS,title:currentScienceChart.xLabel,type:'category',automargin:true,tickangle:-20},
                    yaxis:{...AXIS,title:currentScienceChart.yLabel}}}
                  config={{responsive:true,displaylogo:false}} useResizeHandler style={{width:'100%'}}/>
                <p className="mt-2 text-xs text-slate-200">{currentScienceChart.categories.length} group{currentScienceChart.categories.length===1?'':'s'}; n on each bar is the number of uploaded rows behind it.</p>
              </>:currentScienceChart.kind==='line'?<>
                <Plot data={currentScienceChart.traces.map((t,i)=>{const color=COLORS[(t.colorIndex??i)%COLORS.length];return {type:'scattergl',mode:t.markersOnly?'markers':'lines+markers',name:t.name,x:t.x,y:t.y,
                  line:{color,width:2,dash:t.dash?'dash':'solid'},marker:{color,size:t.markersOnly?7:4},
                  hovertemplate:`${escapeText(t.name)}<br>%{x}<br>%{y}<extra></extra>`}})}
                  layout={{...PLOT_STYLE,autosize:true,height:380,legend:{orientation:'h',y:-0.3},uirevision:currentScienceChart.key,
                    xaxis:{...AXIS,title:currentScienceChart.xLabel},yaxis:{...AXIS,title:currentScienceChart.yLabel}}}
                  config={{responsive:true,displaylogo:false,scrollZoom:true}} useResizeHandler style={{width:'100%'}}/>
                <p className="mt-2 text-xs text-slate-200">{currentScienceChart.traces.length} curve{currentScienceChart.traces.length===1?'':'s'} from source-recorded samples; no interpolation.</p>
              </>:<>
              <Plot data={[...[...new Set(currentScienceChart.points.map(p=>p.grouping))].map((group,index)=>{
                const matches=currentScienceChart.points.filter(p=>p.grouping===group)
                return {type:'scattergl',mode:'markers',name:group,
                  x:matches.map(p=>p.x),y:matches.map(p=>p.y),text:matches.map(p=>p.label),customdata:matches.map(p=>[p.recordId,p.rowIndex]),
                  marker:{size:9,color:COLORS[index%COLORS.length],opacity:0.82,line:{color:'#e6ebf4',width:0.3}},
                  hovertemplate:`%{text}<br>${escapeText(currentScienceChart.xColumn)}: %{x}<br>${escapeText(currentScienceChart.yColumn)}: %{y}<extra>${escapeText(group)}</extra>`}
              }),...(selectedId ? currentScienceChart.points.filter(p=>p.recordId===selectedId && (selectedSourceRow===null || selectedSourceRow===p.rowIndex)).slice(0,1).map(p=>({
                type:'scattergl',mode:'markers',name:'Selected record',x:[p.x],y:[p.y],customdata:[[p.recordId,p.rowIndex]],
                marker:{size:16,color:'#fff1b8',symbol:'circle-open',line:{color:'#fff1b8',width:3}},
                hovertemplate:`<b>${escapeText(p.label)}</b><extra>Selected record</extra>`,
              })) : [])]} layout={{...PLOT_STYLE,autosize:true,height:370,legend:{orientation:'h',y:-0.30},
                xaxis:{...AXIS,title:`${currentScienceChart.xColumn} [${currentScienceChart.xUnit}]`},
                yaxis:{...AXIS,title:`${currentScienceChart.yColumn} [${currentScienceChart.yUnit}]`}}}
                config={{responsive:true,displaylogo:false,scrollZoom:true}} useResizeHandler style={{width:'100%'}}
                onClick={(event:{points?:Array<{customdata?:unknown}>})=>{
                  const info=event.points?.[0]?.customdata
                  if(Array.isArray(info)&&typeof info[0]==='string'&&typeof info[1]==='number'){setSelectedId(info[0]);setSelectedSourceRow(info[1])}
                }}/>
              <p className="mt-2 text-xs text-slate-200">{currentScienceChart.points.length} source-row pairs plotted; {currentScienceChart.omitted} rows without both variables excluded. Click a point to inspect its source record.</p>
              </>}
              <p className="mt-1 text-xs text-amber-200">{currentScienceChart.method}{currentScienceChart.kind==='scatter'?' Colors indicate uploaded labels, not independently verified regimes.':''}</p>
              {!mapping.time&&<p className="mt-1 text-xs text-slate-400">Map an elapsed-time column under “Advanced column mapping” to unlock time-resolved charts (growth, rise rates, decay, d² fits).</p>}
            </>:<Notice tone="info">No compatible scientific measurement columns are available for this investigation type. Choose other primary axes above, or upload records containing the listed measurements below.</Notice>}
            {groupSummary&&<div className="mt-5 border-t border-slate-700 pt-4">
              <h4 className="text-sm font-semibold text-white">Median by uploaded {groupSummary.categoryField}</h4>
              <p className="mt-1 text-xs text-slate-300">{groupSummary.field} — descriptive medians across uploaded rows; experimental conditions are not controlled between groups.</p>
              <Plot data={[{type:'bar',x:groupSummary.points.map(p=>p.category),y:groupSummary.points.map(p=>p.median),
                text:groupSummary.points.map(p=>`n=${p.n}`),marker:{color:'#7dc4ff'},hovertemplate:'%{x}<br>Median %{y}<br>%{text}<extra>Uploaded data</extra>'}]}
                layout={{...PLOT_STYLE,autosize:true,height:295,margin:{l:70,r:18,t:12,b:90},xaxis:{...AXIS,title:groupSummary.categoryField,automargin:true},yaxis:{...AXIS,title:`Median ${groupSummary.field} [${groupSummary.unit}]`},showlegend:false}}
                config={{responsive:true,displaylogo:false}} useResizeHandler style={{width:'100%'}}/>
            </div>}
            {scienceStats.length>0&&<div className="mt-4 border-t border-slate-700 pt-4">
              <h4 className="mb-3 text-sm font-semibold text-white">Computed descriptive summaries</h4>
              <KeyMeasurements entries={scienceStats.slice(0,4).map(item=>({label:item.label,value:item.value,unit:'',note:item.note}))}/>
              <p className="mt-2 text-xs text-slate-300">Derived from user-supplied rows; these are not NASA-reported limits or independently validated flame classifications.</p>
              {scienceStats.length>4&&<details className="mt-2 text-sm text-slate-100"><summary className="cursor-pointer font-semibold text-orange-200">More available statistics</summary><div className="mt-3"><KeyMeasurements entries={scienceStats.slice(4).map(item=>({label:item.label,value:item.value,unit:'',note:item.note}))}/></div></details>}
            </div>}
          </Card>}
          {selected&&<Card title="Selected experiment">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-semibold text-white">{selected.label}</h3>
                <p className="mt-1 text-xs text-slate-200">{mapping.fuel?`Fuel: ${display(selected.primary[mapping.fuel])} · `:''}Regime: {selected.regime}</p>
                <p className="mt-1 break-all text-xs text-slate-300">Source field: {selected.source??'Not supplied'} · Uploaded file: {data?.filename}</p>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs font-medium ${source?.kind==='nasa'?'border-emerald-400/50 bg-emerald-500/10 text-emerald-200':'border-slate-500 bg-slate-700/50 text-slate-100'}`}>{source?.kind==='nasa'?'NASA PSI test record':'User-uploaded record'}</span>
            </div>
            <div className="mt-4"><KeyMeasurements entries={cards}/></div>
            {derived.length>0&&<div className="mt-4 border-t border-slate-700 pt-4">
              <h4 className="mb-3 text-sm font-semibold text-white">Derived from this uploaded record</h4>
              <KeyMeasurements entries={derived.map(item=>({label:item.label,value:item.value,unit:'',note:item.note}))}/>
            </div>}
            <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-orange-200">All uploaded fields</summary>
              <dl className="mt-3 grid max-h-72 grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-x-3 gap-y-2 overflow-auto rounded-xl border border-slate-700 p-3 text-sm">
                {Object.entries(selectedRow??selected.primary).map(([field,value])=><div key={field} className="contents"><dt className="break-words text-slate-300">{field}</dt><dd className="break-words font-medium text-white">{display(value)}</dd></div>)}
              </dl>
            </details>
          </Card>}
          <Card title="Recorded telemetry">
            {!selected||!telemetry?<p className="text-sm font-medium text-amber-200">Telemetry Log Unavailable / Parametric Only. The experiment summary above is still available.</p>:<>
              <p className="mb-3 text-xs text-slate-200">{telemetry.length} samples. Shared time cursor and x-range across active sensor charts.</p>
              {groups.map((group)=><div key={group.title} className="mb-4">
                <h4 className="mb-2 text-sm font-semibold text-white">{group.title}</h4>
                <Plot data={[
                  ...group.columns.map((c,i)=>({type:'scattergl',mode:'lines',name:c,
                    x:telemetry.map((v)=>v.time),y:telemetry.map((v)=>num(v.row[c])),
                    line:{color:COLORS[i%COLORS.length],width:2},connectgaps:false})),
                  ...(anomalies.length&&group.columns.includes(detectedChannel)?[{type:'scattergl',mode:'markers',name:'Rule-detected step change',
                    x:anomalies.map((v)=>v.time),y:anomalies.map((v)=>v.after),
                    marker:{color:'#ff8c92',size:10,symbol:'x'}}]:[]),
                ]} layout={{...PLOT_STYLE,autosize:true,height:260,uirevision:'telemetry',
                  xaxis:{...AXIS,title:mapping.time,...(timeRange?{range:timeRange,autorange:false}:{autorange:true})},
                  yaxis:{...AXIS,title:'Recorded values (units in legend/column name)'},
                  shapes:cursor==null?[]:[{type:'line',xref:'x',yref:'paper',x0:cursor,x1:cursor,y0:0,y1:1,line:{color:'#facc77',width:1,dash:'dot'}}]}}
                  config={{responsive:true,displaylogo:false,scrollZoom:true}} useResizeHandler style={{width:'100%'}}
                  onHover={(e:{points?:Array<{x?:unknown}>})=>{const value=e.points?.[0]?.x;if(typeof value==='number')setCursor(value)}}
                  onUnhover={()=>setCursor(null)} onRelayout={(e:Record<string,unknown>)=>{
                    const low=e['xaxis.range[0]'],high=e['xaxis.range[1]']
                    if(typeof low==='number'&&typeof high==='number')setTimeRange([low,high])
                    else if(e['xaxis.autorange'])setTimeRange(null)
                  }}/>
              </div>)}
              {!groups.length&&<p className="text-sm text-slate-200">No numeric sensor channels detected for this test.</p>}
              {timeRange&&<button type="button" className="text-sm font-semibold text-orange-200 hover:underline" onClick={()=>setTimeRange(null)}>Reset shared time range</button>}
            </>}
          </Card>
          {!!telemetry&&<Card title="Optional anomaly detection">
            <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={detect} onChange={(e)=>setDetect(e.target.checked)}/> Highlight unusually large recorded steps</label>
            {detect&&<div className="mt-3 space-y-3">
              <p className="text-xs text-slate-200">Rule: flag consecutive samples when |value(t) – value(t−1)| ≥ threshold. These are algorithmic candidates, not reported combustion events.</p>
              <label className="block text-xs text-slate-100">Channel<select className="lab-input mt-1" value={detectedChannel} onChange={(e)=>setDetectedChannel(e.target.value)}><option value="">Select a channel</option>{numeric.filter((name)=>name!==mapping.time).map((name)=><option key={name} value={name}>{name}</option>)}</select></label>
              <label className="block text-xs text-slate-100">Absolute threshold (same units as channel)<input className="lab-input mt-1" type="number" min="0" step="any" value={threshold} onChange={(e)=>setThreshold(e.target.value)} /></label>
              {detectedChannel&&Number(threshold)>0&&<p className="text-sm text-amber-200">{anomalies.length} candidate changes detected.</p>}
            </div>}
          </Card>}
        </>}
        {data&&<Card title="Scientific measurement guide · file coverage">
          <h3 className="text-[1rem] font-semibold text-white">{profile.title}</h3>
          <p className="mt-1 text-sm text-slate-200">{profile.description}</p>
          <p className="mt-2 text-xs font-semibold text-emerald-200">{coverage.filter(item=>item.columns.length>0).length}/{coverage.length} priority measurement types identifiable in this uploaded file</p>
          <details className="mt-3 rounded-lg border border-slate-700 bg-slate-900/40 p-3" open={false}>
            <summary className="cursor-pointer text-sm font-semibold text-orange-200">View available and missing scientific measurements</summary>
            <div className="mt-3 grid gap-2 md:grid-cols-2">{coverage.map(item=><div key={item.key} className="rounded-lg border border-slate-700 bg-slate-950/50 p-3">
              <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-white">{item.label}</span>
                <span className={`text-[11px] font-semibold ${item.columns.length?'text-emerald-300':'text-amber-200'}`}>{item.columns.length?'Column found':'Not in file'}</span></div>
              <p className="mt-1 text-xs text-slate-300">{item.purpose}</p>
              {item.columns.length>0?<p className="mt-1 break-words text-xs text-sky-200">{item.columns.join(' · ')}</p>:<p className="mt-1 text-xs text-slate-400">Useful if uploaded: {item.potentialFeature}</p>}
            </div>)}</div>
          </details>
          {extraction.length>0&&<div className="mt-3 rounded-lg border border-slate-700 bg-slate-900/40 p-3">
            <p className="text-sm font-semibold text-white">Extraction priority (if time is limited)</p>
            <ol className="mt-2 space-y-1 text-xs">{extraction.map(item=><li key={item.rank} className="flex flex-wrap items-baseline gap-2">
              <span className="font-semibold text-slate-200">{item.rank}. {item.label}</span>
              <span className={item.complete?'text-emerald-300':'text-amber-200'}>{item.complete?`Found: ${item.columns.join(' · ')}`:item.columns.length?`Partial: ${item.columns.join(' · ')}`:'Not in file'}</span>
            </li>)}</ol>
          </div>}
          <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">{profile.cautions}</p>
          <p className="mt-2 text-xs text-slate-300">Column-name matches are suggestions, not proof of measurement quality. Source units, sensor positions, time alignment, experiment identity, and ambient-versus-burner oxygen must still be verified.</p>
        </Card>}
        {data&&<Card title="AI scientific interpretation (optional)">
          <p className="text-sm text-slate-200">The charts and measurements above are calculated locally. AI interpretation is separate from recorded telemetry and is not a NASA conclusion.</p>
          <p className="mt-2 text-xs text-amber-200">Clicking a button sends a brief text summary or selected record to your configured AI service. Your original file is not uploaded through these buttons.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={askDataset} className="rounded-lg bg-orange-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-orange-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Analyze entire dataset summary</button>
            <button type="button" onClick={askSelection} disabled={!selected&&!selectedSeries} className="rounded-lg border border-slate-500 bg-slate-700/70 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-600 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-300">Explain selected point / curve</button>
          </div>
        </Card>}
      </div>
    </div>
  </div>
}

