// The drill uses the named companion face, never a purported transcription.
export async function plates({get,asset},fonts){
 const json=async url=>JSON.parse(await get(url))
 const result=[]
 async function add(family,row,url){
  const face=fonts.find(f=>f.family===family && f.kind==='google')
  if(!face) return
  const bytes=await get(url)
  if(bytes.readUInt16BE()!==0xffd8 || bytes.length>2000000) throw Error('Invalid plate '+url)
  const image='images/'+row.id+'.jpg'
  await asset(image,bytes)
  result.push({...face,...row,image,credit:row.credit+' · Practice face: '+family+' (OFL)',reason:'Study the companion specimen. '+face.reason})
 }
 const met='https://collectionapi.metmuseum.org/public/collection/'
 async function museum(){
  const hits=await json(met+'v1.1/search?q=calligraphy&hasImages=true&isPublicDomain=true')
  for(const id of [453274,453356]){
   if(!hits.objectIDs.includes(id)) continue
   const m=await json(met+'v1/objects/'+id)
   if(!m.isPublicDomain || !m.primaryImageSmall) continue
   await add('Amiri',{id:'met-'+id,kind:'met',title:m.title+' · '+m.accessionNumber,source_url:met+'v1/objects/'+id,license:'CC0',license_url:'https://creativecommons.org/publicdomain/zero/1.0/',credit:[m.artistDisplayName,m.objectDate,'The Met',m.creditLine].filter(Boolean).join(' · ')},m.primaryImageSmall)
  }
 }
 async function archive(){
  const id='specimenbookcata00amer'
  const {metadata:m}=await json('https://archive.org/metadata/'+id)
  // This specific US publication is in the public domain by publication year.
  if(m.date!=='1923'||!m.publisher.includes('Jersey City')||m['access-restricted-item']==='true')return
  await add('Libre Baskerville',{id:'ia-'+id,kind:'archive',title:m.title+' · scan 13',credit:m.creator+' · '+m.publisher+' · 1923 · Internet Archive',source_url:'https://archive.org/details/'+id+'/page/n13/mode/1up',license:'PD',license_url:'https://creativecommons.org/publicdomain/mark/1.0/'},'https://archive.org/download/'+id+'/page/n13_w700.jpg')
 }
 async function commons(){
  const url='https://commons.wikimedia.org/w/api.php?action=query&titles=File:Caslon-schriftmusterblatt.jpeg&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=800&format=json'
  for(let i=0;i<4;i++){
   const data=JSON.parse(await get(url,i>0))
   if(data.error){await new Promise(r=>setTimeout(r,1000*2**i));continue}
   const file=Object.values(data.query.pages)[0], info=file.imageinfo[0], meta=info.extmetadata
   const license=meta.LicenseShortName.value
   if(!/^(Public domain|CC BY(-SA)? [1-4]\.0)$/.test(license))return
   await add('Libre Baskerville',{id:'commons-caslon',kind:'commons',title:decodeURIComponent(info.descriptionurl.split('File:')[1]).replaceAll('_',' ').replace(/\.jpg$/i,''),source_url:info.descriptionurl,license:license==='Public domain'?'PD':license.replace('CC BY','CC-BY'),license_url:meta.LicenseUrl?.value||'https://creativecommons.org/publicdomain/mark/1.0/',credit:meta.Artist.value.replace(/<[^>]+>/g,'')+' · Wikimedia Commons'},info.thumburl)
   return
  }
 }
 for(const source of [museum,archive,commons])try{await source()}catch(e){console.warn(source.name,e.message)}
 return result
}
