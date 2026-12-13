import {STLLoader} from 'three/addons/loaders/STLLoader.js'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {TransformControls} from 'three/addons/controls/TransformControls.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {STLExporter} from 'three/addons/exporters/STLExporter.js'
import {OBJExporter} from 'three/addons/exporters/OBJExporter.js'
import cad from '@jscad/modeling'
const $=s=>document.getElementById(s),uuid=()=>crypto.randomUUID(),clone=structuredClone
function el(tag,text='',cls=''){let n=document.createElement(tag);n.textContent=text;n.className=cls;return n}
function button(parent,label,fn,cls=''){let b=el('button',label,cls);b.onclick=fn;parent.append(b);return b}
function dialog(label){let a=document.querySelector('article');a.replaceChildren(el('h2',label));$('modal').showModal();return a}
function input(a,value,placeholder=''){let i=el('input');i.value=value;i.placeholder=placeholder;a.append(i);return i}
let nt
function notify(s){if($('modal').open){let a=document.querySelector('article');a.querySelector('.error')?.remove();a.append(el('p',s,'error'));return}
 $('notice').textContent=s;$('notice').hidden=false;clearTimeout(nt);nt=setTimeout(()=>$('notice').hidden=true,4200)}
window.onunhandledrejection=e=>notify(e.reason.message||String(e.reason))
const close=()=>$('modal').close()
$('dismiss').onclick=close
const orange='#fa6926',white='#e2e5ea',ink='#323842',steel='#a9afbb'
function part(type,name,w=24,d=24,h=20,x=0,y=0,z=h/2,color=orange,radius=0,cut=false){return {type,name,w,d,h,x,y,z,color,radius,cut,hidden:false,rx:0,ry:0,rz:0}}
const box=(...a)=>part('box',...a),cyl=(name,d,h,x,y,z,color,cut=false)=>part('cylinder',name,d,d,h,x,y,z,color,0,cut)
function example(){
 const a=[box('Base shell',92,62,24,0,0,12,white,4),box('Inner cavity',86,56,26,0,0,16,ink,2,true),box('Cable port',18,12,9,-15,-30,12,ink,1,true)]
 for(let x of [-38,38])for(let y of [-23,23])a.push(cyl('Boss',8,19,x,y,12,white),cyl('Pilot hole',3.2,20,x,y,14,ink,true))
 a.push(box('Floating cover',92,62,6,0,0,41,orange,2))
 for(let i=-4;i<=4;i++)a.push(box('Air vent '+(i+5),3,30,12,i*6,0,41,ink,1.3,true))
 for(let x of [-38,38])for(let y of [-23,23])a.push(cyl('Clearance',3.5,10,x,y,41,ink,true),cyl('Counterbore',6.8,4,x,y,44,ink,true))
 return a
}
function valid(parts){
 if(!Array.isArray(parts)||parts.length>150)throw Error('Use up to 150 features.')
 return parts.map((v,i)=>{
 if(!['box','cylinder','sphere','sketch','revolve','mesh'].includes(v.type))throw Error('Unknown feature type.')
 const p=part(v.type,String(v.name||'Part '+(i+1)).slice(0,65))
 for(let k of ['x','y','z','w','d','h','rx','ry','rz','radius']){
 let n=v[k]??p[k];if(!Number.isFinite(n)||Math.abs(n)>10000||(['w','d','h'].includes(k)&&n<0.05))throw Error('Use positive dimensions and finite coordinates.')
 p[k]=n}
 p.color=/^#[a-f0-9]{6}$/i.test(v.color)?v.color:orange;p.hidden=!!v.hidden;p.cut=!!v.cut
 if(p.type==='mesh'){
 if(typeof v.stl!=='string'||v.stl.length>24000000)throw Error('Missing or oversized mesh.')
 p.stl=v.stl;p.cut=false
 }
 if(['sketch','revolve'].includes(p.type)){
 if(!Array.isArray(v.points)||v.points.length<3||v.points.length>80||!v.points.every(a=>Array.isArray(a)&&a.length===2&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<10000)))throw Error('Use 3–80 [x,y] profile points.')
 p.points=clone(v.points)
 }
 return p})
}
const {primitives:P,transforms:X,extrusions:E,booleans:B,geometries:G,modifiers:M}=cad
const radians=a=>a*Math.PI/180
function solid(p){
 let s,size=[p.w,p.d,p.h],r=Math.min(p.radius,Math.min(...size)*.49)
 if(p.type==='box')s=r>0?P.roundedCuboid({size,roundRadius:r,segments:16}):P.cuboid({size})
 if(p.type==='cylinder')s=P.cylinder({radius:p.w/2,height:p.h,segments:64})
 if(p.type==='sphere')s=P.sphere({radius:p.w/2,segments:36})
 if(p.points){
 let pts=p.points,area=pts.reduce((a,[x,y],i)=>a+x*pts[(i+1)%pts.length][1]-y*pts[(i+1)%pts.length][0],0)
 if(Math.abs(area)<.01)throw Error('Sketch has zero area.')
 let shape=P.polygon({points:area<0?[...pts].reverse():pts})
 if(p.type==='revolve'){if(pts.some(([x])=>x<0))throw Error('Revolve needs nonnegative radii.');s=E.extrudeRotate({segments:48},shape)}
 else s=X.translateZ(-p.h/2,E.extrudeLinear({height:p.h},shape))
 }
 return X.translate([p.x,p.y,p.z],X.rotate([p.rx,p.ry,p.rz].map(radians),s))
}
function geometry(s){
 let mesh=new T.BufferGeometry(),verts=[]
 for(const poly of G.geom3.toPolygons(M.generalize({snap:true,triangulate:true},s))){
 let v=poly.vertices
 for(let i=1;i<v.length-1;i++)verts.push(...v[0],...v[i],...v[i+1])
 }
 mesh.setAttribute('position',new T.Float32BufferAttribute(verts,3));mesh.computeVertexNormals();return mesh
}
let parts=example(),selected=-1,home=true,mode='translate',wire=false,design={id:uuid(),name:'Vented enclosure'},history=[],redo=[],revision=uuid(),owner='',waiting
const view=$('view'),scene=new T.Scene(),camera=new T.OrthographicCamera(-100,100,100,-100,.01,200000),renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
renderer.setPixelRatio(Math.min(2,devicePixelRatio));view.append(renderer.domElement)
camera.up.set(0,0,1)
const orbit=new OrbitControls(camera,renderer.domElement),gizmo=new TransformControls(camera,renderer.domElement),pivot=new T.Object3D(),objects=new T.Group(),grid=new T.GridHelper(1000,100,0xb2bac4,0xdde0e7)
grid.rotation.x=Math.PI/2;grid.position.z=-.05;gizmo.setSize(.74)
scene.add(objects,grid,pivot,gizmo.getHelper(),new T.HemisphereLight(0xffffff,0xc2c9de,1.8))
for(const [x,y,z,power] of [[-40,-90,140,2.1],[60,70,50,1.1]]){let l=new T.DirectionalLight(0xffffff,power);l.position.set(x,y,z);scene.add(l)}
let span=130,solids=[],ghost
function draw(){renderer.render(scene,camera)}
function size(){
 let w=view.clientWidth||1,h=view.clientHeight||1,k=w/h
 renderer.setSize(w,h);let s=span/Math.min(1,k)/2
 Object.assign(camera,{left:-s*k,right:s*k,top:s,bottom:-s});camera.updateProjectionMatrix();draw()
}
new ResizeObserver(size).observe(view)
orbit.addEventListener('change',draw);gizmo.addEventListener('change',draw)
function fit(v=[1,-1.5,1.14]){
 let b=new T.Box3().setFromObject(objects),center=b.getCenter(new T.Vector3())
 span=Math.max(25,b.getSize(new T.Vector3()).length()*(home?1.13:1.32))
 orbit.target.copy(center);camera.position.copy(center).add(new T.Vector3(...v).normalize().multiplyScalar(40000));camera.zoom=1;orbit.update();size()
}
function clear(group){for(let m of [...group.children]){m.geometry.dispose();m.material.dispose();group.remove(m)}}
function meshGeo(p){
 const bytes=Uint8Array.from(atob(p.stl),c=>c.charCodeAt(0))
 const v=new DataView(bytes.buffer)
 if(bytes.length<134||84+50*v.getUint32(80,true)!==bytes.length)throw Error('Use a binary STL.')
 const g=new STLLoader().parse(bytes.buffer)
 g.center();g.computeVertexNormals()
 g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(radians(p.rx),radians(p.ry),radians(p.rz),'ZYX')))
 g.translate(p.x,p.y,p.z);return g
}
function bodyGeometry(o){return o.mesh?meshGeo(parts[o.i]):geometry(o.s)}
function build(){
 let list=[]
 parts.forEach((p,i)=>{
 if(p.hidden)return
 if(p.type==='mesh'){list.push({mesh:true,i});return}
 let s=solid(p)
 if(!p.cut)list.push({s,i})
 else{
 let [a,b]=cad.measurements.measureBoundingBox(s)
 for(let o of list){
 if(o.mesh)continue
 let [c,d]=cad.measurements.measureBoundingBox(o.s)
 if(a.every((x,j)=>x<d[j]&&b[j]>c[j]))o.s=B.subtract(o.s,s)
 }
 }
 })
 let meshes=[]
 for(let o of list){
 if(!o.mesh&&!G.geom3.toPolygons(o.s).length)continue
 let p=parts[o.i],mesh=new T.Mesh(bodyGeometry(o),new T.MeshStandardMaterial({color:p.color,roughness:.55,metalness:.12,wireframe:wire,side:T.DoubleSide}))
 mesh.userData.index=o.i;meshes.push(mesh)
 }
 clear(objects);if(meshes.length)objects.add(...meshes);solids=list.filter(o=>o.mesh||G.geom3.toPolygons(o.s).length)
 grid.visible=!home;refresh()
}
function refresh(){
 gizmo.detach()
 if(ghost){scene.remove(ghost);ghost.geometry.dispose();ghost.material.dispose();ghost=null}
 let p=parts[selected]
 for(let m of objects.children)m.material.emissive.set(m.userData.index===selected?0x251509:0)
 if(!home&&p&&!p.hidden){
 pivot.position.set(p.x,p.y,p.z);pivot.rotation.set(...[p.rx,p.ry,p.rz].map(radians),'ZYX')
 if(p.cut){ghost=new T.Mesh(geometry(solid(p)),new T.MeshBasicMaterial({color:0xea4422,opacity:.35,transparent:true,depthTest:false}));scene.add(ghost)}
 if(mode){gizmo.setMode(mode);gizmo.attach(pivot)}
 }
 ui();draw()
}
let dragging=false,down
gizmo.addEventListener('dragging-changed',e=>{
 orbit.enabled=!e.value;dragging=true
 if(!e.value){
 let p=parts[selected];if(!p)return
 change(a=>{let v=a[selected];['x','y','z'].forEach(k=>{v[k]=+pivot.position[k].toFixed(3);v['r'+k]=+(pivot.rotation[k]*180/Math.PI).toFixed(2)})})
 }
})
renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];dragging=!!gizmo.dragging})
renderer.domElement.addEventListener('pointerup',e=>{
 if(waiting||home||dragging||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return
 let r=view.getBoundingClientRect(),ray=new T.Raycaster()
 ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera)
 selected=ray.intersectObjects(objects.children)[0]?.object.userData.index??-1;refresh()
})
async function api(action,params={}){
 let r=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json','X-Framecut':'1'},body:JSON.stringify({action,user:owner,...params})})
 let j=await r.json();if(!r.ok)throw Error(j.error||'Account unavailable');return j
}
let saves=Promise.resolve(),timer,job
function flush(){
 clearTimeout(timer)
 if(job){
 let s=job;job=null
 saves=saves.then(()=>api('cadSave',s)).then(()=>{if(design.id===s.id&&!job)$('saved').textContent='Cloud saved'}).catch(()=>{$('saved').textContent='Cloud save failed'})
 }
 return saves
}
function save(){
 revision=uuid();if(home)return
 let doc={...design,parts,updated:Date.now()}
 try{localStorage.setItem('forma/'+owner+'/'+design.id,JSON.stringify(doc));$('saved').textContent='Saved locally'}catch{$('saved').textContent='Local save failed'}
 if(parts.some(p=>p.type==='mesh')){if($('saved').textContent==='Local save failed')notify('Export Forma JSON to keep this large model.');return}
 if(owner){if(job&&job.id!==design.id)flush();job={user:owner,...design,project:{parts:clone(parts)}};timer=setTimeout(flush,1200)}
}
document.onvisibilitychange=()=>{if(document.hidden)flush();else check()}
function change(fn,index=selected){
 let old=parts,n=selected
 try{
 let next=clone(parts);fn(next);parts=valid(next);selected=index;build()
 history.push(old);if(history.length>60)history.shift();redo=[];save()
 }catch(e){parts=old;selected=n;build();notify(e.message)}
}
function step(from,to){if(!from.length)return;to.push(parts);parts=from.pop();selected=-1;build();save()}
function launch(doc,persist=true){
 let old=parts,prev=design
 try{
 parts=valid(doc.parts);selected=-1;design={name:doc.name,id:doc.id};home=false;document.body.classList.remove('home')
 build();history=[];redo=[];close();fit();revision=uuid();waiting=null;$('ai').textContent='✳ Connect AI'
 if(persist)save();else $('saved').textContent='Opened'
 }catch(e){parts=old;design=prev;build();notify(e.message)}
}
function create(a=[],name='Untitled design'){
 let m=dialog('New design'),i=input(m,name)
 i.maxLength=90;i.select()
 let go=()=>launch({id:uuid(),name:i.value.trim()||name,parts:a})
 button(m,'Create design',go,'dark');i.onkeydown=e=>{if(e.key==='Enter')go()}
}
$('start').onclick=$('new').onclick=()=>create()
$('sample').onclick=()=>create(example(),'Vented enclosure')
$('logo').onclick=async()=>{await flush();location.reload()}
$('undo').onclick=()=>step(history,redo);$('redo').onclick=()=>step(redo,history)
$('top').onclick=()=>fit([0,-.000001,1]);$('front').onclick=()=>fit([0,-1,0]);$('side').onclick=()=>fit([1,0,0])
$('iso').onclick=()=>fit();$('fit').onclick=()=>fit(camera.position.clone().sub(orbit.target).toArray())
$('wire').onclick=()=>{wire=!wire;objects.children.forEach(m=>m.material.wireframe=wire);refresh()}
for(let [id,v] of [['rotate','rotate'],['move','translate']])$(id).onclick=()=>{mode=mode===v?'':v;refresh()}
function insert(...items){close();change(a=>a.push(...items),parts.length);fit()}
function remove(){if(parts[selected])change(a=>a.splice(selected,1),-1)}
function ui(){
 $('title').textContent=design.name
 for(let [k,v] of [['move',mode==='translate'],['rotate',mode==='rotate'],['wire',wire]])$(k).classList.toggle('active',v)
 let tree=$('tree'),a=$('inspector'),p=parts[selected]
 tree.replaceChildren();a.replaceChildren()
 parts.forEach((v,i)=>{
 let b=button(tree,(v.hidden?'Hidden · ':v.cut?'− ':'')+v.name,()=>{selected=i;refresh()},selected===i?'active':'')
 let sw=el('i');sw.style.background=v.cut?'#e25340':v.color;b.prepend(sw)
 })
 if(!parts.length)tree.append(el('p','Start with a solid, sketch or component.'))
 let dims=new T.Box3().setFromObject(objects).getSize(new T.Vector3())
 $('measure').textContent='Bounds · mm '+dims.toArray().map(n=>+n.toFixed(2)).join(' × ')
 $('count').textContent=parts.length+' features'
 if(!p){
 a.append(el('b','Properties'),el('p','Select a feature to edit its dimensions. Select a cutter in the model tree to reveal its shape.'))
 button(a,'Add solid',()=>$('add').click(),'dark');button(a,'Import design',importDoc);return
 }
 a.append(el('b',p.type.toUpperCase()+' · MM'))
 function field(k,name,type='number'){
 let l=el('label',name),i=el('input');i.type=type
 if(type==='number')i.step='0.1'
 i.value=p[k];i.onchange=()=>change(arr=>arr[selected][k]=type==='number'?+i.value:i.value);l.append(i);a.append(l)
 }
 field('name','Name','text');field('color','Finish','color')
 if(p.type!=='mesh')button(a,p.cut?'− Cut':'＋ Solid',()=>change(a=>a[selected].cut=!p.cut),'dark')
 button(a,p.hidden?'Show':'Hide',()=>change(a=>a[selected].hidden=!p.hidden))
 if(p.cut)a.append(el('p','Subtracts from preceding visible solids.'))
 a.append(el('h4','Dimensions'))
 if(p.type==='box'){field('w','Width');field('d','Depth');field('radius','Round')}
 if(['sphere','cylinder'].includes(p.type))field('w','Diameter')
 if(p.type==='mesh')a.append(el('p',[p.w,p.d,p.h].join(' × ')+' mm · Local STL mesh. Rigid transforms only. Cuts apply to parametric bodies.'))
 if(!['sphere','revolve','mesh'].includes(p.type))field('h','Height')
 if(p.points)button(a,'Edit profile',()=>profile(p))
 a.append(el('h4','Position & rotation'))
 for(let k of ['x','y','z','rx','ry','rz'])field(k,k.toUpperCase()+(k.length>1?' °':''))
 button(a,'Duplicate',()=>insert({...p,x:p.x+p.w+3}))
 button(a,'Delete',remove)
 button(a,'Earlier',()=>{if(selected>0)change(a=>a.splice(selected-1,0,...a.splice(selected,1)),selected-1)})
 button(a,'Later',()=>{if(selected<parts.length-1)change(a=>a.splice(selected+1,0,...a.splice(selected,1)),selected+1)})
 button(a,'Array',()=>{
 let m=dialog('Linear array'),count=input(m,'3'),offset=input(m,'10, 0, 0')
 m.prepend(el('p','Copy count and X, Y, Z step in mm'))
 button(m,'Add copies',()=>{let [x,y,z]=offset.value.split(',').map(Number);insert(...Array.from({length:Math.min(60,Math.max(1,+count.value))},(_,i)=>({...p,x:p.x+x*(i+1),y:p.y+y*(i+1),z:p.z+z*(i+1)})))},'dark')
 })
}
$('add').onclick=()=>{
 let m=dialog('Add feature')
 for(let [label,v] of [['Box',box('Box')],['Cylinder',cyl('Cylinder',20,25,0,0,12.5,steel)],['Sphere',part('sphere','Sphere',25,25,25)],['Through hole',cyl('Hole',4,100,0,0,20,ink,true)],['Pocket',box('Pocket',16,16,15,0,0,18,ink,0,true)]])button(m,label,()=>insert(v),'wide')
 button(m,'Import Forma JSON',importDoc,'wide')
}
function profile(p){
 let m=dialog('Sketch profile'),c=el('canvas');c.width=400;c.height=300
 m.append(el('p','Click to outline a polygon. Grid 5 mm, snap 1 mm. For revolve, draw right of the center axis. Edit the coordinates below for exact values.'),c)
 let ctx=c.getContext('2d'),pts=clone(p?.points||[]),area=el('textarea');m.append(area)
 function paint(){
 ctx.clearRect(0,0,400,300)
 for(let j=0;j<=400;j+=20){ctx.fillStyle=j===200?'#768397':'#e3e7ea';ctx.fillRect(j,0,1,300)}
 for(let j=10;j<300;j+=20){ctx.fillStyle=j===150?'#768397':'#e3e7ea';ctx.fillRect(0,j,400,1)}
 ctx.beginPath();for(let [x,y] of pts)ctx.lineTo(200+x*4,150-y*4);ctx.closePath();ctx.fillStyle='#fc652844';ctx.fill();ctx.strokeStyle=orange;ctx.stroke();area.value=JSON.stringify(pts)
 }
 c.onclick=e=>{let r=c.getBoundingClientRect();pts.push([Math.round(((e.clientX-r.left)/r.width-.5)*100),Math.round((.5-(e.clientY-r.top)/r.height)*75)]);paint()}
 button(m,'Undo point',()=>{pts.pop();paint()})
 for(let [label,type] of [['Extrude','sketch'],['Revolve','revolve']])button(m,label,()=>{
 try{let v={...(p||part(type,label,20,20,10,0,0,5)),type,points:JSON.parse(area.value)}
 valid([v]);solid(v);close();if(p)change(a=>a[selected]=v);else insert(v)}catch(e){notify(e.message)}
 },'dark')
 paint()
}
$('sketch').onclick=()=>profile()
$('library').onclick=()=>{
 let m=dialog('Components');m.append(el('p','Approximate reference geometry for layout. Verify dimensions against your actual hardware before printing.'))
 for(let [name,w,d,h] of [['ESP32-C3 Super Mini',18,22.5,4],['Arduino Uno',68.6,53.4,15],['Raspberry Pi 4',85,56,17],['SG90 body',23,12.2,23]])button(m,name,()=>insert(box(name,w,d,h,0,0,h/2,'#207669',.6)),'wide')
 button(m,'NEMA 17 · 42 mm',()=>insert(box('Motor',42,42,40,0,0,20,ink,2),cyl('Pilot',22,2,0,0,41,steel),cyl('Shaft',5,22,0,0,53,steel)),'wide')
 button(m,'608 bearing',()=>insert(cyl('608',22,7,0,0,3.5,steel),cyl('Bore',8,9,0,0,3.5,ink,true)),'wide')
 for(let d of [2,3,4,5,6,8])button(m,'M'+d,()=>insert(cyl('M'+d+' shank',d,16,0,0,8,steel),cyl('Head',d*1.8,d,0,0,16+d/2,ink)))
}
function download(content,ext){
 let a=el('a');a.download=design.name+'.'+ext;a.href=URL.createObjectURL(new Blob([content]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function importDoc(){
 let i=el('input');i.type='file';i.accept='.json,.stl';i.multiple=true;i.onchange=async()=>{
 if(i.files[0].name.toLowerCase().endsWith('.stl')){
 let arr=[],x=0,y=0,row=0
 for(let f of i.files){
 let buffer=await f.arrayBuffer()
 if(buffer.byteLength<134||buffer.byteLength>18000000||84+50*new DataView(buffer).getUint32(80,true)!==buffer.byteLength)throw Error('Use binary STL files up to 18 MB each.')
 let bytes=new Uint8Array(buffer),text=''
 for(let j=0;j<bytes.length;j+=16384)text+=String.fromCharCode(...bytes.subarray(j,j+16384))
 let g=new STLLoader().parse(buffer);g.computeBoundingBox();let {x:w,y:d,z:h}=g.boundingBox.getSize(new T.Vector3());g.dispose()
 if(x&&x+w>250){y+=row+8;row=0;x=0}
 arr.push({...part('mesh',f.name,w,d,h,x+w/2,y+d/2,h/2,arr.length%2?steel:orange),stl:btoa(text)})
 x+=w+8;row=Math.max(row,d)
 }
 launch({id:uuid(),name:i.files[0].name.slice(0,65)+' · STL',parts:arr});return
 }
 let j=JSON.parse(await i.files[0].text());launch({id:uuid(),name:String(j.name||'Imported design').slice(0,90),parts:j.parts})};i.click()
}
$('export').onclick=()=>{
 let m=dialog('Export design')
 button(m,'Forma JSON · editable',()=>download(JSON.stringify({...design,parts},null,2),'json'),'wide')
 if(!solids.length)return
 async function meshExport(ext,single){
 let list=single?solids.filter(o=>o.i===selected):solids
 if(!list.length)return
 let group=new T.Group()
 try{
 if(ext==='stl'&&list.some(o=>o.mesh)){
 for(let o of list)group.add(new T.Mesh(bodyGeometry(o)))
 group.updateMatrixWorld(true)
 download(new STLExporter().parse(group,{binary:true}),'stl')
 }else if(ext==='stl'){
 let shape=list.length===1?list[0].s:B.union(...list.map(o=>o.s))
 group.add(new T.Mesh(geometry(shape)));group.updateMatrixWorld(true)
 download(new STLExporter().parse(group,{binary:true}),'stl')
 }else{
 for(let o of list){let mesh=new T.Mesh(bodyGeometry(o),new T.MeshStandardMaterial({color:parts[o.i].color}));mesh.name=parts[o.i].name;group.add(mesh)}
 if(ext==='glb'){group.scale.setScalar(.001);group.rotation.x=-Math.PI/2;group.updateMatrixWorld(true);download(await new GLTFExporter().parseAsync(group,{binary:true}),'glb')}
 else download(new OBJExporter().parse(group),'obj')
 }
 }finally{clear(group)}
 }
 button(m,solids.some(o=>o.mesh)?'STL · visible bodies':'STL · union of visible bodies',()=>meshExport('stl'),'wide')
 if(solids.some(o=>o.i===selected))button(m,'STL · selected body',()=>meshExport('stl',true),'wide')
 for(let ext of ['obj','glb'])button(m,ext.toUpperCase(),()=>meshExport(ext))
 button(m,'PNG',()=>{draw();renderer.domElement.toBlob(b=>download(b,'png'))})
 let p=parts[selected]
 if(p?.points)button(m,'DXF · profile',()=>{
 let lines=['0','SECTION','2','ENTITIES']
 p.points.forEach(([x,y],i)=>{let [u,v]=p.points[(i+1)%p.points.length];lines.push(0,'LINE',8,0,10,x,20,y,11,u,21,v)})
 download([...lines,0,'ENDSEC',0,'EOF'].join('\n'),'dxf')
 })
}
function accountUI(){$('account').textContent=owner||'Sign in'}
function login(create=false){
 let a=dialog(create?'Create account':'Sign in')
 if(owner){
 a.append(el('p','Signed in as '+owner));button(a,'Sign out',async()=>{await flush();await api('logout');location.reload()});return
 }
 let u=input(a,'','Username'),p=input(a,'','Password · 10+ characters');p.type='password'
 a.append(el('p','Use your Framecut account. Designs and video projects are stored separately. There is no email reset.'))
 button(a,create?'Create account':'Sign in',async()=>{
 await flush()
 owner=(await api(create?'signup':'login',{user:u.value.toLowerCase().trim(),password:p.value})).account
 accountUI();close();if(!home)save();else projects()
 },'dark');button(a,create?'Sign in instead':'Create account',()=>login(!create))
}
$('account').onclick=()=>login()
async function projects(){
 let a=dialog('Your designs')
 button(a,'New design',()=>create(),'dark');button(a,'Import JSON / STL',importDoc)
 if(!owner)button(a,'Sign in',()=>login())
 let prefix='forma/'+owner+'/',local=Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>JSON.parse(localStorage.getItem(k))).sort((a,b)=>b.updated-a.updated)
 a.append(el('p',local.length?'On this browser':'No local designs yet.'))
 local.forEach(doc=>button(a,doc.name+' · '+new Date(doc.updated).toLocaleDateString(),()=>launch(doc,false),'wide'))
 if(owner){
 await flush();let r=await api('cadList')
 a.append(el('p','Cloud designs'))
 r.projects.sort((a,b)=>b.updated-a.updated).forEach(doc=>button(a,doc.name+' · '+new Date(doc.updated).toLocaleDateString(),async()=>{let {project}=await api('cadLoad',doc);launch(project,false)},'wide'))
 }
}
$('projects').onclick=projects
let checking=false
function review(raw){
 let items=valid(raw.parts)
 if(!items.length)throw Error('Empty design.')
 let a=dialog('Review design')
 a.append(el('p',items.length+' proposed features · '+items.filter(p=>p.cut).length+' cuts. Apply to replace the current design. Undo restores it.'))
 button(a,'Apply design',()=>{close();change(arr=>arr.splice(0,arr.length,...items),-1);fit()},'dark')
 button(a,'Open as copy',()=>create(items,design.name.slice(0,77)+' copy'))
 for(let p of items)a.append(el('p',(p.cut?'− ':'+ ')+p.name+' · '+p.type+' · '+[p.x,p.y,p.z].join(', ')+' mm'))
}
const livePanel=el('aside');livePanel.id='livePanel';livePanel.hidden=true
$('inspector').after(livePanel)
function lockLive(on){
 document.body.classList.toggle('live',on)
 for(const node of document.querySelectorAll('header, main > aside:first-of-type, .dock, #inspector'))node.inert=on
 livePanel.hidden=!on
}
function liveUI(){
 const w=waiting;if(!w)return
 const total=w.events.length
 let title=w.error|| (w.paused?'Preview paused':w.done&&w.at===total?'Model ready':!total?'Waiting for Claude':'Building model')
 livePanel.replaceChildren(el('b','●  LIVE MODELING'),el('h3',title),el('p','Step '+w.at+' of '+total+' received · '+parts.length+' features'))
 if(!total&&!w.done){
 livePanel.append(el('p','Paste the private message into Claude and add your request. Keep this tab open.'))
 button(livePanel,'Copy message again',()=>copyLive(w))
 }
 let actions=el('div');livePanel.append(actions)
 if(!w.done||w.at<total){
 button(actions,w.paused?'Resume preview':'Pause preview',()=>{
 w.paused=!w.paused;liveUI();playEvents()
 })
 }
 if(!w.done)button(actions,'Stop',()=>{w.done=true;w.paused=true;w.events.length=w.at;w.error='Stopped';revoke(w);liveUI()})
 if(w.at)button(actions,'Keep this version',()=>endLive(true),'dark')
 button(actions,'Discard',()=>endLive(false))
 livePanel.append(el('p','Orbit and zoom freely. Select a step to pause and inspect it. The original stays saved until you keep a version.'))
 const log=el('div','','steps');livePanel.append(log)
 for(let i=total;i>=0;i--){
 let label=i?w.events[i-1].label:'Original design'
 button(log,(i===w.at?'● ':'')+i+'  '+label,()=>{w.paused=true;preview(i)},i===w.at?'active':'')
 }
}
function preview(n){
 const w=waiting,previous=parts
 try{
 let next=clone(w.base)
 for(const e of w.events.slice(0,n))next.splice(e.index,e.remove,...e.parts)
 parts=valid(next);build()
 if(n&&objects.children.length&&!w.fitted){fit(camera.position.clone().sub(orbit.target).toArray());w.fitted=true}
 w.at=n;w.error=''
 }catch(e){parts=previous;build();w.paused=true;w.error='Cannot show step '+n+': '+e.message}
 liveUI()
}
function playEvents(){
 const w=waiting
 if(!w||w.paused||w.timer||document.hidden||w.at>=w.events.length)return
 preview(w.at+1)
 w.timer=setTimeout(()=>{w.timer=null;if(waiting===w)playEvents()},500)
}
function revoke(w){
 if(w.closed)return
 w.closed=true
 api('liveStop',{receipt:w.receipt}).catch(()=>{w.closed=false;notify('Preview closed. Remote access expires with the ticket.')})
}
function endLive(keep){
 const w=waiting
 clearTimeout(w.timer);waiting=null;revoke(w);lockLive(false)
 selected=-1
 if(keep){history.push(w.base);if(history.length>60)history.shift();redo=[];save();refresh();notify('Design saved. Undo restores the original.')}
 else{parts=w.base;build();fit();notify('Original design restored.')}
}
async function check(){
 let w=waiting
 if(!w||document.hidden)return
 playEvents()
 if(checking||w.done)return
 if(Date.now()>=w.expiry){w.done=true;w.error='Session expired';revoke(w);liveUI();return}
 checking=true
 try{
 const j=await api('liveRead',{receipt:w.receipt,offset:w.events.length,etag:w.etag})
 if(waiting!==w||w.done)return
 if(w.error==='Reconnecting…'){w.error='';liveUI()}
 if(!j.same){
 w.etag=j.etag;w.events.push(...j.events);w.done=j.done
 liveUI();playEvents()
 if(w.done)revoke(w)
 }
 }catch(e){if(w===waiting&&!w.done){w.error='Reconnecting…';liveUI()}}
 finally{checking=false}
}
async function copyLive(w){
 const brief='Use the Forma MCP connector with this private ticket: '+w.ticket+'\nCall read_model first. Build LIVE: make sequential model_step calls starting at step 1, one per visible design operation (base, cavity, holes, details etc). Do not batch an entire design or use send_model. Give each step a short descriptive label. Check the response before continuing, preserve existing features unless requested, and end with finish_model. If model_step is missing, tell me to refresh the Forma connector. Units mm, Z up. My request: '
 try{await navigator.clipboard.writeText(brief);notify('Copied. Paste into Claude and add your request.')}
 catch{let a=dialog('Copy this message into Claude'),q=el('textarea');q.value=brief;a.append(q);q.select()}
}
async function beginLive(e){
 let b=e.currentTarget,rev=revision,account=owner
 b.disabled=true;b.textContent='Connecting…'
 try{
 await flush()
 let w=await api('liveStart',{...design,project:{parts}})
 if(rev!==revision||account!==owner||waiting||!b.isConnected||!$('modal').open){revoke(w);return}
 waiting={...w,base:parts,events:[],at:0,paused:false,done:false}
 selected=-1;close();lockLive(true);refresh();liveUI();await copyLive(waiting)
 }finally{b.disabled=false;b.textContent='Start live & copy message'}
}
setInterval(check,2400);window.addEventListener('focus',check)
window.addEventListener('beforeunload',e=>{if(waiting){e.preventDefault();e.returnValue=''}})
$('ai').onclick=()=>{
 if(parts.some(p=>p.type==='mesh'))return notify('Local STL projects are not shared with AI. Open a parametric design to connect.')
 let a=dialog('Connect AI')
 a.append(el('p','Add Forma once as a remote MCP connector in Claude or a ChatGPT client that supports custom MCP tools.'))
 let url=input(a,location.origin+'/api/forma');url.readOnly=true;url.onclick=()=>url.select()
 async function copy(text){
 try{await navigator.clipboard.writeText(text);notify('Copied to clipboard.')}catch{let q=el('textarea');q.value=text;a.append(q);q.select()}
 }
 button(a,'Copy MCP URL',()=>copy(url.value))
 if(owner){
 a.append(el('p','Watch Claude build your design step by step. Paste the message into Claude and add your request. Your private link grants access to this preview for 30 minutes.'))
 button(a,'Start live & copy message',beginLive,'dark')
 }else button(a,'Sign in for live editing',()=>login())
 a.append(el('p','Without a connector, copy the design brief into your AI chat and paste its JSON reply below.'))
 button(a,'Copy manual brief',()=>copy('Return JSON only as {"parts":[...]}. Each item needs name,type (box/cylinder/sphere/sketch/revolve), w,d,h positive mm, x,y,z center in mm (Z up), rx,ry,rz degrees, radius for box edge rounding, color hex, cut boolean subtracts from earlier solids. Cylinder/sphere diameter w. Sketch points [[x,y],...] extruded height h. Revolve points [radius,z]. Maximum 150 features. Current model: '+JSON.stringify({parts})+' Request: '))
 let q=el('textarea');q.placeholder='Paste model JSON';a.append(q)
 button(a,'Review JSON',()=>{try{review(JSON.parse(q.value.slice(q.value.indexOf('{'),q.value.lastIndexOf('}')+1)))}catch(e){notify(e.message)}})
}
window.addEventListener('keydown',e=>{
 if(waiting||home||$('modal').open||e.target.matches('input,textarea,select'))return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
 if(e.key==='Delete')remove()
 if(e.key==='Escape'){selected=-1;refresh()}
 if(e.key==='f')$('fit').click()
})
api('session').then(r=>{if(!owner&&r.account){owner=r.account;accountUI()}}).catch(()=>{})
build();fit()

