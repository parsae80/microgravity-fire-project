'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { TelemetryResponse } from '@/lib/types'
import { Card, Notice, Pill } from '@/components/ui'
import { MiniMarkdown } from '@/components/MiniMarkdown'
import {
  EMPTY_MAPPING, INVESTIGATIONS, MAX_FILE_BYTES, detectStepChanges, inferMapping,
  num, numericColumns, parseUserData, plotRecords, telemetryGroups,
  type DataRow, type InvestigationType, type Mapping, type ParsedData,
} from '@/lib/experimentUpload'

const Plot = dynamic(() => import('@/components/Plot'), { ssr: false, loading: () => <p className="p-4 text-sm text-muted">Loading Plotly…</p> })
const DARK = { paper_bgcolor:'rgba(0,0,0,0)',plot_bgcolor:'rgba(255,255,255,0.02)',font:{color:'#d7dcea'}, margin:{l:60,r:25,t:20,b:65} }
const AX = {gridcolor:'rgba(255,255,255,0.08)',zerolinecolor:'rgba(255,255,255,0.12)'}
const COLORS = ['#60a5fa','#ff7a3d','#7dd3a7','#f5cc76','#c4a8ff','#f472b6','#a3b5d7']
const asText = (value: unknown) => value == null || value === '' ? 'Not supplied' : String(value)

function grouping(category: string): string {
  const s=category.toLowerCase().replace(/[_-]/g,' ').trim()
  if (s.includes('stable') && s.includes('cool')) return 'Stable Cool Flame'
  if (s.includes('oscillat') && s.includes('cool')) return 'Oscillatory Cool Flame'
  if (s.includes('hot') && s.includes('extinct')) return 'Hot Flame Extinction'
  if (s.includes('inverse') && s.includes('convect')) return 'Inverse Convection'
  if (s.includes('normal') && s.includes('convect')) return 'Normal Convection'
  return category || 'Unknown / Unclassified'
}

export default function ExperimentalDataLab() {
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<InvestigationType>('Other / unknown')
  const [data, setData] = useState<ParsedData | null>(null)
  const [mapping, setMapping] = useState<Mapping>(EMPTY_MAPPING)
  const [parseError, setParseError] = useState('')
  const [view3d, setView3d] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [range, setRange] = useState<[number,number]|null>(null)
  const [cursor, setCursor] = useState<number|null>(null)
  const [anomalyEnabled, setAnomalyEnabled] = useState(false)
  const [anomalyChannel, setAnomalyChannel] = useState('')
  const [threshold, setThreshold] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [serverMeta, setServerMeta] = useState({investigation_id:'',test_id:'',source_ref:''})
  const [serverResult, setServerResult] = useState<TelemetryResponse|null>(null)
  const [serverError, setServerError] = useState('')
  const [serverLoading, setServerLoading] = useState(false)

  async function upload(candidate: File|null) {
    setFile(candidate); setData(null); setSelectedId(''); setParseError(''); setServerResult(null);setServerError('')
    if(!candidate) return
    if(candidate.size>MAX_FILE_BYTES) {setParseError('Files above 10 MB are not processed by the browser demo. Split the dataset first.');return}
    try {
      const parsed=parseUserData(await candidate.text(),candidate.name)
      setData(parsed)
      setMapping(inferMapping(parsed,kind))
    } catch(err) {setParseError((err as Error).message)}
  }

  const numeric = useMemo(()=>data?numericColumns(data):[],[data])
  const points = useMemo(()=>data?plotRecords(data,mapping):{records:[],omitted:0,grouped:false},[data,mapping])
  const selected = useMemo(()=>points.records.find((p)=>p.id===selectedId)??points.records[0], [points,selectedId])
  const grouped = useMemo(()=>telemetryGroups(numeric,mapping),[numeric,mapping])
  const telemetry = useMemo(()=>{
    if(!selected || !mapping.time || selected.rows.length<2) return null
    const records=selected.rows.map((r)=>({row:r,t:num(r[mapping.time])})).filter((v):v is {row:DataRow;t:number}=>v.t!==null).sort((a,b)=>a.t-b.t)
    return records.length<2 ? null : records
  },[selected,mapping.time])

  // Mapping changes invalidate selection and synchronized time navigation.
  useEffect(()=>{setSelectedId('');setRange(null);setCursor(null)},[mapping])
  const eligible3d = Boolean(mapping.z && points.records.some((p)=>p.z!==null))
  useEffect(()=>{if(!eligible3d) setView3d(false)},[eligible3d])
  const anomalies = useMemo(()=>anomalyEnabled && telemetry && anomalyChannel ? detectStepChanges(telemetry.map((r)=>r.row),mapping.time,anomalyChannel,Number(threshold)) : [],[anomalyEnabled,telemetry,anomalyChannel,mapping.time,threshold])

  const scatterData=useMemo(()=>{
    const labels=Array.from(new Set(points.records.map((r)=>grouping(r.regime))))
    const traces=labels.map((label,index)=>{
      const records=points.records.filter((r)=>grouping(r.regime)===label).filter((r)=>!view3d||r.z!==null)
      return {
        type:view3d?'scatter3d':'scattergl', mode:'markers',name:label,
        x:records.map((r)=>r.x),y:records.map((r)=>r.y),
        ...(view3d?{z:records.map((r)=>r.z)}:{}),
        customdata:records.map((r)=>r.id),
        text:records.map((r)=>r.label),
        marker:{size:view3d?5:10,color:COLORS[index%COLORS.length],opacity:0.88,line:{color:'#0a0d16',width:1}},
        hovertemplate:view3d?'%{text}<br>X: %{x}<br>Y: %{y}<br>Z: %{z}<extra>%{fullData.name}</extra>':'%{text}<br>X: %{x}<br>Y: %{y}<extra>%{fullData.name}</extra>',
      }
    })
    if(selected && (!view3d||selected.z!==null)) traces.push({
      type:view3d?'scatter3d':'scattergl',mode:'markers',name:'Selected record',
      x:[selected.x],y:[selected.y], ...(view3d?{z:[selected.z]}:{}),
      customdata:[selected.id],text:[selected.label],
      marker:{size:view3d?9:17,color:'#fff1b8',opacity:0.9,line:{color:'#ff7a3d',width:3}},hovertemplate:'Selected %{text}<extra></extra>'
    })
    return traces
  },[points,selected,view3d])

  async function analyzeServer() {
    if(!file) return
    setServerError('');setServerResult(null);setServerLoading(true)
    try{setServerResult(await api.telemetry(file,serverMeta))}
    catch(err){setServerError((err as Error).message)}
    finally{setServerLoading(false)}
  }

  return <div className="space-y-5">
    <div><h2 className="font-display text-2xl font-semibold">Experimental Data Lab</h2><p className="mt-1 text-sm text-muted">Your file → automatic column suggestions → verified measurements → interactive analysis.</p></div>
    <Notice tone="info">NASA PSI investigation names are reference categories, not hosted datasets. All measurement plots on this page come from your uploaded file and are processed locally in this browser. No simulated or preloaded telemetry.</Notice>
    <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card title="01 · Upload a recorded dataset">
          <label htmlFor="experiment-upload" className="mb-2 block text-xs text-muted">CSV, TSV or JSON · up to 10 MB / 40,000 rows</label>
          <input id="experiment-upload" type="file" accept=".csv,.tsv,.json" onChange={(e)=>void upload(e.target.files?.[0]??null)} className="block w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-2 file:text-black" />
          <label className="mt-4 block text-xs text-muted">NASA investigation type (mapping reference only)
            <select className="lab-input mt-1" value={kind} onChange={(e)=>{const selectedKind=e.target.value as InvestigationType;setKind(selectedKind);if(data)setMapping(inferMapping(data,selectedKind))}}>
              {INVESTIGATIONS.map((item)=><option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <p className="mt-2 text-xs leading-relaxed text-muted">No DOI, source ID or test ID required to explore. Where they are absent, records are labeled as local uploads.</p>
          {parseError && <div className="mt-3"><Notice tone="error">{parseError}</Notice></div>}
          {data && <p className="mt-3 text-xs text-emerald-300">Loaded {data.rows.length.toLocaleString()} rows · {data.columns.length} columns from {data.filename}.</p>}
        </Card>
        <Card title="02 · Review suggested variable mapping">
          {!data ? <p className="text-sm text-muted">Upload a file to detect its available variables.</p> : <div className="space-y-3">
            <p className="text-xs text-muted">Suggestions are based on column names only. Confirm the meaning and units before interpreting a plot.</p>
            {([
              ['experiment','Experiment / test ID',data.columns],['time','Elapsed time (numeric)',numeric],
              ['x','X axis',numeric],['y','Y axis',numeric],['z','Optional Z axis',numeric],
              ['regime','Reported combustion regime',data.columns],['fuel','Fuel / material',data.columns],['source','DOI / PSI / source',data.columns],
            ] as [keyof Mapping,string,string[]][]).map(([key,label,options])=><label key={key} className="block text-xs text-muted">{label}
              <select className="lab-input mt-1" value={mapping[key]} onChange={(e)=>setMapping((prev)=>({...prev,[key]:e.target.value}))}>
                <option value="">Not mapped / unavailable</option>{options.map((c)=><option key={c} value={c}>{c}</option>)}
              </select>
            </label>)}
            <p className="text-xs text-amber-200">Axis units are taken from the uploaded column names. The lab never guesses whether oxygen is a fraction or percent.</p>
          </div>}
        </Card>
        <Card title="Optional · Existing server telemetry pipeline">
          <button type="button" className="text-sm text-accent hover:underline" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>{advanced?'Hide':'Show'} optional advanced server analysis</button>
          {advanced && <div className="mt-3 space-y-2"><p className="text-xs text-muted">Only this optional action sends the selected file to the existing /api/telemetry endpoint. Availability depends on your installed backend.</p>
            {(['investigation_id','test_id','source_ref'] as const).map((k)=><input className="lab-input" key={k} placeholder={k.replace('_',' ')} value={serverMeta[k]} onChange={(e)=>setServerMeta((prev)=>({...prev,[k]:e.target.value}))}/>)}
            <button type="button" className="btn-primary" disabled={!file||!serverMeta.investigation_id||!serverMeta.test_id||!serverMeta.source_ref||serverLoading} onClick={()=>void analyzeServer()}>{serverLoading?'Analyzing…':'Run existing server analysis'}</button>
            {serverError&&<Notice tone="error">{serverError}</Notice>}
            {serverResult&&<div className="text-sm"><Pill tone="warn">Server-derived analysis · {serverResult.relative_severity.label}</Pill><MiniMarkdown text={serverResult.summary}/></div>}
          </div>}
        </Card>
      </div>
      <div className="min-w-0 space-y-4">
        <Card title="03 · Experimental condition map" actions={<label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={view3d} disabled={!eligible3d} onChange={(e)=>setView3d(e.target.checked)}/>3D (verified Z column)</label>}>
          {!data ? <div className="flex min-h-[250px] items-center justify-center rounded-lg border border-dashed border-line text-sm text-muted">Upload a dataset to create the scientific map.</div> :
           !mapping.x||!mapping.y||mapping.x===mapping.y ? <Notice tone="warn">Select two distinct numerical columns for X and Y. No plot is fabricated.</Notice> : points.records.length===0 ? <Notice tone="warn">No valid numeric records for the chosen axes.</Notice> : <>
            <Plot data={scatterData} layout={{...DARK,autosize:true,height:440,legend:{orientation:'h',y:-0.25},
              ...(view3d?{scene:{xaxis:{title:mapping.x},yaxis:{title:mapping.y},zaxis:{title:mapping.z}}}:{xaxis:{...AX,title:mapping.x},yaxis:{...AX,title:mapping.y}})}}
              config={{responsive:true,displaylogo:false,scrollZoom:true}} useResizeHandler style={{width:'100%',height:'440px'}}
              onClick={(e:{points?:Array<{customdata?:unknown}>})=>{const id=e.points?.[0]?.customdata;if(typeof id==='string')setSelectedId(id)}} />
            <p className="mt-3 text-xs text-muted">{points.records.length} plotted records · {points.omitted} omitted rows with missing plotted values.{points.grouped?' One marker per supplied test ID; X/Y taken from a recorded row per test.':' One marker per uploaded row.'} Point colors represent uploaded labels only.</p>
          </>}
        </Card>
        {selected && <Card title="04 · Selected experiment and source">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{selected.label}</h3><Pill>{kind} · user-uploaded</Pill></div>
          <div className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
            <p><span className="text-muted">Source:</span> {selected.source??'Not supplied'}</p><p><span className="text-muted">Reported regime:</span> {mapping.regime?asText(selected.primary[mapping.regime]):'Not supplied'}</p>
            <p><span className="text-muted">Fuel:</span> {mapping.fuel?asText(selected.primary[mapping.fuel]):'Not supplied'}</p><p><span className="text-muted">Recording:</span> {data?.filename}</p>
          </div>
          <details className="mt-3"><summary className="cursor-pointer text-sm text-accent">Show all recorded metadata ({Object.keys(selected.primary).length} fields)</summary><dl className="mt-2 grid max-h-[270px] grid-cols-[1fr_1fr] gap-2 overflow-auto rounded-lg border border-line p-3 text-xs">{Object.entries(selected.primary).map(([k,v])=><div key={k} className="contents"><dt className="break-words text-muted">{k}</dt><dd className="break-words">{asText(v)}</dd></div>)}</dl></details>
          <p className="mt-2 text-xs text-muted">Recorded values are user-supplied and unverified by NASA. Derived rules are displayed separately.</p>
        </Card>}
        <Card title="05 · Recorded telemetry">
          {!selected || !data ? <p className="text-sm text-muted">Select a plotted point to inspect recorded samples.</p> : !telemetry ? <>
            <p className="text-sm font-semibold text-amber-200">Telemetry Log Unavailable / Parametric Only</p>
            <p className="mt-2 text-xs text-muted">A numeric time column and at least two samples associated with one experiment are required. The experiment metadata above remains available.</p>
          </> : <>
            <p className="mb-3 text-xs text-muted">{telemetry.length} time-stamped samples from the uploaded file. Hover markers and zoom ranges are shared across channel charts.</p>
            {grouped.length ? grouped.map((group)=><div key={group.title} className="mb-5">
              <h4 className="mb-2 text-sm font-semibold">{group.title}</h4>
              <Plot data={[...group.columns.map((column,i)=>({type:'scattergl',mode:'lines+markers',name:column,
                x:telemetry.map((v)=>v.t),y:telemetry.map((v)=>num(v.row[column])),line:{color:COLORS[i%COLORS.length],width:2},marker:{size:3},connectgaps:false,
              })), ...(anomalies.length&&group.columns.includes(anomalyChannel) ? [{type:'scattergl',mode:'markers',name:'Detected step change',x:anomalies.map((a)=>a.time),y:anomalies.map((a)=>a.after),marker:{color:'#ff4e62',size:11,symbol:'x'}}] : [])]}
                layout={{...DARK,autosize:true,height:260,uirevision:'telemetry',showlegend:true,legend:{orientation:'h',y:-0.25},
                  xaxis:{...AX,title:mapping.time,...(range?{range,autorange:false}:{autorange:true})},yaxis:{...AX,title:'Recorded values · see channel/units'},
                  shapes:cursor==null?[]:[{type:'line',xref:'x',yref:'paper',x0:cursor,x1:cursor,y0:0,y1:1,line:{color:'#fff1b8',width:1,dash:'dot'}}]}}
                config={{responsive:true,displaylogo:false,scrollZoom:true}} useResizeHandler style={{width:'100%',height:'260px'}}
                onHover={(e:{points?:Array<{x?:unknown}>})=>{const t=e.points?.[0]?.x;if(typeof t==='number')setCursor(t)}}
                onUnhover={()=>setCursor(null)}
                onRelayout={(e:Record<string,unknown>)=>{
                  const a=e['xaxis.range[0]'],b=e['xaxis.range[1]'];
                  if(typeof a==='number'&&typeof b==='number')setRange([a,b]);
                  else if(e['xaxis.autorange'])setRange(null)
                }} />
            </div>) : <p className="text-sm text-muted">Time samples exist, but no numerical telemetry channels are mapped.</p>}
            {range && <button type="button" className="text-xs text-accent hover:underline" onClick={()=>setRange(null)}>Reset synchronized time range</button>}
          </>}
        </Card>
        <Card title="06 · Rule-based event detection">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={anomalyEnabled} disabled={!telemetry} onChange={(e)=>setAnomalyEnabled(e.target.checked)}/>Enable absolute step-change detection</label>
          {anomalyEnabled && telemetry ? <div className="mt-3 space-y-3"><p className="text-xs text-muted">Rule: flag consecutive observed samples in time order when |value(t) − value(t−1)| ≥ threshold. Not a confirmed physical instability or extinction limit.</p>
            <div className="grid gap-2 sm:grid-cols-2"><label className="text-xs text-muted">Recorded channel<select className="lab-input mt-1" value={anomalyChannel} onChange={(e)=>setAnomalyChannel(e.target.value)}><option value="">Choose a column</option>{numeric.filter((c)=>c!==mapping.time).map((c)=><option key={c} value={c}>{c}</option>)}</select></label>
            <label className="text-xs text-muted">Absolute threshold (channel units)<input className="lab-input mt-1" type="number" min="0" step="any" value={threshold} onChange={(e)=>setThreshold(e.target.value)} placeholder="Positive threshold" /></label></div>
            {!anomalyChannel||!threshold||Number(threshold)<=0 ? <p className="text-xs text-amber-200">Select a channel and a positive threshold; detection is inactive until then.</p> : <p className="text-sm">{anomalies.length} candidate step-change event(s). <span className="text-xs text-muted">Algorithmically detected from uploaded values, not author-reported outcomes.</span></p>}
          </div> : <p className="mt-2 text-xs text-muted">Requires actual time-series measurements. Disabled for parametric-only records.</p>}
        </Card>
      </div>
    </div>
  </div>
}
