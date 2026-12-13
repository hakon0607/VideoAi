'use strict'
const $=id=>document.getElementById(id),uid=()=>crypto.randomUUID(),el=(tag,txt='',cls='')=>{let e=document.createElement(tag);e.textContent=txt;e.className=cls;return e}
const canvas=$('screen'),ctx=canvas.getContext('2d'),media=new Map(),players=new Map(),past=[],future=[],kinds=['text','overlay','video','audio']
const looks={Original:'none',Punch:'contrast(1.22) saturate(1.45)',Cinema:'contrast(1.14) sepia(.18) saturate(.8)',Ice:'hue-rotate(15deg) saturate(.8)',Noir:'grayscale(1) contrast(1.35)',Vintage:'sepia(.58)',Dream:'brightness(1.2) saturate(.7)',Muted:'saturate(.5)',Neon:'saturate(2) contrast(1.3)',Blur:'blur(12px)',Mono:'grayscale(1)',Sunset:'sepia(.3) saturate(1.6)',Dark:'brightness(.6)',Flash:'brightness(1.5)'}
const catalog={look:Object.keys(looks),motion:['Still','Push','Pull','Pop','Bounce','Rise','Slide','Shake','Drift','Spin','Reveal','Pulse'],font:['Arial','Impact','Georgia','Verdana','Tahoma','Courier New','Trebuchet MS','Arial Black','Segoe UI','Times New Roman','Comic Sans MS','system-ui']}
let dir,clips=[],speech={},id,t=0,revision=uid(),frames=false,queue=Promise.resolve(),polling=false,playing=false,recording=false,ac,bus,anchor,rec,tm,error='',selected,loading=false
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(tm);tm=setTimeout(()=>$('toast').hidden=true,4600)}
window.onunhandledrejection=e=>{if(e.reason?.name!='AbortError')toast(e.reason.message||String(e.reason))}
function btn(label,fn,parent,cls){let b=el('button',label,cls);b.onclick=fn;parent.append(b);return b}
function modal(title){let a=document.querySelector('article');a.replaceChildren(el('h2',title));$('modal').showModal();return a}
const close=()=>$('modal').close()
$('close').onclick=close
const duration=()=>Math.max(0,...clips.map(c=>c.at+c.len)),current=()=>clips.find(c=>c.id===id),fmt=s=>Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0')
function snapshot(){return {clips:structuredClone(clips),ratio:$('ratio').value}}
function checkpoint(){past.push(snapshot());if(past.length>70)past.shift();future.length=0}
function historyMove(a,b){if(!a.length)return;b.push(snapshot());let p=a.pop();clips=p.clips;$('ratio').value=p.ratio;changed()}
function data(){return {...snapshot(),revision,frames,speech,error,catalog,sources:[...media.values()].map(({src,type,duration})=>({src,type,duration}))}}
async function write(d,name,body){let f=await d.getFileHandle(name,{create:true}),w=await f.createWritable();await w.write(body);await w.close()}
function save(){revision=uid();if(!dir)return;let d=dir,json=JSON.stringify(data()),r=revision;$('state').textContent='Saving…';queue=queue.then(()=>write(d,'framecut.json',json)).then(()=>{if(r===revision)$('state').textContent='Saved locally'}).catch(e=>{$('state').textContent='Save failed';toast(e.message)})}
function changed(){stop();error='';resize();save();timeline();inspect();seek(Math.min(t,duration()))}
function resize(){let [w,h]={'16:9':[1920,1080],'9:16':[1080,1920],'1:1':[1080,1080]}[$('ratio').value];canvas.width=w;canvas.height=h;$('res').textContent=w+' × '+h;$('intro').hidden=!!media.size||!!clips.length}
function parse(s){
 const sec=x=>x.replace(',','.').split(':').reduce((a,v)=>a*60+Number(v),0)
 return [...s.replaceAll('\r','').matchAll(/([\d:. ,]+) --> ([\d:.,]+)[^\n]*\n([\s\S]*?)(?=\n\n|$)/g)].map(m=>({start:sec(m[1].trim()),end:sec(m[2]),text:m[3].replace(/<[^>]*>/g,'').trim()})).filter(c=>c.end>c.start)
}
async function ingest(files,copy=false){
 let subs=[]
 for(let f of files){
 if(/\.(ttf|woff2?|otf)$/i.test(f.name)){try{await loadFont(f)}catch{}continue}
 let src=f.name,type=f.type.split('/')[0]
 if(!/^(video|image|audio)$/.test(type)&&!/\.(srt|vtt)$/i.test(src))continue
 if(copy&&dir){try{await dir.getFileHandle(src);throw Error('File already exists. Reopen folder or rename '+src)}catch(e){if(e.name!=='NotFoundError')throw e}await write(dir,src,f)}
 if(/\.(srt|vtt)$/i.test(src)){subs.push(f);continue}
 if(media.has(src))continue
 let url=URL.createObjectURL(f),v=el(type=='image'?'img':type)
 v.preload='metadata';v.muted=true
 let ok=await new Promise(resolve=>{v[type=='image'?'onload':'onloadedmetadata']=()=>resolve(true);v.onerror=()=>resolve(false);v.src=url})
 if(!ok||type!='image'&&!Number.isFinite(v.duration)){toast('Unsupported media: '+src);URL.revokeObjectURL(url);continue}
 media.set(src,{src,url,type,v,duration:type=='image'?5:v.duration})
 }
 for(let f of subs){let stem=f.name.replace(/\.(srt|vtt)$/i,''),key=media.has(stem)?stem:[...media.keys()].find(x=>x.replace(/\.[^.]+$/,'')===stem);if(key)speech[key]=parse(await f.text())}
 library();resize()
}
async function openFolder(){
 if(!window.showDirectoryPicker)return toast('Use desktop Chrome or Edge for folder access.')
 let d=await showDirectoryPicker({mode:'readwrite'});stop();loading=true
 try{
 await queue
 let p={},files=[]
 for await(let h of d.values())if(h.kind=='file'){let f=await h.getFile();if(f.name=='framecut.json')p=JSON.parse(await f.text());else files.push(f)}
 dir=d;for(let m of media.values())URL.revokeObjectURL(m.url);media.clear();clearPlayers();past.length=future.length=0
 speech={};frames=false;id=selected=null;t=0;clips=[];$('name').textContent=d.name;$('ratio').value=p.ratio||'16:9'
 await ingest(files);clips=(p.clips||[]).map(c=>normalize(c,true));changed()
 if(clips.some(c=>c.kind!='text'&&!media.has(c.src)))toast('Missing source. Restore files and reopen.')
 }finally{loading=false}
}
$('start').onclick=$('folder').onclick=openFolder
$('import').onclick=()=>dir?$('files').click():openFolder()
$('files').onchange=async e=>{await ingest([...e.target.files],true);e.target.value='';changed()}
function library(){
 let list=$('list');list.replaceChildren()
 if(!media.size)list.append(el('p','Your video, photos and audio will appear here.'))
 for(let m of media.values()){
 let b=btn('',()=>{selected=m.src;library();asset(m)},list,'asset'+(selected==m.src?' selected':''))
 if(m.type!='audio')b.append(m.v);else b.append(el('b','♫'))
 let a=el('span',m.src);a.append(el('br'),el('small',fmt(m.duration)+(speech[m.src]?' · CC':'')));b.append(a)
 b.ondblclick=()=>add(m)
 }
}
function asset(m){
 let a=$('inspect');a.replaceChildren(el('b','Source'),el('p',m.src))
 btn('Add to timeline',()=>add(m),a,'blue')
 if(m.type!='audio')btn('Add as B-roll',()=>add(m,'overlay'),a)
 if(speech[m.src])btn('Add timed captions',()=>captions(m),a)
 btn('Import a font',()=>$('fontfile').click(),a)
}
function normalize(c,restore=false){
 let m=media.get(c.src)
 if(!kinds.includes(c.kind)||(!restore&&c.kind!='text'&&!m)||m?.type=='audio'&&['video','overlay'].includes(c.kind))throw Error('Invalid clip source')
 let r={start:0,speed:1,volume:c.kind=='overlay'?0:1,x:.5,y:c.kind=='text'?.77:.5,size:78,zoom:1,opacity:1,fade:0,look:'Original',font:'Arial Black',motion:'Still',color:'#ffffff',text:'Title',...c,id:restore&&c.id||uid()}
 for(let [k,min,max] of [['at',0,86400],['len',.01,86400],['speed',.25,4],['volume',0,2],['opacity',0,1],['start',0,86400],['zoom',.1,4],['x',0,1],['y',0,1],['size',12,300],['fade',0,20]]){if(!Number.isFinite(r[k]))throw Error('Invalid '+k);r[k]=Math.min(max,Math.max(min,r[k]))}
 if(m&&m.type!='image'&&r.kind!='text'){r.len=Math.min(r.len,(m.duration-r.start)/r.speed);if(r.len<=0)throw Error('Start outside source')}
 for(let k in catalog)if(!catalog[k].includes(r[k]))r[k]=catalog[k][0]
 return r
}
function insert(c){let r=normalize(c);checkpoint();clips.push(r);id=r.id;t=r.at;changed()}
function add(m,kind=m.type=='audio'?'audio':'video'){insert({kind,src:m.src,at:kind=='video'?Math.max(0,...clips.filter(c=>c.kind=='video').map(c=>c.at+c.len)):t,len:m.duration})}
function captions(m){
 let rows=[]
 for(let c of clips.filter(c=>c.src===m.src&&c.kind!='text'))for(let s of speech[m.src]){
 let x=Math.max(s.start,c.start),y=Math.min(s.end,c.start+c.len*c.speed)
 if(y>x)rows.push(normalize({kind:'text',at:c.at+(x-c.start)/c.speed,len:(y-x)/c.speed,text:s.text,motion:'Pop',size:60}))
 }
 if(!rows.length)return toast('Add the source to your timeline first.')
 checkpoint();clips.push(...rows);changed()
}
function inspect(){
 let c=current(),a=$('inspect');a.replaceChildren(el('b',c?c.kind[0].toUpperCase()+c.kind.slice(1):'Inspector'))
 if(!c){a.append(el('p','Select a source or timeline clip to adjust timing, motion and style.'));btn('Connect Claude',()=>$('bridge').click(),a);return}
 function field(k,title,parent=a){
 let l=el('label',title),i=el(catalog[k]?'select':k=='text'?'textarea':'input')
 if(catalog[k])catalog[k].forEach(v=>i.add(new Option(v,v)))
 else if(k=='color')i.type='color'
 else if(k!='text'){i.type='number';i.step='.01'}
 i.value=typeof c[k]=='number'?+c[k].toFixed(3):c[k]
 i.onchange=()=>{try{let next=normalize({...c,[k]:i.type=='number'?Number(i.value):i.value},true);checkpoint();Object.assign(c,next);changed()}catch(e){toast(e.message);inspect()}}
 l.append(i);parent.append(l)
 }
 function group(title,keys){let d=el('details');d.append(el('summary',title));a.append(d);for(let k of keys)field(k,k[0].toUpperCase()+k.slice(1),d)}
 if(c.kind=='text'){field('text','Content');field('font','Font');field('size','Size');field('color','Fill')}
 else a.append(el('p',c.src))
 field('at','Time (s)');field('len','Length (s)')
 if(c.kind!='text'){field('start','Source in');field('speed','Speed');field('volume','Volume')}
 if(c.kind!='audio'){field('motion','Motion');if(c.kind!='text')field('look','Filter');group('Transform',['zoom','x','y','opacity'])}
 field('fade','Fade (s)')
 btn('Remove clip',remove,a)
}

const scale=()=>+$('scale').value
function timeline(){
 let a=$('timeline'),s=scale(),w=Math.max($('scroll').clientWidth,(duration()+4)*s);a.style.width=w+'px';a.replaceChildren()
 let step=[1,2,5,10,20,30,60,120].find(n=>n*s>=65)
 for(let i=0;i<w/s;i+=step){let x=el('time',Math.floor(i/60)+':'+String(i%60).padStart(2,'0'));x.style.left=i*s+'px';a.append(x)}
 for(let c of clips){
 let b=el('div',c.kind=='text'?c.text:c.src,'clip '+c.kind+(id==c.id?' active':''))
 Object.assign(b.style,{top:30+kinds.indexOf(c.kind)*46+'px',left:c.at*s+'px',width:Math.max(3,c.len*s)+'px'})
 b.onpointerdown=e=>{e.stopPropagation();stop();id=c.id;let x=e.clientX,start=c.at;b.setPointerCapture(e.pointerId)
 b.onpointermove=v=>b.style.left=Math.max(0,start*s+v.clientX-x)+'px'
 b.onpointerup=v=>{b.onpointermove=null;if(Math.abs(v.clientX-x)>3){checkpoint();c.at=Math.max(0,start+(v.clientX-x)/s);t=c.at;changed()}else{timeline();inspect();seek((v.clientX-a.getBoundingClientRect().left)/s)}}}
 a.append(b)
 }
 let h=el('div');h.id='head';a.append(h);clock()
 a.onpointerdown=e=>{stop();a.setPointerCapture(e.pointerId);let move=v=>seek((v.clientX-a.getBoundingClientRect().left)/s);move(e);a.onpointermove=move;a.onpointerup=()=>a.onpointermove=null}
}
function clock(){$('head').style.left=t*scale()+'px';$('clock').value=fmt(t)+' / '+fmt(duration());if(recording)$('status').textContent='Exporting '+Math.floor(t/duration()*100)+'% · Esc to cancel'}
function clearPlayers(){for(let p of players.values()){p.v.pause();p.v.removeAttribute('src');p.g.disconnect()}players.clear()}
function initAudio(){if(!ac){ac=new AudioContext();bus=ac.createMediaStreamDestination()}ac.resume()}
function player(c,m){
 if(!players.has(c.id)){
 initAudio();let v=el(m.type);v.playsInline=true;v.preload='auto';v.src=m.url
 let g=ac.createGain();ac.createMediaElementSource(v).connect(g);g.connect(bus);g.connect(ac.destination);players.set(c.id,{v,g});v.onseeked=v.onloadeddata=()=>{if(!playing)draw()}
 }
 return players.get(c.id)
}
function draw(){
 let W=canvas.width,H=canvas.height,used=new Set()
 ctx.fillStyle='#090a0c';ctx.fillRect(0,0,W,H)
 for(let kind of ['video','overlay','audio','text'])for(let c of clips){
 if(c.kind!=kind||t<c.at||t>=c.at+c.len)continue
 let u=t-c.at,q=u/c.len,fade=c.fade?Math.min(1,u/c.fade,(c.len-u)/c.fade):1,v
 if(kind!='text'){
 let m=media.get(c.src);if(!m)continue;v=m.v
 if(m.type!='image'){
 let p=player(c,m);used.add(c.id);v=p.v;p.g.gain.value=c.volume*fade
 v.playbackRate=c.speed;let target=c.start+u*c.speed
 if((!playing||!v.seeking)&&Math.abs(v.currentTime-target)>(playing?.13:.008))v.currentTime=target
 if(playing&&v.paused)v.play().catch(()=>{})
 if(kind=='audio'||v.readyState<2)continue
 }
 }
 ctx.save();ctx.globalAlpha=c.opacity*fade
 let x=c.x*W,y=c.y*H,z=c.zoom,r=0,k=Math.min(1,u*5)
 switch(c.motion){
 case 'Push':z*=1+q*.22;break
 case 'Pull':z*=1.22-q*.22;break
 case 'Pop':z*=.68+.32*k+.19*Math.sin(Math.PI*k);break
 case 'Bounce':y-=Math.abs(Math.sin(u*10))*50*Math.exp(-u*2);break
 case 'Rise':y+=120*(1-k);break
 case 'Slide':x-=(1-k)*W;break
 case 'Shake':x+=9*Math.sin(u*70);y+=8*Math.cos(u*44);break
 case 'Drift':x+=(q-.5)*100;z*=1.12;break
 case 'Spin':r=(k-1)*Math.PI*2;break
 case 'Reveal':ctx.beginPath();ctx.rect(0,0,W*k,H);ctx.clip();break
 case 'Pulse':z*=1+.05*Math.sin(u*7)
 }
 ctx.translate(x,y);ctx.rotate(r);ctx.scale(z,z)
 if(kind=='text'){
 ctx.font='900 '+c.size+'px "'+c.font+'",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=c.size*.11;ctx.strokeStyle='#000b';ctx.fillStyle=c.color
 let lines=c.text.split('\n');lines.forEach((line,i)=>{let dy=(i-(lines.length-1)/2)*c.size*1.12;ctx.strokeText(line,0,dy,W*.9);ctx.fillText(line,0,dy,W*.9)})
 }else{
 let w=v.videoWidth||v.naturalWidth,h=v.videoHeight||v.naturalHeight,a=Math.max(W/w,H/h);ctx.filter=looks[c.look];if(w&&h)ctx.drawImage(v,-w*a/2,-h*a/2,w*a,h*a)
 }
 ctx.restore()
 }
 for(let [key,p] of players)if(!used.has(key)){p.v.pause();if(!clips.some(c=>c.id==key)){p.g.disconnect();players.delete(key)}}
 clock()
}
function seek(x){t=Math.max(0,Math.min(duration(),x));draw()}
let raf
function stop(){playing=false;cancelAnimationFrame(raf);for(let p of players.values())p.v.pause();$('play').textContent='▶'}
function tick(){
 if(!playing)return
 t=(performance.now()-anchor)/1000
 if(t>=duration()){t=duration();stop();if(recording)rec.stop();clock();return}
 draw();raf=requestAnimationFrame(tick)
}
function play(){if(playing)return stop();if(!duration())return toast('Add clips first');initAudio();if(t>=duration())t=0;anchor=performance.now()-t*1000;playing=true;$('play').textContent='Ⅱ';tick()}
function exportDialog(){
 if(!duration())return toast('Add clips first')
 stop();let a=modal('Export video')
 a.append(el('p',$('res').textContent+' · 30 fps target · '+fmt(duration())),el('p','Keep this tab visible until the download starts. Playback is recorded in real time. Press Escape to cancel.'))
 for(let type of ['video/mp4;codecs=avc1.420028,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus'])if(MediaRecorder.isTypeSupported(type))btn(type.includes('mp4')?'MP4 · H.264':type.includes('vp9')?'WebM · VP9':'WebM · VP8',()=>render(type),a,'blue')
}
async function render(type){
 close();initAudio();seek(0)
 let stream=canvas.captureStream(30);stream.addTrack(bus.stream.getAudioTracks()[0])
 rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:12000000})
 let parts=[],cancel=false
 recording=true;document.body.classList.add('busy')
 rec.ondataavailable=e=>parts.push(e.data)
 rec.onerror=()=>{cancel=true;toast('Recording failed')}
 rec.onstop=()=>{stop();stream.getVideoTracks()[0].stop();recording=false;document.body.classList.remove('busy');$('status').textContent='';if(cancel)return;let a=el('a');a.download='Framecut-'+Date.now()+(type.includes('mp4')?'.mp4':'.webm');a.href=URL.createObjectURL(new Blob(parts,{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
 rec.cancel=()=>{cancel=true;if(rec.state!='inactive')rec.stop();else rec.onstop()}
 await new Promise(r=>setTimeout(r,650));if(cancel)return;draw();rec.start(1000);play()
}
function remove(){if(!current())return;checkpoint();clips=clips.filter(c=>c.id!=id);changed()}
function split(){let c=current();if(!c||t<=c.at||t>=c.at+c.len)return toast('Select a clip and place the playhead inside it.')
 checkpoint();let d=t-c.at;clips.push({...c,id:uid(),at:t,len:c.len-d,start:c.start+d*c.speed});c.len=d;changed()}
$('more').onclick=()=>{
 let a=modal('Edit timeline'),c=current()
 btn('Duplicate',()=>{close();if(c)insert({...c,at:c.at+c.len})},a)
 btn('Delete',()=>{close();remove()},a)
 btn('Close video gaps',()=>{close();checkpoint();let end=0;for(let v of clips.filter(c=>c.kind=='video').sort((a,b)=>a.at-b.at)){v.at=end;end+=v.len}changed()},a)
 btn('Clear timeline',()=>{close();checkpoint();clips=[];changed()},a)
 btn('Import font',()=>$('fontfile').click(),a)
}
$('ratio').onchange=changed;$('scale').oninput=timeline;$('full').onclick=()=>canvas.requestFullscreen()
$('home').onclick=()=>{stop();seek(0)};$('play').onclick=play;$('export').onclick=exportDialog
$('undo').onclick=()=>historyMove(past,future);$('redo').onclick=()=>historyMove(future,past)
$('split').onclick=split;$('addtext').onclick=()=>insert({kind:'text',at:t,len:3,motion:'Pop'})
window.onkeydown=e=>{
 if(recording){if(e.key=='Escape')rec.cancel();return}
 if($('modal').open||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return
 if(e.code=='Space'){e.preventDefault();play()}
 if(e.key=='Delete')remove()
 if(e.key=='s')split()
 if(e.key=='ArrowRight'||e.key=='ArrowLeft'){stop();seek(t+(e.key=='ArrowRight'?1:-1)/30)}
 if((e.metaKey||e.ctrlKey)&&e.key=='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
}

$('bridge').onclick=()=>{
 let a=modal('Connect Claude Desktop')
 a.append(el('p','1. Open a dedicated folder with your source files. Use Chrome or Edge on your PC. Install Python 3.10–3.12 and enable PATH.'))
 let link=el('a','Download local tools (.zip)','blue');link.href='./Framecut-Tools.zip';link.download='Framecut-Tools.zip';a.append(link)
 a.append(el('p','2. Extract the four files directly into your media folder. Run Connect.cmd on Windows. It backs up and updates your Claude Desktop configuration. Fully quit and reopen Claude Desktop. Repeat when switching folders.'),
 el('p','3. For speech, add matching SRT files or run Transcribe.cmd once and reopen the folder. This optional utility downloads a local speech model.'),
 el('p','4. Keep this tab open. Ask Claude to use Framecut. It can read names, captions and edits, and change your timeline. Only enable frame sharing if you want selected stills sent to Claude. Requires FFmpeg on PATH.'))
 btn(frames?'Disable frame sharing':'Enable frame sharing',()=>{frames=!frames;save();close()},a)
 btn('Copy editing brief',async()=>{await navigator.clipboard.writeText('Use Framecut read_edit, then speech for each relevant take. If I enabled frame sharing, inspect frames around key actions. Find the strongest honest hook, show the result early, build a clear challenge, escalation and payoff. Remove repeats and dead air without clipping words. Cover cuts with matching B-roll, add selective punch-ins and short high-contrast captions on the spoken beats. Preserve natural sound and keep dialogue intelligible. Use only imported assets. Apply the complete timeline with edit, verify the revision and summarize your choices.');close();toast('Copied')},a)
}
setInterval(async()=>{
 if(!dir||recording||polling||loading||$('modal').open)return
 polling=true
 try{
 await queue
 let d=dir,f=await d.getFileHandle('framecut-command.json'),m=JSON.parse(await (await f.getFile()).text())
 if(d!=dir||loading)return
 await d.removeEntry('framecut-command.json')
 if(m.revision!=revision)throw Error('Stale Claude edit. Ask Claude to read again.')
 if(m.action=='export_video')return exportDialog()
 if(m.action!='edit'||!Array.isArray(m.clips)||m.clips.length>5000)throw Error('Invalid edit')
 let plan=m.clips.map(c=>normalize(c))
 checkpoint();clips=plan;t=0;if(['16:9','9:16','1:1'].includes(m.ratio))$('ratio').value=m.ratio
 changed();toast('Claude applied '+clips.length+' clips · Undo to restore')
 }catch(e){if(e.name!='NotFoundError'&&error!=e.message){error=e.message;toast(error);save()}}
 finally{polling=false}
},1200)
const font=el('input');font.id='fontfile';font.type='file';font.hidden=true;font.accept='.ttf,.woff,.woff2,.otf';document.body.append(font)
async function loadFont(f){
 let name=f.name.replace(/[^\w-]/g,'_')
 let face=await new FontFace(name,await f.arrayBuffer()).load();document.fonts.add(face);if(!catalog.font.includes(name))catalog.font.push(name)
}
font.onchange=async()=>{let f=font.files[0];if(!f)return;await loadFont(f);if(dir){try{await dir.getFileHandle(f.name)}catch(e){if(e.name=='NotFoundError')await write(dir,f.name,f)}}save();inspect();close();toast('Font added to title styles')}
for(let [title,url] of Object.entries({'Google Fonts':'fonts.google.com','Fontshare':'www.fontshare.com','The League of Moveable Type':'www.theleagueofmoveabletype.com','Pexels · Footage':'www.pexels.com/videos/','Pixabay · Video':'pixabay.com/videos/','Unsplash · Photos':'unsplash.com','Mixkit · Motion':'mixkit.co/free-stock-video/','Wikimedia Commons':'commons.wikimedia.org','LottieFiles · Animations':'lottiefiles.com/free-animations','SVG Repo':'www.svgrepo.com','Freesound · Effects':'freesound.org','Mixkit · Effects':'mixkit.co/free-sound-effects/','NASA · Images':'images.nasa.gov','YouTube · Audio Library':'studio.youtube.com','Pixabay · Music':'pixabay.com/music/','Free Music Archive':'freemusicarchive.org','Incompetech':'incompetech.com/music/royalty-free/','Musopen':'musopen.org/music/'})){
 let a=el('a',title+' ↗');a.href='https://'+url;a.target='_blank';a.rel='noopener noreferrer';$('links').append(a)
}
$('cloud').onclick=async()=>{
 let a=modal('Workspace preferences'),{url,key}=await (await fetch('./config.json')).json()
 a.append(el('p','Projects and media stay in your local folder. Only your default aspect ratio can sync.'))
 if(!url||!key){a.append(el('p','Account sync is not configured. You can use every editing tool locally.'));return}
 let email=el('input'),password=el('input'),info=el('p');email.placeholder='Email';password.placeholder='Password';password.type='password';a.append(email,password,info)
 async function auth(route,body,token){
 let r=await fetch(url+'/auth/v1/'+route,{method:token?'PUT':'POST',headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),j=await r.json();if(!r.ok)throw Error(j.msg||j.message||j.error_description);return j}
 for(let signup of [false,true])btn(signup?'Create account':'Sign in',async()=>{
 try{let res=await auth(signup?'signup':'token?grant_type=password',{email:email.value,password:password.value})
 if(!res.access_token){info.textContent='Check your email to confirm.';return}
 a.replaceChildren(el('p','Signed in as '+res.user.email))
 btn('Sync current ratio',async()=>{await auth('user',{data:{ratio:$('ratio').value}},res.access_token);close();toast('Preference saved')},a)
 if(res.user.user_metadata?.ratio)btn('Load saved ratio',()=>{$('ratio').value=res.user.user_metadata.ratio;changed();close()},a)
 }catch(e){info.textContent=e.message}
 },a)
}
library();inspect();timeline();draw()

