import {get,put,list,del} from '@vercel/blob'
import {randomBytes,scrypt,createHmac,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
const mac=value=>createHmac('sha256',process.env.BLOB_READ_WRITE_TOKEN).update('framecut/v1/'+value).digest('hex')
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const read=async path=>{
 const r=await get(path,{access:'private',useCache:false})
 return r?await new Response(r.stream).json():null
}
const opts={access:'private',addRandomSuffix:false,contentType:'application/json'}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(error,n=400)=>res.status(n).json({error})
 if(req.method!=='POST'||req.headers['x-framecut']!=='1'||req.headers.origin!=='https://'+req.headers.host)return fail('Open the secure Framecut site.',403)
 try{
 const {action,user,password,project,id}=req.body||{}
 const cookie=(req.headers.cookie||'').match(/(?:^|; *)__Host-framecut=([a-z0-9_.-]+)/)?.[1]||''
 let [account,until,sig]=cookie.split('.')
 if(!sig||!(Number(until)>Date.now())||!equal(sig,mac(account+'.'+until)))account=''
 const session=(v,age)=>res.setHeader('Set-Cookie','__Host-framecut='+v+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Strict')
 if(action==='logout'){session('',0);return res.json({})}
 if(action==='session')return res.json({account})
 if(action==='login'||action==='signup'){
 if(typeof user!=='string'||!/^[a-z0-9_-]{3,32}$/.test(user)||typeof password!=='string'||password.length<10||password.length>160)return fail('Use a 3–32 character username and a password of 10–160 characters.')
 const path='accounts/'+user+'.json',record=await read(path)
 const salt=record?.salt||randomBytes(24).toString('hex')
 const hash=(await promisify(scrypt)(password,salt,64,{N:32768,maxmem:67108864})).toString('hex')
 if(action==='signup'){
 if(record)return fail('Username unavailable.')
 await put(path,JSON.stringify({salt,hash}),{...opts,allowOverwrite:false})
 }else if(!record||!equal(record.hash,hash))return fail('Check your username and password.',401)
 const token=user+'.'+(Date.now()+2592000000)
 session(token+'.'+mac(token),2592000)
 return res.json({account:user})
 }
 if(!account||account!==user)return fail('Sign in again to access this workspace.',401)
 if(action==='liveRead'||action==='liveStop'){
 const [nonce,expiry,sig]=String(req.body.receipt).split('.')
 if(!/^[a-f0-9]{32}$/.test(nonce)||!/^\d{13}$/.test(expiry)||!sig||!equal(sig,mac('watch/'+account+'/'+nonce+'.'+expiry)))return fail('Invalid session.',403)
 const path='cad-live/'+nonce+'.json'
 if(action==='liveStop'){await del(path);return res.json({ok:true})}
 if(Number(expiry)<Date.now())return fail('Session expired.',410)
 const opt={access:'private',useCache:false}
 if(typeof req.body.etag==='string'&&req.body.etag)opt.ifNoneMatch=req.body.etag
 const r=await get(path,opt)
 if(!r)return fail('Session closed.',410)
 if(r.statusCode===304)return res.json({same:true})
 const state=await new Response(r.stream).json()
 const offset=Math.max(0,Number(req.body.offset)||0)
 return res.json({etag:r.blob.etag,events:state.events.slice(offset),done:state.done})
 }
 if(action==='liveStart'||action==='cadInvite' || action==='cadSave' || action==='cadList' || action==='cadLoad'){
 const prefix='forma/'+account+'/'
 if(action==='cadList'){
 let cursor,projects=[]
 do{
 const batch=await list({prefix,cursor,limit:500})
 for(const b of batch.blobs){
 const [key,title]=b.pathname.slice(prefix.length).split('.')
 projects.push({id:key,name:Buffer.from(title,'base64url').toString(),updated:+new Date(b.uploadedAt)})
 }
 cursor=batch.hasMore?batch.cursor:undefined
 }while(cursor)
 return res.json({projects})
 }
 if(!/^[a-f0-9-]{36}$/.test(id)||typeof req.body.name!=='string'||!req.body.name||req.body.name.length>100)return fail('Invalid design.')
 const path=prefix+id+'.'+Buffer.from(req.body.name).toString('base64url')+'.json'
 if(action==='liveStart'){
 if(!Array.isArray(project?.parts)||project.parts.length>150||JSON.stringify(project).length>250000)return fail('Invalid model.')
 const nonce=randomBytes(16).toString('hex'),expiry=Date.now()+1800000,base=nonce+'.'+expiry
 await put('cad-live/'+nonce+'.json',JSON.stringify({parts:project.parts,events:[],done:false}),{...opts,allowOverwrite:false})
 return res.json({ticket:base+'.'+mac('live/'+base),receipt:base+'.'+mac('watch/'+account+'/'+base),expiry})
 }
 if(action==='cadLoad')return res.json({project:await read(path)})
 if(!Array.isArray(project?.parts)||project.parts.length>150||JSON.stringify(project).length>250000)return fail('Invalid design or project too large.')
 await put(path,JSON.stringify({parts:project.parts,id,name:req.body.name}),{...opts,allowOverwrite:true})
 if(action==='cadSave')return res.json({ok:true})
 const nonce=randomBytes(16).toString('hex'),expiry=Date.now()+1800000,base=nonce+'.'+expiry
 const ref=Buffer.from(path).toString('base64url')
 return res.json({ticket:base+'.'+ref+'.'+mac('cad/'+base+'.'+ref),receipt:base+'.'+mac('receive/'+account+'/'+base),expiry})
 }
 if(action==='invite'){
 const nonce=randomBytes(16).toString('hex'),expiry=Date.now()+1800000,base=nonce+'.'+expiry
 return res.json({ticket:base+'.'+mac('deliver/'+base),receipt:base+'.'+mac('receive/'+account+'/'+base),expiry})
 }
 if(action==='receive'||action==='ack'){
 const [nonce,expiry,sig]=String(req.body.receipt).split('.')
 if(!/^[a-f0-9]{32}$/.test(nonce)||!/^\d{13}$/.test(expiry)||Number(expiry)<Date.now()||!sig||!equal(sig,mac('receive/'+account+'/'+nonce+'.'+expiry)))return fail('Expired connection.')
 const path='inbox/'+nonce+'.json'
 if(action==='ack'){await del(path);return res.json({ok:true})}
 return res.json({edit:await read(path)})
 }
 const prefix='edits/'+account+'/'
 if(action==='list'){
 let cursor,projects=[]
 do{
 const page=await list({prefix,cursor,limit:500})
 for(let b of page.blobs){
 const [key,title]=b.pathname.slice(prefix.length).split('.')
 projects.push({id:key,name:Buffer.from(title,'base64url').toString(),updated:+new Date(b.uploadedAt)})
 }
 cursor=page.hasMore?page.cursor:undefined
 }while(cursor)
 return res.json({projects})
 }
 if(!/^[a-f0-9-]{36}$/.test(id)||typeof req.body.name!=='string'||!req.body.name||req.body.name.length>255)return fail('Invalid project.')
 const path=prefix+id+'.'+Buffer.from(req.body.name).toString('base64url')+'.json'
 if(action==='load')return res.json({project:await read(path)})
 if(action!=='save'||!Array.isArray(project?.clips)||project.clips.length>5000||!['16:9','9:16','1:1'].includes(project.ratio))return fail('Invalid timeline.')
 const clips=project.clips.map(c=>Object.fromEntries(['id','kind','at','len','src','start','speed','volume','zoom','x','y','size','fade','opacity','text','color','font','look','motion'].filter(k=>typeof c[k]==='number'||typeof c[k]==='string').map(k=>[k,c[k]])))
 const json=JSON.stringify({projectId:id,clips,ratio:project.ratio,edited:Date.now()})
 if(Buffer.byteLength(json)>2000000)return fail('Backup exceeds 2 MB. Local save only.')
 await put(path,json,{...opts,allowOverwrite:true})
 return res.json({ok:true})
 }catch(e){return fail('Cloud unavailable. Please retry in a moment.',503)}
}
