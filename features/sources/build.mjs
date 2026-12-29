import {collect} from './type.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
const run=promisify(execFile)
const root='public/web/',cache='node_modules/.cache/typolab/'
await Promise.all([cache,root+'images',root+'fonts'].map(p=>mkdir(p,{recursive:true})))
async function get(url,live=false){
 const path=cache+createHash('sha256').update(url).digest('hex')
 if(!live && !process.env.REFRESH)try{return await readFile(path)}catch{}
 const {stdout}=await run('curl',['-fsSL','--retry','2','--retry-delay','1','--max-time','18','--proto','=https',url],{encoding:'buffer',maxBuffer:25000000})
 if(!stdout.length)throw Error(url)
 await writeFile(path,stdout)
 return stdout
}
const asset=(file,data)=>writeFile(root+file,data)
const rows=await collect({get,asset})
console.log('Collected',rows.length)

import {plates} from './plates.mjs'
rows.unshift(...await plates({get,asset},rows))
const techniques=['identify','trace','measure','fix','rebuild','compare','type','style-match']
const verified=[]
for(let i=0;i<rows.length;i+=5){
 const batch=await Promise.all(rows.slice(i,i+5).map(async row=>{
  try{
   const html=await get(row.source_url,true)
   if(html.length>500)return {...row,techniques}
  }catch{console.warn('Skipped',row.source_url)}
 }))
 verified.push(...batch.filter(Boolean))
 await new Promise(resolve=>setTimeout(resolve,150))
}
const counts=fn=>verified.reduce((result,row)=>{const key=fn(row);result[key]=(result[key]||0)+1;return result},{})
const domains=counts(row=>new URL(row.source_url).hostname)
console.log('Samples',verified.length,'Verified URLs',new Set(verified.map(r=>r.source_url)).size,'Domains',domains,'Licences',counts(r=>r.license))
if(!['archive','met','commons'].every(kind=>verified.some(r=>r.kind===kind))||verified.length<100||Object.keys(domains).length<6||!verified.some(r=>r.image))throw Error('Insufficient verified catalogue')
await asset('samples.json',JSON.stringify(verified,null,2))
