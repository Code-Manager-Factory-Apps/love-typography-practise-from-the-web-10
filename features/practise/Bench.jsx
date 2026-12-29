import React, {useEffect,useState} from 'react'
import Specimen,{webURL} from '../../shared/Specimen.jsx'
import {recordWeb,useProgress} from '../../shared/storage.ts'
import Judge from './Judge.jsx'
import Pointer from './Pointer.jsx'
import Composition from '../studio/Composition.jsx'
import './bench.css'

const labels={identify:'Identify',trace:'Trace',measure:'Measure',fix:'Fix',rebuild:'Rebuild',compare:'Compare & judge',type:'Type it','style-match':'Style match'}
const fields={script:'Script',style:'Style',techniques:'Technique',site:'Source site',license:'Licence'}
const open=(row,tech)=>{location.hash='practise/'+row.id+'/'+tech}

function Credit({row}){
 return <div className="wb-credit">
  <b>{row.site} · {row.license}</b>
  <span>{row.credit}</span>
  <a href={row.source_url} target="_blank" rel="noopener noreferrer">Open source ↗</a>
 </div>
}

function Drill({sample,tech,rows}){
 const [result,setResult]=useState(null)
 const [attempt,retry]=useState(0)
 const best=useProgress().results['web:'+sample.id+':'+tech]
 const row=React.useMemo(()=>sample.image?{...sample,image:null}:sample,[sample])
 const Tool=['trace','measure'].includes(tech)?Pointer:['fix','rebuild','type'].includes(tech)?Composition:Judge
 function grade(data){
  setResult(data)
  try{recordWeb(row.id,tech,data.score,data.note,row.script==='Arabic')}
  catch(e){setResult({...data,error:e.message})}
 }
 const pool=rows.filter(r=>r.techniques.includes(tech))
 return <section id="web-drill">
  <a href="#practise">← From the web</a>
  <h1>{labels[tech]} · {row.title}</h1>
  {best && <p>Personal best · {best.drill}%</p>}
  {sample.image && <details><summary>View source plate · drills use a companion specimen in {row.family}</summary><Specimen row={sample}/></details>}
  <div className={Tool===Judge && tech!=='compare'?'wb-pair':''}>
   {Tool===Judge && tech!=='compare' && <Specimen row={row}/>}
   <Tool key={attempt} row={row} technique={tech} onGrade={grade}/>
  </div>
  {result && <div role="status" className="wb-result"><strong>Score {result.score}%</strong> {result.why} {result.error && 'Could not save. '+result.error}</div>}
  <div className="wb-actions">
   <button onClick={()=>{retry(attempt+1);setResult(null)}}>Retry</button>
   {pool.length>1 && <button onClick={()=>open(pool[(pool.indexOf(sample)+1)%pool.length],tech)}>Next sample →</button>}
  </div>
  <h3>Try another technique</h3>
  <div className="wb-actions">{row.techniques.filter(t=>t!==tech).map(t=><button key={t} onClick={()=>open(row,t)}>{labels[t]}</button>)}</div>
  <Credit row={sample}/>
 </section>
}

export default function Bench({param='',research=false}){
 const [rows,setRows]=useState([])
 const [error,setError]=useState(false)
 const [filter,set]=useState({})
 const [count,more]=useState(12)
 const [picked,pick]=useState(null)
 const [id,tech]=param.split('/')
 useEffect(()=>{
  fetch(webURL('samples.json')).then(r=>r.json()).then(data=>setRows(data.map(r=>({...r,site:new URL(r.source_url).hostname})))).catch(()=>setError(true))
 },[])
 useEffect(()=>{if(id==='arabic'||id==='latin'){set({script:id==='arabic'?'Arabic':'Latin'});pick(null)}},[id])
 if(error)return <p>Catalogue unavailable. <button onClick={()=>location.reload()}>Reload</button></p>
 if(!rows.length)return <p>Loading specimens…</p>
 const change=next=>{
  if(id==='arabic'||id==='latin') location.hash='practise'
  set(next);more(12);pick(null)
 }
 const visible=rows.filter(r=>Object.entries(filter).every(([k,v])=>!v||(k==='query'?[r.title,r.family,r.phrase,r.site,r.credit,r.style].join(' ').toLowerCase().includes(v.toLowerCase()):k==='techniques'?r.techniques.includes(v):r[k]===v)))
 const current=rows.find(r=>r.id===id)
 if(current?.techniques.includes(tech))return <Drill key={param} sample={current} tech={tech} rows={visible.includes(current)&&visible.length>1?visible:rows}/>
 const day=visible[Math.floor(Date.now()/86400000)%visible.length]
 const display=picked?[picked,...visible.filter(r=>r!==picked)]:visible
 return <section className="wb-wall">
  <div className="wb-actions"><a href="#practise" onClick={()=>change({})} aria-current={!research?'page':undefined}>From the web · من الويب</a><a href="#learn">Lesson drills</a><a href="#studio">Studio</a><a href="#practise/arabic" lang="ar">الخط العربي</a></div>
  <h1 dir={filter.script==='Arabic'?'rtl':'ltr'}>{filter.script==='Arabic'&&!research?'من الويب':research?'Research':'From the web'}<span>.</span></h1>
  <div className="wb-actions"><b>{visible.length} samples</b>
   <button disabled={!day} onClick={()=>pick(day)}>Sample of the day</button>
   <button disabled={!day} onClick={()=>{const options=display.slice(1);pick(options[Math.floor(Math.random()*options.length)]||day)}}>Random sample ↗</button>
   <button onClick={()=>change({})}>Reset filters</button>
  </div>
  <div className="wb-filters">
   <label>Search<input type="search" placeholder="Title, face or credit" value={filter.query||''} onChange={e=>change({...filter,query:e.target.value})}/></label>
   {Object.entries(fields).map(([k,label])=><label key={k}>{label}<select value={filter[k]||''} onChange={e=>change({...filter,[k]:e.target.value})}><option value="">All</option>{[...new Set(rows.flatMap(r=>r[k]))].sort().map(v=><option key={v} value={v}>{k==='techniques'?labels[v]:v}</option>)}</select></label>)}
  </div>
  {!visible.length && <p>No matching specimens. Clear a filter to broaden your search.</p>}
  <div className="wb-grid">{display.slice(0,count).map(r=><article key={r.id} className="wb-card">
   <div className="kicker" dir={r.script==='Arabic'?'rtl':'ltr'}>{picked===r?'★ ':''}{r.script==='Arabic'?'العربية':r.script} · {r.style}</div>
   <Specimen row={r}/>
   <Credit row={r}/>
   {research?<p>{r.reason}</p>:null}
   <div className="wb-actions">{r.techniques.filter(t=>!filter.techniques||filter.techniques===t).map(t=><button key={t} onClick={()=>open(r,t)}>{labels[t]}</button>)}</div>
  </article>)}</div>
  {count<visible.length && <button className="btn" onClick={()=>more(count+12)}>Show more samples ↓</button>}
 </section>
}
