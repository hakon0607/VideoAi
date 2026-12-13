import {put} from '@vercel/blob'
import {createHmac,timingSafeEqual} from 'node:crypto'
const mac=v=>createHmac('sha256',process.env.BLOB_READ_WRITE_TOKEN).update('framecut/v1/'+v).digest('hex')
const number={type:'number'},string={type:'string'}
const tool={name:'send_timeline',description:'Send one complete timeline to the open Framecut project. Use the temporary ticket and source names from the latest user brief. Times in seconds. Preserve wanted tracks. Never invent sources or claim to have watched files. Returns queued, not exported.',annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},inputSchema:{type:'object',required:['ticket','ratio','clips'],properties:{ticket:string,ratio:{type:'string',enum:['16:9','9:16','1:1']},clips:{type:'array',minItems:1,maxItems:2000,items:{type:'object',required:['kind','at','len'],properties:{kind:{type:'string',enum:['video','overlay','audio','text']},...Object.fromEntries('src text color font look motion'.split(' ').map(k=>[k,string])),...Object.fromEntries('at len start speed volume zoom x y size fade opacity'.split(' ').map(k=>[k,number]))}}}}}}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Allow','POST')
 if(req.method!=='POST')return res.status(405).end()
 if(req.headers.origin&&!['https://claude.ai','https://framecut-studio-hs.vercel.app'].includes(req.headers.origin))return res.status(403).end()
 const {method,id,params}=req.body||{}
 if(id===undefined)return res.status(202).end()
 const send=result=>res.json({jsonrpc:'2.0',id,result})
 const message=(text,isError=false)=>send({content:[{type:'text',text}],isError})
 if(method==='initialize')return send({protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',serverInfo:{name:'Framecut',version:'2.0.0'},capabilities:{tools:{}}})
 if(method==='ping')return send({})
 if(method==='tools/list')return send({tools:[tool]})
 if(method!=='tools/call'||params?.name!==tool.name)return res.json({jsonrpc:'2.0',id,error:{code:-32601,message:'Unknown method'}})
 try{
 const {ticket,clips,ratio}=params.arguments
 const [nonce,expiry,signature]=String(ticket).split('.')
 if(!/^[a-f0-9]{32}$/.test(nonce)||!/^\d{13}$/.test(expiry)||Number(expiry)<Date.now()||!/^[a-f0-9]{64}$/.test(signature)||!timingSafeEqual(Buffer.from(signature),Buffer.from(mac('deliver/'+nonce+'.'+expiry))))return message('Invalid or expired ticket. Ask for a new Framecut brief.',true)
 if(!Array.isArray(clips)||!clips.length||clips.length>2000||!['16:9','9:16','1:1'].includes(ratio))return message('Invalid timeline.',true)
 const props=tool.inputSchema.properties.clips.items.properties
 for(const c of clips){
 if(!c||!props.kind.enum.includes(c.kind)||!(c.at>=0)||!(c.len>0)||!(c.kind==='text'?c.text:c.src)||Object.entries(c).some(([k,v])=>!Object.hasOwn(props,k)||typeof v!==props[k].type||typeof v==='string'&&v.length>1500))return message('Invalid clip. Use only the tool schema.',true)
 }
 const data=JSON.stringify({clips,ratio})
 if(data.length>600000)return message('Shorten the edit.',true)
 await put('inbox/'+nonce+'.json',data,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json'})
 return message('Queued. Return to the Framecut tab to receive the edit. Use a new brief for further edits.')
 }catch{return message('Unable to queue. The ticket may already be used. Provide timeline JSON for manual paste instead.',true)}
}
