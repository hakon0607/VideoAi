(()=>{
const groups={
 Video:['Nature','City','Space','Robotics','Ocean','Drone','Mountains','Time lapse','Factory'],
 'Sound effects':['Whoosh','Impact','Click','Explosion','Applause','Wind','Footsteps','Robot','Beep'],
 Music:['Cinematic','Ambient','Piano','Electronic','Suspense','Upbeat','Documentary','Action','Chill']
}
let tab='Video',q='',page=1,controller,box
const recent=new Map()
function safe(s){try{let u=new URL(s);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href}catch{}return ''}
function link(a,title,url){if(!safe(url))return;let x=el('a',title+' ↗');x.href=safe(url);x.target='_blank';x.rel='noopener noreferrer';a.append(x)}
async function json(base,params,signal){
 let url=base+'?'+new URLSearchParams(params)
 if(recent.has(url))return recent.get(url)
 let res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
 if(!res.ok)throw Error(res.status==429?'Search limit reached. Wait a minute before retrying.':'Catalog returned '+res.status+'. Try another search.')
 let j=await res.json()
 if(j.error)throw Error(j.error.info||'Search unavailable')
 recent.set(url,j);if(recent.size>40)recent.delete(recent.keys().next().value)
 return j
}
const plain=s=>String(s||'').replace(/<[^>]*>/g,' ').replaceAll('&amp;','&').replace(/\s+/g,' ').trim().slice(0,180)
async function commons(query,offset,signal){
 let j=await json('https://commons.wikimedia.org/w/api.php',{origin:'*',format:'json',formatversion:2,action:'query',generator:'search',gsrnamespace:6,gsrsearch:query+' filetype:video',gsrlimit:20,gsroffset:offset,prop:'imageinfo',iiprop:'url|mime|size|extmetadata',iiextmetadatafilter:'Artist|LicenseShortName|LicenseUrl|Attribution|Credit',iiurlwidth:320},signal)
 let items=[]
 for(let p of j.query?.pages||[]){
 let i=p.imageinfo?.[0],m=i?.extmetadata,license=plain(m?.LicenseShortName?.value)
 if(i?.mime!='video/webm'||!i.url?.startsWith('https://upload.wikimedia.org/')||!(/^(CC0|Public domain|CC BY [1-4]\.0)$/i.test(license)))continue
 items.push({key:'Commons-'+p.pageid,title:p.title.replace(/^File:/,'').replace(/\.webm$/i,''),url:i.url,source:i.descriptionurl,poster:i.thumburl,author:plain(m.Attribution?.value||m.Artist?.value)||'See source',license,terms:m.LicenseUrl?.value,size:i.size,ext:'webm',kind:'video'})
 }
 return {items,next:j.continue?.gsroffset}
}
async function sounds(query,n,category,signal){
 let j=await json('https://api.openverse.org/v1/audio/',{q:query,category,license:'cc0',page:n,page_size:16},signal)
 let items=(j.results||[]).filter(x=>x.license==='cc0'&&safe(x.url)&&safe(x.foreign_landing_url)).map(x=>({
 key:'Openverse-'+x.id,title:plain(x.title)||'Audio',author:plain(x.creator)||'See source',url:x.url,source:x.foreign_landing_url,terms:x.license_url,license:'CC0',kind:'audio',size:x.filesize,ext:x.filetype,length:x.duration}))
 return {items,next:n<j.page_count?n+1:null}
}
function display(x,grid){
 let card=el('div','','card'),title=el('b',x.title),info=el('small',x.author+' · '+x.license+(x.size?' · '+(x.size/1048576).toFixed(1)+' MB':'')+(x.length?' · '+Math.round(x.length/1000)+' s':'')),links=el('div'),actions=el('div')
 title.title=x.title;grid.append(card);let v=el(x.kind);v.controls=true;v.preload='none';v.playsInline=true
 if(safe(x.poster))v.poster=x.poster
 v.onplay=()=>grid.querySelectorAll('video,audio').forEach(y=>{if(y!==v)y.pause()})
 v.onerror=()=>{v.replaceWith(el('small','Preview unavailable. Open source to check the original.'))}
 v.src=x.url
 link(links,'Source',x.source);link(links,'License',x.terms)
 card.append(title,info,v,links,actions)
 let add=btn('Import',async()=>{
 if(!dir){if(!window.showDirectoryPicker){note.textContent='Open in desktop Chrome or Edge.';return}
 try{await openFolder()}catch(e){note.textContent=e.message;return}}
 if(!dir)return
 let d=dir
 if(!confirm('Have you checked the source and confirmed the license covers your use? This saves the file and a credit note in '+d.name+'.'))return
 add.disabled=true;add.textContent='Saving…';note.textContent=''
 try{
 if(x.size>300*1024*1024)throw Error('Large asset. Download from Source, then use Add.')
 let response=await fetch(x.url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(120000)})
 if(!response.ok)throw Error('Provider unavailable.')
 let type=response.headers.get('content-type')?.split(';')[0]||''
 if(+response.headers.get('content-length')>314572800)throw Error('File exceeds 300 MB.')
 let ext=({'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','application/ogg':'ogg','audio/flac':'flac','audio/x-flac':'flac','audio/mp4':'m4a','audio/webm':'webm','video/webm':'webm'})[type]
 if(!ext||x.kind=='video'&&type!='video/webm')throw Error('Unsupported format.')
 let blob=await response.blob();if(!blob.size||blob.size>314572800)throw Error('File is empty or too large.')
 let name=x.key+'-'+x.title.replace(/[^a-z0-9_-]/gi,'_').slice(0,42)+'.'+ext
 if(d!==dir)throw Error('Folder changed.')
 if(!media.has(name)){
 let f=new File([blob],name,{type:type==='application/ogg'?'audio/ogg':type})
 await ingest([f],true)
 if(!media.has(name))throw Error('Browser cannot decode this format.')
 await write(d,name+'.credits.txt',[x.title,x.author,x.source,x.license,safe(x.terms),'Retrieved '+new Date().toISOString(),'Describe any edits in your published credits.'].join('\n'))
 save()
 }
 add.textContent='In library';selected=name;library();asset(media.get(name))
 btn('Add to timeline',()=>{close();addClip(media.get(name))},actions)
 }catch(e){add.disabled=false;add.textContent='Retry';note.textContent=e.message+' If blocked, download from Source and use Add.'}
 },actions,'blue')
 let note=el('small');actions.append(note)
}
const addClip=m=>add(m)
function build(){
 let a=modal('Stock media');box=el('div','','stock');a.append(box)
 let nav=el('nav'),form=el('form'),input=el('input'),suggest=el('div','','suggest'),status=el('p'),grid=el('div','','grid'),pages=el('div','','pages'),video=tab=='Video'
 for(let name in groups)btn(name,()=>{controller?.abort();tab=name;q='';page=1;build()},nav,name==tab?'blue':'')
 input.placeholder='Search '+tab.toLowerCase()+'…';input.value=q;input.maxLength=120
 form.append(input,el('button','Search','blue'))
 form.onsubmit=e=>{e.preventDefault();q=input.value.trim();page=1;search()}
 for(let s of groups[tab])btn(s,()=>{input.value=q=s;page=1;search()},suggest)
 box.append(nav,form,suggest,el('p',video?'Wikimedia Commons · WebM · CC0, public domain or CC BY. Credit the creator and indicate edits for CC BY.':'Openverse · CC0 filter. Verify the original license for the recording and composition before use.','notice'),status,grid,pages)
 if(!dir)status.textContent='Select an asset to choose a local project folder.'
 async function search(){
 controller?.abort();controller=new AbortController();let signal=controller.signal
 grid.replaceChildren();pages.replaceChildren();status.textContent='Searching…'
 let term=q||groups[tab][0];input.value=term
 try{
 let result=video?await commons(term,(page-1)*20,signal):await sounds(term,page,tab=='Music'?'music':'sound_effect',signal)
 if(signal.aborted)return
 status.textContent=result.items.length?result.items.length+' results on this page · '+term:'No eligible files on this page. Try the next page or a broader term.'
 result.items.forEach(x=>display(x,grid))
 if(page>1)btn('Previous',()=>{page--;search()},pages)
 pages.append(el('small','Page '+page))
 if(result.next!=null)btn('Next',()=>{page++;search()},pages)
 $('modal').scrollTop=0
 }catch(e){if(signal.aborted)return;status.textContent=e.message+' ';link(status,'Open catalog',video?'https://commons.wikimedia.org/wiki/Special:MediaSearch?type=video&search='+encodeURIComponent(term):'https://openverse.org/search/audio?q='+encodeURIComponent(term)+'&license=cc0');btn('Retry',search,pages)}
 }
 search()
}
$('stock').onclick=build
$('modal').addEventListener('close',()=>{controller?.abort();box?.querySelectorAll('video,audio').forEach(v=>v.pause())})
})()

