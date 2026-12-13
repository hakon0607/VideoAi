let projectId,owner='',backupQueue=Promise.resolve(),backupTimer,pending
const database=new Promise((resolve,reject)=>{
 let r=indexedDB.open('FramecutDirectory',1)
 r.onupgradeneeded=()=>r.result.createObjectStore('projects',{keyPath:'key'})
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
})
async function local(method,arg){
 let db=await database
 return new Promise((resolve,reject)=>{
 let store=db.transaction('projects',method==='put'?'readwrite':'readonly').objectStore('projects')
 let r=arg?store[method](arg):store[method]()
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
 })
}
async function api(action,params={}){
 let r=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json','X-Framecut':'1'},body:JSON.stringify({action,user:owner,...params}),signal:AbortSignal.timeout(20000)})
 let j=await r.json().catch(()=>({error:'Account service unavailable. Try again later.'}))
 if(j.error||!r.ok)throw Error(j.error||'Account unavailable.')
 return j
}
function flush(){
 clearTimeout(backupTimer)
 if(pending){
 let job=pending;pending=null
 backupQueue=backupQueue.then(async()=>{
 try{
 await api('save',job)
 if(projectId===job.id&&!pending)$('status').textContent='Cloud backup saved'
 }catch(e){$('status').textContent='Backup failed · '+e.message;toast('Cloud backup failed. Reopen your local folder to retry.')}
 })
 }
 return backupQueue
}
function rememberProject(d,key,project){
 const item={owner,key:owner+'/'+key,id:key,name:d.name,updated:Date.now(),handle:d}
 local('put',item).catch(()=>toast('Folder shortcut unavailable. Open the folder manually.'))
 if(!owner)return
 if(pending&&pending.id!==key)flush()
 pending={id:key,user:owner,name:d.name,project}
 $('status').textContent='Backing up…'
 clearTimeout(backupTimer);backupTimer=setTimeout(flush,1800)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
window.addEventListener('beforeunload',e=>{if(pending||$('state').textContent==='Saving…'){flush();e.preventDefault();e.returnValue=''}})
function showEditor(){$('workspace').hidden=$('welcome').hidden=true;requestAnimationFrame(timeline)}
function auth(signup){
 let a=modal(signup?'Create account':'Sign in'),form=el('form'),u=el('input'),p=el('input'),msg=el('p')
 u.placeholder='Username';u.autocomplete='username';u.required=true;u.pattern='[a-zA-Z0-9_\\-]{3,32}';u.title='3–32 letters, numbers, underscores or hyphens'
 p.type='password';p.placeholder='Password · 10+ characters';p.minLength=10;p.maxLength=160;p.required=true;p.autocomplete=signup?'new-password':'current-password'
 form.append(u,p,msg);a.append(el('p',signup?'Save your password. There is no email recovery. Your account stores timeline edits, text and file names. Media stays local.':'Continue to your projects.'),form)
 let submit=btn(signup?'Create account':'Sign in',null,form,'blue')
 btn(signup?'Sign in instead':'Create account',()=>auth(!signup),a)
 form.onsubmit=async e=>{
 e.preventDefault();submit.disabled=true;msg.textContent='Please wait…'
 try{
 let j=await api(signup?'signup':'login',{user:u.value.toLowerCase(),password:p.value})
 owner=j.account;p.value='';close();await board()
 }catch(e){msg.textContent=e.message}finally{submit.disabled=false}
 }
 u.focus()
}
async function resume(item,restore){
 try{
 let handle=item.handle
 if(handle&&await handle.requestPermission({mode:'readwrite'})!=='granted')handle=null
 if(!handle){
 if(!window.showDirectoryPicker)throw Error('Use Chrome or Edge on desktop to reopen a local folder.')
 handle=await showDirectoryPicker({mode:'readwrite'})
 }
 let backup
 if(restore){
 backup=(await api('load',{id:item.id,name:item.name})).project
 if(!backup)throw Error('Backup unavailable. Reopen your local folder.')
 }
 await openFolder(handle,backup)
 }catch(e){if(e.name!=='AbortError')toast(e.message+' Try Open folder.')}
}
async function board(){
 stop();$('welcome').hidden=true;$('workspace').hidden=false
 $('identity').textContent=owner||'Guest';$('leave').textContent=owner?'Sign out':'Sign in'
 let cards=$('cards'),hint=$('hint');cards.replaceChildren();hint.textContent='Loading projects…'
 await Promise.all([flush(),queue])
 dir=null;projectId=null;clearPlayers();clips=[];past.length=future.length=0;speech={};frames=false
 for(let m of media.values())URL.revokeObjectURL(m.url)
 media.clear();$('status').textContent='';library();inspect();seek(0);resize();timeline()
 let account=owner,failed=false
 let [items,remote]=await Promise.all([local('getAll').catch(()=>[]),account?api('list').catch(()=>{failed=true;return {projects:[]}}):{projects:[]}])
 if(owner!==account||$('workspace').hidden)return
 let map=new Map(items.filter(x=>x.owner===account).map(x=>[x.id,x]))
 for(let r of remote.projects){let l=map.get(r.id);map.set(r.id,{...l,...r,cloud:true,updated:Math.max(l?.updated||0,r.updated)})}
 hint.textContent=failed?'Cloud unavailable. Showing local projects only.':account?'Open a folder to save a project. Restore a backup by choosing the matching media folder. Video and audio stay on your device.':'Guest projects are remembered in this browser. To back one up, sign in and open its folder.'
 if(!map.size)cards.append(el('p','No projects yet. Choose a folder with your footage to start.'))
 for(let x of [...map.values()].sort((a,b)=>b.updated-a.updated)){
 let card=el('section')
 card.append(el('b',x.name),el('p',(x.cloud?'Cloud backup':'Local folder')+' · '+new Date(x.updated).toLocaleString('en-GB')))
 if(x.handle)btn('Open local',()=>resume(x,false),card,'ink')
 if(x.cloud)btn('Restore backup',()=>resume(x,true),card)
 cards.append(card)
 }
}
$('launch').onclick=$('try').onclick=()=>{if(owner)return board();showEditor()}
$('join').onclick=()=>auth(true);$('signin').onclick=()=>owner?board():auth(false)
$('cloud').onclick=board;$('openProject').onclick=()=>openFolder()
$('leave').onclick=async()=>{
 if(!owner)return auth(false)
 try{await flush();await api('logout');location.reload()}catch(e){toast(e.message)}
}
const sessionReady=api('session').then(j=>{
 owner=j.account||''
 if(owner){$('signin').textContent='My projects';$('join').hidden=true;$('launch').textContent='Open workspace →';$('try').textContent='Open studio'}
}).catch(()=>{})
