'use strict';
const uid=()=>crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)+Date.now().toString(36)
let names
bindLanguage(()=>{names={board:'Board',plain:uiText('文本'),select:uiText('选择'),hand:uiText('抓手'),note:uiText('笔记'),list:uiText('清单'),image:uiText('图片'),link:uiText('链接'),pen:uiText('批注'),group:uiText('分组'),connect:uiText('连线'),goal:uiText('目标'),file:uiText('文件'),bars:uiText('柱状图'),pie:uiText('饼状图'),table:uiText('表格'),module:uiText('收纳模块'),dialogue:uiText('对话'),progress:uiText('进度条'),insert:uiText('插入')}})
const colors=['#ffffff','#ebe7ff','#ddecff','#d9f5ec','#fff2c7','#ffe3d4','#ffe1ee']
const inks=['#38364a','#7354f6','#3083db','#12a889','#ee972e','#f06977']
// Numerical guard for very distant boards. The actual zoom floor comes from the visible cards.
const VIEW_EPS=1e-6
const clamp=(v,low,high)=>Math.max(low,Math.min(high,v))
const val=(v,lo,hi,fallback=0)=>Number.isFinite(+v)?clamp(+v,lo,hi):fallback
const bound=v=>val(v,-1e6,1e6)
const num=v=>val(v,0,1e12)
const fmt=n=>Number(n.toFixed(6)).toLocaleString(uiLocale,{maximumFractionDigits:6})
const ratioStr=r=>r===1?'100%':r===0?'0%':r<.001?'<0.1%':r>.999?'>99.9%':(Math.round(r*1000)/10)+'%'
function fresh(title=uiText('未命名画布')){return {id:uid(),title,items:[],edges:[],marks:[],view:{x:0,y:0,s:1,three:false,yaw:-.60,pitch:.42,gap:165,front:false,backs:true,grid:true}}}
// Speaker IDs and message IDs are local to one card. Messages resolve names
// and sides on display, so renaming a speaker also updates older messages.
function freshDialogue(){
 const a={id:uid(),name:'A',side:'left'},b={id:uid(),name:'B',side:'right'}
 return {speakers:[a,b],speakerId:a.id,showNames:false,messages:[]}
}
function dialogueSpeaker(n,id=n?.speakerId){
 return n?.type==='dialogue'?n.speakers.find(s=>s.id===id):undefined
}
function speakerLetter(index){
 let label=''
 for(let i=index+1;i>0;i=Math.floor((i-1)/26))label=String.fromCharCode(65+(i-1)%26)+label
 return label
}
// Replace arrays and records on edits. Undo entries share the previous arrays.
function addSpeaker(n,side='left'){
 if(n?.type!=='dialogue'||!['left','right'].includes(side))return false
 const used=new Set(n.speakers.map(s=>s.name.trim().toUpperCase()))
 let i=n.speakers.length
 while(used.has(speakerLetter(i)))i++
 const speaker={id:uid(),name:speakerLetter(i),side}
 n.speakers=[...n.speakers,speaker];n.speakerId=speaker.id
 return speaker
}
function removeSpeaker(n,id){
 if(!id||!dialogueSpeaker(n,id)||n.speakers.length===1||n.messages.some(m=>m.speakerId===id))return false
 n.speakers=n.speakers.filter(s=>s.id!==id)
 if(n.speakerId===id)n.speakerId=n.speakers[0].id
 return true
}
function saveDialogueMessage(n,speakerId,text,editingId=''){
 if(!speakerId||!dialogueSpeaker(n,speakerId)||typeof text!=='string'||!text.trim())return false
 const index=editingId?n.messages.findIndex(m=>m.id===editingId):-1
 if(editingId&&index<0)return false
 const message={id:editingId||uid(),speakerId,text}
 if(index<0)n.messages=[...n.messages,message]
 else{
   const list=n.messages.slice()
   list[index]=message;n.messages=list
 }
 return message
}
function moveDialogueMessage(n,id,offset){
 if(n?.type!=='dialogue'||!Number.isInteger(offset)||!offset)return false
 const index=n.messages.findIndex(m=>m.id===id),dest=index+offset
 if(index<0||dest<0||dest>=n.messages.length)return false
 const list=n.messages.slice(),[message]=list.splice(index,1)
 list.splice(dest,0,message);n.messages=list
 return true
}
function deleteDialogueMessage(n,id){
 if(n?.type!=='dialogue'||!n.messages.some(m=>m.id===id))return false
 n.messages=n.messages.filter(m=>m.id!==id)
 return true
}
function importDialogue(n,t){
 // Reject ambiguous IDs and missing references instead of assigning speech
 // to another person. Empty cards without saved settings keep the defaults.
 if(t.speakers==null&&t.messages==null)return
 if(!Array.isArray(t.speakers)||!t.speakers.length||!Array.isArray(t.messages??[]))throw Error()
 const roles=new Set(),lines=new Set()
 n.speakers=t.speakers.map((s,i)=>{
   if(!routeToken(s?.id)||roles.has(s.id)||typeof s.name!=='string'||!['left','right'].includes(s.side))throw Error()
   roles.add(s.id)
   return {id:s.id,name:s.name.trim()?s.name:speakerLetter(i),side:s.side}
 })
 n.speakerId=roles.has(t.speakerId)?t.speakerId:n.speakers[0].id
 n.showNames=t.showNames===true
 if(typeof t.dialogueDraft==='string'&&t.dialogueDraft)n.dialogueDraft=t.dialogueDraft
 n.messages=(t.messages??[]).map(m=>{
   if(!routeToken(m?.id)||lines.has(m.id)||!roles.has(m.speakerId)||typeof m.text!=='string'||!m.text.trim())throw Error()
   lines.add(m.id)
   return {id:m.id,speakerId:m.speakerId,text:m.text}
 })
}
function make(type,x,y){return {...(type==='dialogue'?freshDialogue():type==='table'?{cells:[['',''],['',''],['','']]}:['bars','pie'].includes(type)?{cells:[['','']]}:{}),id:uid(),type,x,y,z:0,title:'',text:'',color:0,rows:[],url:'',w:620,h:410,parent:null}}
// Only remove the exact legacy auto-assignment. Existing manual depths,
 // imported custom layers, annotation offsets and group membership survive.
function retireAutoLayers(board){
 for(const n of board.items){
   const slot=n.layerSlot
   if(slot===undefined)continue
   if(!n.manualLayer&&!n.shift&&n.type!=='pen'&&Number.isSafeInteger(slot)&&slot>=0&&
      Math.abs(n.z-2*slot/(slot+4))<1e-9)n.z=0
   delete n.layerSlot
 }
 return board
}
function row(kind='check',label=''){return {kind,label,done:false,now:0,total:100,weight:1,unit:'',ref:''}}
const lookup=(board,id)=>typeof layoutIndex!=='undefined'&&layoutIndex&&board===b?layoutIndex.get(id):board.items.find(n=>n.id===id)
const urlOf=s=>{try{if(!s.trim())return '';let u=new URL(/^[a-z][\w+.-]*:/i.test(s.trim())?s.trim():'https://'+s.trim());return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}}
function titleOf(n){
 if(n.type==='dialogue')return n.title.trim()||uiText('对话')
 if(n.type==='board'&&typeof boardHeader==='function')return boardHeader(n.childId)?.title||n.title||uiText('未命名画布')
 if(n.type==='list'&&!n.title.trim())return n.rows.find(r=>r.label.trim())?.label.trim().slice(0,55)||uiText('未命名清单')
 if(n.type==='plain')return n._lazy?.head||n.text.trimStart().slice(0,55).split('\n',1)[0].trimEnd()||uiText('文本卡片')
 if(n.type==='image'&&!(typeof prefs==='function'&&typeof data!=='undefined'&&prefs()?.imageNames))return uiText('图片')
 return n.title.trim()||(n.type==='pen'?(n.kind==='text'?n.text.slice(0,45).split('\n',1)[0]||uiText('文字批注'):n.kind==='marker'?uiText('荧光批注'):uiText('手绘批注')):'')||(n.type==='link'&&urlOf(n.url)?new URL(urlOf(n.url)).hostname:uiText('未命名')+names[n.type])}
function depends(b,n,id,seen=new Set()){
 if(!n||seen.has(n))return false
 if(n.id===id)return true
 seen.add(n)
 return n.rows.some(r=>r.kind==='ref'&&depends(b,lookup(b,r.ref),id,seen))
}
// Store percentages as before. The native slider uses integer ticks for
// fractions so three one-third steps end at exactly 100 percent.
const meterSteps=[3,4,5,100]
function meterSegments(v){return meterSteps.includes(v)?v:0}
function meterTick(value,count){return Math.round(val(value,0,100)*count/100)}
function snapMeter(n){
 const count=meterSegments(n.segments)
 if(count)n.progress=100*meterTick(n.progress,count)/count
}
// References to independent meters belong in the ring and the condition
// editor. A packed numeric row is still editable directly on the card.
function hiddenMeterRow(p){return p.ref?.type==='progress'&&!p.r.cardId}
function goalPair(a,c){
 const goal=a?.type==='goal'?a:c?.type==='goal'?c:null
 if(!goal)return null
 const card=goal===a?c:a
 return card&&['list','progress'].includes(card.type)?{goal,card}:null
}
function matchingEdge(e,a,c){return (e.a===a&&e.b===c)||(e.a===c&&e.b===a)}
// Move the existing drawing to the condition so a pair has one visible
// line. References are always stored from the goal to the contributing card.
function adoptGoalLine(goal,card,r){
 const i=b.edges.findIndex(e=>matchingEdge(e,goal.id,card.id))
 if(i<0)return
 const [e]=b.edges.splice(i,1)
 const l=cleanLine(e.line)
 if(e.a!==goal.id){
   const direction=l.direction||'forward'
   l.direction=direction==='forward'?'reverse':direction==='reverse'?'forward':direction
 }
 if(e.goalWeight!=null)r.weight=val(e.goalWeight,1,100,1)
 r.line={...l,...cleanLine(r.line)}
}
function addLinkedCondition(goal,card){
 let r=goal.rows.find(v=>v.kind==='ref'&&v.ref===card.id)
 if(!r){
   r={...row('ref'),ref:card.id,weight:val(card.conditionWeight,1,100,1)}
   goal.rows.push(r)
 }
 adoptGoalLine(goal,card,r)
 return {a:goal.id,b:card.id,obj:r,ref:true}
}
function metrics(b,n,memo=new Map()){
 if(!n)return {value:0,complete:false,count:0,parts:[],left:0}
 if(memo.has(n))return memo.get(n)
 if(n.type==='progress'){
   const value=val(n.progress,0,100)/100,complete=value===1
   const result={value,complete,count:complete?1:0,parts:[],left:complete?0:1}
   memo.set(n,result)
   return result
 }
 const parts=n.rows.map(r=>{
   const ref=r.kind==='ref'?lookup(b,r.ref):null
   const linked=ref?metrics(b,ref,memo):null
   const value=linked?linked.value:r.kind==='ref'?0:r.kind==='number'?(r.total>0?Math.min(1,r.now/r.total):0):r.done?1:0
   return {r,ref,value,complete:linked?linked.complete:value===1,label:ref?titleOf(ref):r.label.trim()||(r.kind==='ref'?uiText('待选择关联'):n.type==='list'?uiText('未命名清单项'):uiText('未命名条件'))}
 })
 const count=parts.filter(t=>t.complete).length
 const complete=count>0&&count===parts.length
 const weight=parts.reduce((sum,p)=>sum+(p.r.weight||1),0)
 const value=complete?1:weight?Math.min(1-Number.EPSILON,parts.reduce((sum,p)=>sum+(p.r.weight||1)*p.value,0)/weight):0
 const out={value,complete,count,parts,left:parts.length-count}
 memo.set(n,out)
 return out
}
function gapLabel(p){
 if(p.complete)return uiText('已完成')
 if(p.r.kind==='number')return p.r.total>0?`${uiText('还差')} `+fmt(Math.max(0,p.r.total-p.r.now))+p.r.unit:uiText('请设置目标值')
 if(p.r.kind==='ref')return `${uiText('还差')} `+ratioStr(1-p.value)
 return uiText('未完成')
}
function migrateNote(n){
 if(!['plain','note','pen'].includes(n.type)&&n.text){
   n.memo=n.memo?n.memo+'\n'+n.text:n.text
   n.text=''
 }
 if(n.type==='plain')n.title=''
}
function cloneBoard(b){
 const copy=typeof structuredClone==="function"?structuredClone(b):JSON.parse(JSON.stringify(b)),ids=new Map(copy.items.map(n=>[n.id,uid()]))
 copy.id=uid()
 copy.marks=(copy.marks||[]).map(m=>({...m,owner:ids.get(m.owner)||''}))
 for(const n of copy.items){n.id=ids.get(n.id);
   n.parent=ids.get(n.parent)||null;n.box=ids.get(n.box)||null
   if(n.lastInkOwner){
     const owner=ids.get(n.lastInkOwner)
     if(owner)n.lastInkOwner=owner;else delete n.lastInkOwner
   }
   if(n.inkOwner){
     n.inkOwner=ids.get(n.inkOwner)||''
     if(!n.inkOwner)delete n.inkOffset
   }
   n.conditionOf=ids.get(n.conditionOf)||null
   if(n.chartLinks)n.chartLinks=n.chartLinks.map(id=>ids.get(id)||'')
   n.rows.forEach(r=>{if(r.ref)r.ref=ids.get(r.ref)||'';if(r.cardId)r.cardId=ids.get(r.cardId)||''})}
 copy.edges.forEach(e=>{e.a=ids.get(e.a);e.b=ids.get(e.b)})
 return copy
}
function routeToken(x){return typeof x==='string'&&/^[\w-]{1,80}$/.test(x)?x:''}
function importedLine(e){
 const out={line:cleanLine(e?.line)}
 for(const key of ['pathA','pathB']){
   const path=e?.[key]
   if(Array.isArray(path)&&path.length&&path.length<=256&&path.every(routeToken))out[key]=path.slice()
 }
 return out
}
function importedEdge(e){
 const out={a:e.a,b:e.b,...importedLine(e)}
 if(e.goalWeight!=null)out.goalWeight=val(e.goalWeight,1,100,1)
 if(Array.isArray(e.parallel))out.parallel=e.parallel.map(x=>({...importedLine(x),reverse:!!x?.reverse}))
 return out
}
// Ink coordinates are local to the first stroke. A later stroke may span
// both ends of the ±1e6 board, plus the padding on either side.
const inkExtent=4e6
const inkKinds=['pen','marker','arrow','line','rect','ellipse','triangle','diamond','doubleArrow']
const isInkColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)
function importedStroke(t,extra=false){
 if(!Array.isArray(t?.paths))return null
 if(extra&&(!inkKinds.includes(t.kind)||!t.paths.length))return null
 const kind=inkKinds.includes(t.kind)||t.kind==='text'?t.kind:'pen'
 const paths=[]
 for(const p of t.paths){
   if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1]))return null
   paths.push([clamp(p[0],-inkExtent,inkExtent),clamp(p[1],-inkExtent,inkExtent)])
 }
 const stroke={kind,paths,line:val(t.line,.01,1500,3)}
 if(paths.length&&(kind==='pen'||kind==='marker')&&Array.isArray(t.pressures)&&
    t.pressures.length===paths.length&&t.pressures.every(Number.isFinite)){
   stroke.pressures=t.pressures.map(p=>clamp(p,0,1))
 }
 if(extra&&isInkColor(t.textColor))stroke.textColor=t.textColor
 return stroke
}
function imported(raw){
 if(raw.app!=='diejing'||raw.version!==1||!Array.isArray(raw.boards)||!raw.boards.length)throw Error()
 const boards=raw.boards.map(src=>{
   const b=fresh(String(src.title||uiText('未命名画布')))
   const v=src.view||{}
   Object.assign(b.view,{x:bound(v.x),y:bound(v.y),s:val(v.s,VIEW_EPS,3,1),three:!!v.three,cz:bound(v.cz),yaw:wrap(val(v.yaw,-1e6,1e6,-.48)),pitch:wrap(val(v.pitch,-1e6,1e6,.38)),gap:val(v.gap,12,360,165),front:!!v.front,backs:!v.front&&v.backs!==false,grid:v.grid!==false})
   const ids=new Set()
   b.items=src.items.map(t=>{
     if(!['plain','note','list','goal','link','image','file','pen','group','table','pie','bars','module','dialogue','progress','board'].includes(t.type)||typeof t.id!=='string'||!t.id||ids.has(t.id))throw Error()
     ids.add(t.id)
     const n=make(t.type,bound(t.x),bound(t.y))
     if(n.type==='dialogue')importDialogue(n,t)
     if(t.size&&t.type!=='pen'&&t.type!=='group')n.size={w:val(t.size.w,130,6000,274),h:val(t.size.h,56,6000,155)}
     if(routeToken(t.routeId))n.routeId=t.routeId
     if(t.type==='board'){
       n.childId=String(t.childId||'')
       if(Array.isArray(t.internalLinks))n.internalLinks=t.internalLinks.map(importedLine)
     }
     n.id=t.id;n.shift=val(t.shift,-50,50);n.z=val(t.z,-5,5)
     if(Number.isSafeInteger(t.layerSlot)&&t.layerSlot>=0&&t.layerSlot<=1e8)n.layerSlot=t.layerSlot
     if(t.manualLayer)n.manualLayer=true
     if(Number.isSafeInteger(t.stack2D)&&t.stack2D>=0)n.stack2D=t.stack2D
     n.color=Math.round(val(t.color,0,6))
     if(t.manualSize&&(t.type==='group'||t.type==='pen'))n.manualSize=true
     const extent=t.type==='pen'&&t.kind!=='text'?inkExtent:1e5
     n.h=val(t.h,1,extent,410);n.w=val(t.w,1,extent,620)
     for(let k of ['title','text','url','filename','parent','memo'])n[k]=String(t[k]||'')
     if(n.type==='image'||n.type==='file'){
       if(typeof t.data!=='string'||!/^data:[\w.+/-]*;base64,[\w+/=]*$/i.test(t.data))throw Error()
       if(n.type==='image'&&!/^data:image\/(png|jpeg|gif|webp|avif|bmp);/i.test(t.data))throw Error()
       n.data=t.data
     }
     n.box=t.box||null;n.folded=!!t.folded;n.openInBox=!!t.openInBox
     n.progress=val(t.progress,0,100)
     if(n.type==='progress'&&meterSegments(t.segments)){
       n.segments=t.segments
       if(!t.conditionOf)snapMeter(n)
     }
     n.conditionOf=typeof t.conditionOf==='string'?t.conditionOf:null
     if(t.conditionNow!=null)n.conditionNow=num(t.conditionNow)
     if(t.conditionWeight!=null)n.conditionWeight=val(t.conditionWeight,1,100,1)
     if(t.conditionTotal!=null)n.conditionTotal=val(t.conditionTotal,0,1e12,100)
     if(t.conditionUnit!=null)n.conditionUnit=String(t.conditionUnit).slice(0,12)
     if(t.conditionDone!=null)n.conditionDone=!!t.conditionDone
     migrateNote(n)
     for(const k of ['titleColor','textColor'])if(isInkColor(t[k]))n[k]=t[k]
     if(['sans','serif','rounded','mono','local'].includes(t.face))n.face=t.face
     if(n.cells&&Array.isArray(t.cells)&&t.cells.length){
       const cols=t.type==='table'?Math.max(1,t.cells[0].length):2
       if(cols>100||t.cells.length>5000||cols*t.cells.length>50000)throw Error()
       n.cells=t.cells.map(a=>Array.from({length:cols},(_,i)=>String(a[i]??'')))
     }
     if((n.type==='bars'||n.type==='pie')&&Array.isArray(t.chartLinks))n.chartLinks=n.cells.map((_,i)=>String(t.chartLinks[i]||''))
     if(n.type==='pen'){
       const first=importedStroke(t)
       if(!first)throw Error()
       Object.assign(n,first)
       if(t.inkBack===true&&t.inkOwner)n.inkBack=true
       if(typeof t.lastInkOwner==='string')n.lastInkOwner=t.lastInkOwner
       if(typeof t.inkOwner==='string')n.inkOwner=t.inkOwner
       if(n.inkOwner&&t.inkOffset)n.inkOffset={x:bound(t.inkOffset.x),y:bound(t.inkOffset.y),z:val(t.inkOffset.z,-100,100)}
       n.autoText=!!t.autoText
       n.pathX=val(t.pathX,-inkExtent,inkExtent);n.pathY=val(t.pathY,-inkExtent,inkExtent)
       n.pathW=val(t.pathW,.01,inkExtent,n.w);n.pathH=val(t.pathH,.01,inkExtent,n.h)
       if(n.kind!=='text'&&Array.isArray(t.inkParts)){
         const parts=[]
         for(const rawPart of t.inkParts){
           const part=importedStroke(rawPart,true)
           if(part)parts.push(part)
         }
         if(parts.length)n.inkParts=parts
       }
       if(!n.textColor&&inks.includes(t.ink))n.textColor=t.ink
     }
     if(n.type==='goal'||n.type==='list')n.rows=t.rows.map(r=>({...row(),line:cleanLine(r.line),kind:n.type==='goal'&&['ref','number'].includes(r.kind)?r.kind:'check',label:String(r.label||''),done:!!r.done,now:num(r.now),total:num(r.total),weight:val(r.weight,1,100,1),unit:String(r.unit||''),ref:String(r.ref||''),cardId:String(r.cardId||'')}))
     return n
   })
   const packed=new Set()
   for(const n of b.items){
     if(n.chartLinks)n.chartLinks=n.chartLinks.map(id=>lookup(b,id)?.type==='progress'?id:'')
     for(const r of n.rows)if(r.cardId){
       const child=lookup(b,r.cardId)
       if(n.type!=='goal'||!child||child.conditionOf!==n.id||packed.has(child.id)||!['plain','progress','list'].includes(child.type)){delete r.cardId;continue}
       packed.add(child.id)
     }
   }
   for(const n of b.items){
     if(n.lastInkOwner){
       const last=lookup(b,n.lastInkOwner)
       if(!last||last.type==='pen'||n.inkOwner)delete n.lastInkOwner
     }
     if(n.inkOwner){
       const owner=lookup(b,n.inkOwner)
       if(!owner||owner.type==='pen'||n.box){n.inkOwner='';delete n.inkOffset}
       else n.parent=null
     }
     if(!packed.has(n.id))n.conditionOf=null
     if(n.conditionOf)n.box=n.parent=null
     if(n.type==='group'||n.type==='module'||lookup(b,n.box)?.type!=='module')n.box=null
     if(n.box||lookup(b,n.parent)?.type!=='group')n.parent=null
     // Nested frames survive export and import. Ignore malformed cycles.
     if(n.parent&&n.type==='group'){
       const seen=new Set([n.id])
       let id=n.parent
       while(id){
         if(seen.has(id)){n.parent=null;break}
         seen.add(id);id=lookup(b,id)?.parent
       }
     }
     for(const r of n.rows)if(r.kind==='ref'){
       const dest=lookup(b,r.ref)
       if(!dest){r.ref='';continue}
       if(!['goal','list','progress'].includes(dest.type)||depends(b,dest,n.id))throw Error()
     }
   }
   b.edges=src.edges.filter(e=>ids.has(e.a)&&ids.has(e.b)&&e.a!==e.b).map(importedEdge)
   b.marks=(Array.isArray(src.marks)?src.marks:[]).filter(m=>Array.isArray(m?.pts)&&m.pts.length&&(!m.owner||ids.has(m.owner))).map(m=>({
     owner:m.owner||'',kind:['text','marker'].includes(m.kind)?m.kind:'pen',text:String(m.text||''),
     color:/^#[0-9a-f]{6}$/i.test(m.color)?String(m.color):inks[0],size:val(m.size,.02,1500,3),
     pts:m.pts.map(p=>[bound(p[0]),bound(p[1]),bound(p[2])])
   }))
   return cloneBoard(retireAutoLayers(b))
 })
 // Replace all portal links with new IDs within the imported set only.
 const source=new Map(),dest=new Map(boards.map(t=>[t.id,t]))
 raw.boards.forEach((t,i)=>{if(t.id)source.set(t.id,boards[i])})
 for(const owner of boards)for(const n of owner.items)if(n.type==='board'){
   const child=source.get(n.childId)
   n.childId=''
   if(!child||child.parentId)continue
   let parent=owner
   while(parent&&parent!==child)parent=dest.get(parent.parentId)
   if(parent)continue
   child.parentId=owner.id;n.childId=child.id;n.title=child.title
 }
 return boards
}

function cleanLine(raw){
 const l=raw||{},out={}

 if(typeof l.caption==='string'&&l.caption.trim())out.caption=l.caption.trim().replace(/[\r\n]+/g,' ')
 for(const [key,values] of Object.entries({direction:['forward','reverse','both','none'],pattern:['solid','dash','dot'],route:['curve','straight','elbow']})){
   if(values.includes(l[key]))out[key]=l[key]
 }
 if(typeof l.color==='string'&&/^#[0-9a-f]{6}$/i.test(l.color))out.color=l.color.toLowerCase()
 if(Number.isFinite(l.width))out.width=val(l.width,1,8,2.5)
 return out
}
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
function camera(v,width,height,reverse=false,minFocal=0,ink=false){
 const a=v.three?v.yaw:0,b=v.three?v.pitch:0,A=Math.cos(a),B=Math.sin(a),C=Math.cos(b),D=Math.sin(b)
 // Perspective stays finite on axis. The flat endpoint is obtained by
 // interpolating depth and thickness to zero, not by changing lenses.
 const scale=v.s,baseFocal=Math.max(minFocal,1450,1.65*Math.max(width,height))
 const focal=baseFocal,frontPlane=false
 const factorAt=d=>focal/Math.max(1,focal-d)
 const cx=width/2,cy=height/2,cz=v.three?v.cz||0:0,ox=v.x,oy=v.y
 // Rotate rigidly with the board. The far face has the opposite normal.
 const doubleSided=!!(v.three&&!v.front&&v.backs!==false)
 const eyeZ=cz+focal*A*C/scale
 let tiltX=v.front?0:Math.asin(.82*D),tiltY=v.front?0:Math.asin(.86*B)
 if(ink){tiltX=b;tiltY=a}
 else if(doubleSided){
   tiltX=b;tiltY=a+(reverse?Math.PI:0)
   // Rolling both local axes preserves the surface when crossing the poles.
   if(C<0){tiltX-=Math.PI;tiltY=Math.PI-tiltY}
 }
 const ax=Math.cos(tiltY),bx=Math.sin(tiltY),ay=Math.cos(tiltX),by=Math.sin(tiltX)
 function project(x,y,z=0){
   x-=ox;y-=oy;z-=cz
   const rz=-B*x+A*z,dx=(A*x+B*z)*scale,dy=(C*y-D*rz)*scale,d=(D*y+C*rz)*scale
   const factor=factorAt(d)
   return {x:cx+dx*factor,y:cy+dy*factor,dx,dy,d,s:scale*factor}
 }
 function corners(p,w,h){
   return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
     const x=i*w*scale/2,y=j*h*scale/2,rz=-bx*x,d=p.d+by*y+ay*rz
     const k=factorAt(d)
     return {x:cx+(p.dx+ax*x)*k,y:cy+(p.dy+ay*y-by*rz)*k,s:scale*k}
   })
 }
 // Invert on a plane parallel to the screen. This remains valid edge-on.
 function atDepth(x,y,d=0){
   const u=(x-cx)*(1-d/focal)/scale,w=(y-cy)*(1-d/focal)/scale,t=d/scale
   return {x:ox+A*u+B*D*w-B*C*t,y:oy+C*w+D*t,z:cz+B*u-A*D*w+A*C*t}
 }
 function unproject(x,y,z=0){
   const p=(B*(x-cx)-A*D*(y-cy))/scale,k=A*C-p*scale/focal
   if(Math.abs(k)<.12)return atDepth(x,y)
   const d=scale*(z-cz-p)/k
   return atDepth(x,y,d<focal*.86&&d>-focal*3?d:0)
 }
 let sheet
 return {inkPlane:()=>sheet??=camera(v,width,height,false,minFocal,true),project,unproject,atDepth,corners,scale,focal,baseFocal,frontPlane,factorAt,cx,cy,cz,tiltX,tiltY,doubleSided,eyeZ,
   opposite:()=>camera(v,width,height,!reverse,minFocal)}
}
