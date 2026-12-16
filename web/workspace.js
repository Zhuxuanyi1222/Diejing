
'use strict'
let editor=null,menuPosition=null,requestPicture=false,rightOrbit=false,noMenuBefore=0,brush='pen',dragPanel=null
const finePointer=()=>matchMedia('(pointer:fine)').matches
Object.assign(icons,{
 tune:'M4 7h5m5 0h6M4 17h10m5 0h1M9 4h5v6H9zM14 14h5v6h-5Z',
 marker:'m6 14 10-11 5 5-11 10-4-4Zm1 1-4 4h6l1-2M4 22h15',
 text:'M4 8V4h16v4M12 4v16M8 20h8',
 eraser:'M3 13 14 2l8 8-11 11H9l-6-6Zm4-4 8 8m-5 4h11',
 hidden:'M3 3l18 18M9 5Q16 3 22 12l-3 4M6 6l-4 6q6 10 15 6m-8-8q-1 6 5 5',
 point:'M12 5v14M5 12h14'
})
function boardMenu(x,y){
 stopOrbit();changeMode('select')
 menuPosition=localPoint({clientX:x,clientY:y})
 menuCard='board';clickedMenu='';menu.className='float context'
 menu.innerHTML=`<div class="menuTitle">${ic('plane',18)}画布${btn('dismiss','close','关闭菜单')}</div>`+
 item('arrange','arr','一键整理','title="整理整张画布"')+item('fit','fit','适应画布')+divider+
 item('fromHere','plain','添加文本','data-type="plain"')+item('fromHere','image','导入图片','data-type="image"','accentAction')+item('fromHere','note','添加笔记','data-type="note"')+item('fromHere','goal','新建目标','data-type="goal"')+item('annotate','pen','自由批注')+divider+insertItems()
 menu.hidden=false;positionMenu(x,y)
}
function resetFloat(){
 dragPanel=null;delete drawer.dataset.moved
 drawer.style.removeProperty('left');drawer.style.removeProperty('top')
}
function floatAt(x,y){
 const pad=9,w=drawer.offsetWidth,h=drawer.offsetHeight
 const top=document.querySelector('body>header').getBoundingClientRect().bottom+pad
 drawer.style.left=clamp(x,pad,Math.max(pad,innerWidth-w-pad))+'px'
 drawer.style.top=clamp(y,Math.min(top,Math.max(pad,innerHeight-h-pad)),Math.max(pad,innerHeight-h-pad))+'px'
}
function headerPanel(){
 return ['preferences','search','overview'].includes(panel)&&!drawer.dataset.moved
}
function placeFloat(){
 if(!panel||dragPanel)return
 const w=drawer.offsetWidth,h=drawer.offsetHeight
 if(drawer.dataset.moved){floatAt(drawer.offsetLeft,drawer.offsetTop);return}
 if(headerPanel()){
   const edge=innerWidth<=700?10:22
   floatAt(innerWidth-w-edge,document.querySelector('body>header').getBoundingClientRect().bottom+9)
   return
 }
 let x=(innerWidth-w)/2,y=innerHeight-h-20
 const box=elements.get(active)?.getBoundingClientRect()
 if(innerWidth>810&&box){
   if(box.right+w+35<innerWidth)x=box.right+18
   else if(box.left>w+35)x=box.left-w-18
   else if(box.top>h+20)y=box.top-h-12
   if(x!==(innerWidth-w)/2)y=box.top-18
 }else if(!box&&panel!=='line')y=(innerHeight-h)/2
 floatAt(x,y)
}
function bindWorkspace(){
 $('#upload').addEventListener('cancel',()=>{requestPicture=false;pendingPos=null;pendingBox=null})
 drawer.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.target.closest('#panelHead')||e.target.closest('button,input'))return
  stopPanelMotion()
  const r=drawer.getBoundingClientRect()
  dragPanel={dx:e.clientX-r.left,dy:e.clientY-r.top,id:e.pointerId}
  drawer.setPointerCapture(e.pointerId)
 })
 drawer.addEventListener('pointermove',e=>{
  if(e.pointerId!==dragPanel?.id)return
  drawer.dataset.moved='yes'
  floatAt(e.clientX-dragPanel.dx,e.clientY-dragPanel.dy)
 })
 drawer.addEventListener('lostpointercapture',()=>dragPanel=null)
 let floatTimer=0
 const keepInView=()=>{
    clearTimeout(floatTimer)
    floatTimer=setTimeout(()=>{
       if(!panel||dragPanel||drawer.hidden)return
       if(headerPanel())placeFloat()
       else floatAt(drawer.offsetLeft,drawer.offsetTop)
    },140)
 }
 new ResizeObserver(keepInView).observe(drawer)
 window.addEventListener('resize',keepInView)
 document.addEventListener('pointerdown',e=>{
   if(e.button===1)return
   if(editor&&!editor.el.contains(e.target)&&!e.target.closest('#finishText'))finishInline()
 },true)
 stage.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()})
}
async function detectPicture(f){
 let m=f.type.toLowerCase().replace(/^image\/(pjpeg|jpg)$/,'image/jpeg')
 if(/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(m))return m
 const head=Array.from(new Uint8Array(await f.slice(0,20).arrayBuffer()))
 const tag=String.fromCharCode(...head)
 if(head[0]===137&&tag.slice(1,4)==='PNG')return 'image/png'
 if(head[0]===255&&head[1]===216&&head[2]===255)return 'image/jpeg'
 if(tag.startsWith('GIF8'))return 'image/gif'
 if(tag.startsWith('RIFF')&&tag.slice(8,12)==='WEBP')return 'image/webp'
 if(tag.startsWith('BM'))return 'image/bmp'
 if(tag.slice(4,12)==='ftypavif')return 'image/avif'
 return ''
}
function revealNew(n){
 const p=positions.get(n.id)
 if(!p)return
 const el=elements.get(n.id),w=stage.clientWidth,h=stage.clientHeight
 if(p.x<Math.min(w/2,el.offsetWidth*p.s/2)||p.x>w-Math.min(w/2,el.offsetWidth*p.s/2)||p.y<74||p.y>h-115)focusOn(n)
}
const grip=`<span class="resizeGrip" title="拖动调整卡片尺寸，双击恢复" aria-label="调整卡片尺寸"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M3 13 13 3M9 13l4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>`
function writable(k,v,hint,cls=''){
 const count=longTextCount(v)
 if(count)return foldedText(count)
 return `<span class="write ${cls}" data-write="${k}" data-hint="${esc(hint)}" title="先选中卡片，再点击编辑">${esc(v)}</span>`
}
function rowHtml(p,i,n){
 const r=p.r,kind=r.kind
 const label=kind==='ref'?`<button class="followRef ellipsis" data-a="follow" data-id="${r.ref||n.id}">${esc(p.ref?surfaceTitle(p.ref):p.label)}</button>`:writable('label-'+i,r.label,n.type==='goal'?'输入必要条件':'输入清单项')
 const content=`<div class="task ${p.complete?'finished':''}">${kind==='check'?checkbox(p.complete,`data-id="${n.id}" data-index="${i}"`):ic(kind==='ref'?'link':'target',17)}${label}${kind!=='check'?`<span class="badge">${esc(gapLabel(p))}</span>`:''}</div>`+
 (kind==='number'?`<div class="inlineNumber">${writable('now-'+i,fmt(r.now).replaceAll(',',''),'当前值')}<i>/</i>${writable('total-'+i,fmt(r.total).replaceAll(',',''),'目标值')}${writable('unit-'+i,r.unit,'单位')}</div>${fixedMeter(p,i)}`:'')
 return conditionRow(p,i,n,content)
}
function cardBody(n,memo){
 const t=n.type,title=writable('title',n.title,'未命名'+names[t])
 if(t==='group')return `<div class="caption"><i class="dragTag">${ic('sixDots',17)}</i>${ic('group',17)}${title}</div>`+grip
 if(t==='pen')return penBody(n)
 if(t==='plain')return `<div class="cardContent"><div class="inside"><i class="dragTag" aria-label="拖动卡片">${ic('sixDots',17)}</i>${writable('text',n.text,'输入文字','bodyText')}</div></div>`+grip
 let body=`<div class="ctitle"><i class="dragTag" title="拖动卡片" aria-label="拖动卡片">${ic('sixDots',18)}</i>${ic(t,18)}${title}</div>`
 if(t==='progress')body+=progressControl(n,-1,n.progress||0)
 const block=largeBlockCount(n)
 if(n.cells)body+=block?foldedText(block):dataBody(n)
 if(t==='module')body+=boxBody(n)
 if(t==='goal'||t==='list'){
   const m=metrics(b,n,memo)
   body+=t==='goal'?donut(m)+goalControls(n,m):m.parts.length?`<div class="spread block"><span class="tiny">${m.count} / ${m.parts.length} 项已完成</span><b class="tiny">${ratioStr(m.value)}</b></div>`+progress(m):''
   if(block)body+=foldedText(block)
   else body+=`<div class="rows">${m.parts.map((p,i)=>rowHtml(p,i,n)).join('')}</div>`+
   `<div class="miniActions">${action('newTask','plus',t==='goal'?'添加必要条件':'添加清单项','textbtn',`data-id="${n.id}"`)}${t==='goal'?conditionTools(n)+btn('details','tune','条件设置','iconbtn',`data-id="${n.id}"`):''}</div>`
 }
 if(t==='link'){
   const url=longTextCount(n.url)?'':urlOf(n.url)
   body+=`<div class="quickLink">${writable('url',n.url,'输入网址')}${url?`<a href="${esc(url)}" aria-label="打开链接" target="_blank" rel="noopener noreferrer">${ic('link',16)}</a>`:''}</div>`
 }
 if(t==='file')body+=action('download','export','下载文件','textbtn',`data-id="${n.id}"`)
 if(t==='note')body+=writable('text',n.text,'点击输入正文','bodyText')
 const pic=t==='image'?`<img draggable="false" class="pic" decoding="async" alt="${esc(surfaceTitle(n))}">`:''
 if(t==='image'&&!prefs().imageNames)return `<div class="cardContent">${pic}</div><i class="dragTag imageDrag" aria-label="拖动卡片">${ic('sixDots',18)}</i>`+grip
 return `<div class="cardContent">${pic}<div class="inside">${body}</div></div>`+grip
}
function inlineRow(n){
 if(!n)return
 endTyping();remember();n.rows.push(row());renderCards();pickCard(n)
 editHere(n,'label-'+(n.rows.length-1));save()
}
function endTyping(){if(editor)finishInline()}
function editHere(n,slot,e){
 if(!n||n.type==='pen'&&n.kind!=='text')return
 if(n.type==='pen'||n.type==='plain')slot='text'
 if(n.type==='image'&&!prefs().imageNames)return
 if(editor?.n===n&&editor.slot===slot)return
 const pos=positions.get(n.id)
 if(pos?.back||pos?.edge)showCardFront(n,false)
 endTyping()
 if(!selected.has(n.id))pickCard(n)
 const card=elements.get(n.id)
 if(b.view.three&&card.querySelector('.textFold')&&!card.querySelector(`[data-write="${slot}"]`)){
   openFullCard(n);e=null
 }
 const el=card.querySelector(`[data-write="${slot}"]`)
 if(!el)return
 const [field,idx,col]=slot.split('-'),cell=field==='cell',key=cell?+col:field,obj=cell?n.cells[+idx]:idx===undefined?n:n.rows[+idx],numeric=['now','total'].includes(key),chartVal=cell&&n.type!=='table'&&key===1
 const orig=obj[key]
 editor={n,el,obj,key,slot,orig,card,numeric}
 el.setAttribute('contenteditable','plaintext-only')
 if(!el.isContentEditable)el.setAttribute('contenteditable','true')
 el.setAttribute('role','textbox');el.setAttribute('aria-label',({title:'卡片标题',text:'卡片正文',url:'网址',unit:'单位',now:'当前值',total:'目标值',label:n.type==='goal'?'必要条件':'清单项'})[key])
 if(cell)el.setAttribute('aria-label',cellLabel(n,+idx,key))
 el.setAttribute('inputmode',numeric||chartVal?'decimal':key==='url'?'url':'text')
 el.spellcheck=false
 document.body.classList.add('writing');$('#finishText').hidden=false
 card.classList.add('typing');el.textContent=String(orig);el.focus({preventScroll:true})
 const sel=window.getSelection(),range=document.createRange()
 let at=null
 if(e&&document.caretRangeFromPoint)at=document.caretRangeFromPoint(e.clientX,e.clientY)
 const hit=!!at&&el.contains(at.startContainer)
 if(hit){range.setStart(at.startContainer,at.startOffset);range.collapse(true)}
 else{
   range.selectNodeContents(el)
   // A point outside the clipped text must not send the caret thousands of
   // lines away. Menu/keyboard entry still edits at the end of the field.
   if(!numeric)range.collapse(!!e&&el.offsetHeight>card.offsetHeight)
 }
 sel.removeAllRanges();sel.addRange(range)
 const scroll=card.querySelector('.cardContent')
 if(scroll){
   // Scroll to the insertion point, never the end of a long paragraph.
   if(!hit&&!e&&key==='text'&&el.offsetHeight>scroll.clientHeight)scroll.scrollTop=scroll.scrollHeight
   const y=range.getBoundingClientRect(),c=scroll.getBoundingClientRect()
   const zoom=Math.max(.06,positions.get(n.id)?.s||1)
   if(y.height&&y.top>c.top-c.height&&y.bottom<c.bottom+c.height){
     if(y.bottom>c.bottom)scroll.scrollTop+=(y.bottom-c.bottom+4)/zoom
     else if(y.top<c.top)scroll.scrollTop-=(c.top-y.top+4)/zoom
   }
 }
 if(cell){
   const container=el.closest('.dataScroll'),cellRect=el.getBoundingClientRect(),viewport=container.getBoundingClientRect(),zoom=Math.max(.06,positions.get(n.id)?.s||1)
   if(cellRect.right>viewport.right-5)container.scrollLeft+=(cellRect.right-viewport.right+6)/zoom
   if(cellRect.left<viewport.left+4)container.scrollLeft-=(viewport.left+6-cellRect.left)/zoom
 }
 el.oninput=()=>{
   if(!editor||el!==editor.el)return
   let value=(el.childElementCount===0?el.textContent:el.innerText).replace(/\r/g,'')
   if(el.childNodes.length===1&&el.firstChild.nodeName==='BR')value=''
   if(key!=='text')value=value.replace(/\n/g,' ')
   remember(el)
   obj[key]=numeric?num(value):value
   card._last=null
   if(chartVal||cell&&n.type!=='table')updatePlot(n,card)
   if(numeric){
     const m=metrics(b,n)
     const old=card.querySelector('.readout');if(old)old.outerHTML=donut(m)
     const badge=el.parentElement.previousElementSibling?.querySelector('.badge')
     if(badge)badge.textContent=gapLabel(m.parts[+idx])
     const bar=card.querySelector('[data-fixed="'+idx+'"]')
     if(bar)bar.outerHTML=fixedMeter(m.parts[+idx],+idx)
     syncConditions()
   }
   const picked=$('#selection .picked .ellipsis');if(picked)picked.textContent=surfaceTitle(n)
   requestLayout();deferSave()
 }
 el.onpaste=ev=>{
   if(ev.clipboardData.files.length){ev.preventDefault();ev.stopPropagation();const fs=[...ev.clipboardData.files];finishInline();addFiles(fs);return}
   if(cell&&pasteCells(n,+idx,key,ev))return
   if(el.contentEditable==='true'){
     ev.preventDefault();document.execCommand('insertText',false,ev.clipboardData.getData('text/plain'))
   }
 }
 el.onkeydown=ev=>{
   ev.stopPropagation()
   if(ev.isComposing||ev.keyCode===229)return
   if(ev.key==='Escape'){ev.preventDefault();finishInline(true);return}
   if(ev.key==='Backspace'&&key==='label'&&!obj.label&&!el.innerText.trim()){
     ev.preventDefault();finishInline();remember();releaseRow(n,n.rows[+idx]);n.rows.splice(+idx,1);renderCards();save();return
   }
   if(cell&&['Tab','Enter'].includes(ev.key)){
     ev.preventDefault();finishInline();advanceCell(n,+idx,key,ev);return
   }
   if(ev.key==='Enter'&&(key!=='text'||ev.ctrlKey||ev.metaKey)){
     ev.preventDefault();finishInline()
     if(key==='title'&&n.type==='note')editHere(n,'text')
     else if(key==='label'||key==='title'&&['goal','list'].includes(n.type))inlineRow(n)
     else if(key==='title'&&n.type==='link')editHere(n,'url')
     else card.focus({preventScroll:true})
   }
 }
 el.onblur=()=>{if(editor?.el===el)finishInline()}
 layout()
}
function finishInline(revert=false){
 if(!editor)return
 const {n,obj,el,key,orig,card}=editor
 editor=null;el.onblur=el.oninput=el.onkeydown=el.onpaste=null
 if(revert)obj[key]=orig
 el.removeAttribute('contenteditable');el.removeAttribute('role');el.removeAttribute('aria-label')
 el.textContent=String(obj[key]??'')
 document.body.classList.remove('writing');$('#finishText').hidden=true
 card.classList.remove('typing');lastField=null;card.ariaLabel=card._faceTitle=surfaceTitle(n)
 const picked=$('#selection .picked .ellipsis');if(picked)picked.textContent=surfaceTitle(n)
 layout();save()
 // Let the pointer finish its click before refreshing linked content.
 const refresh=()=>{
   if(!ready||!b.items.includes(n))return
   if(gesture){setTimeout(refresh,80);return}
   if(card._last===null)renderCards()
 }
 setTimeout(refresh,45)
}


// Card-local axes in the camera plane, including depth.
function planeAt(cam,center,s,w,h){
 const ax=Math.cos(cam.tiltY),bx=Math.sin(cam.tiltY),ay=Math.cos(cam.tiltX),by=Math.sin(cam.tiltX)
 const X={x:ax*s,y:by*bx*s,z:-ay*bx*s},Y={x:0,y:ay*s,z:by*s}
 function offset(u,v){return {x:X.x*u+Y.x*v,y:X.y*u+Y.y*v,z:X.z*u+Y.z*v}}
 function screen(u,v){
   const d=offset(u-w/2,v-h/2),z=center.d+d.z,k=cam.focal/Math.max(1,cam.focal-z)
   return {x:cam.cx+(center.dx+d.x)*k,y:cam.cy+(center.dy+d.y)*k,dx:center.dx+d.x,dy:center.dy+d.y,d:z,s:k*s}
 }
 function local(p){
   const k=(p.x-cam.cx)/cam.focal,l=(p.y-cam.cy)/cam.focal
   const A=X.x+k*X.z,B=Y.x+k*Y.z,C=X.y+l*X.z,D=Y.y+l*Y.z
   const u=k*(cam.focal-center.d)-center.dx,v=l*(cam.focal-center.d)-center.dy
   const det=A*D-B*C
   if(Math.abs(det)<s*s*.03)return {x:w/2+(p.x-center.x)/center.s,y:h/2+(p.y-center.y)/center.s}
   return {x:w/2+(u*D-B*v)/det,y:h/2+(A*v-u*C)/det}
 }
 function moved(dw,dh){
   const d=offset(dw/2,dh/2),z=center.d+d.z,k=cam.focal/Math.max(1,cam.focal-z)
   return cam.atDepth(cam.cx+(center.dx+d.x)*k,cam.cy+(center.dy+d.y)*k,z)
 }
 return {screen,local,moved,w,h}
}
function planeFor(n,cam=cameraNow){
 const el=elements.get(n.id)
 const p=positions.get(n.id),face=p.back||p.inkBack?cam.opposite():cam
 const plane=planeAt(freeInk(n)?{...cam,tiltX:0,tiltY:0}:face,p.surface||p,b.view.s,el.offsetWidth,el.offsetHeight)
 if(n.inkOwner){
   const x=n.x,y=n.y,z=depth(n)
   plane.moved=(dw,dh)=>({x:x+dw/2,y:y+dh/2,z})
 }else if(p.back){
   const moved=plane.moved
   plane.moved=(dw,dh)=>{const mid=moved(dw,dh);mid.z+=p.inset;return mid}
 }
 return plane
}
let lastGrip=null
function initResize(g){
 const n=g.node
 g.plane=planeFor(n,g.cam);g.at=g.plane.local(g.start)
 g.w=g.plane.w;g.h=g.plane.h
 g.startCard={...n}
 g.limit=prefs().cardLimit
 // The unit is locked for this drag even if the camera has to move at an edge.
 g.unit=prefs().stepResize?Math.min(g.limit,prefs().resizeStep):1
 if(panel)closePanel()
 selected=new Set([n.id]);toolsState();highlight()
 stage.classList.add('sizing')
}
// Keep an untouched axis and the starting size exact. At a step boundary a
// small dead band prevents alternating sizes under a resting finger.
function snappedSide(start,delta,last,min,g){
 const {unit,limit}=g
 if(Math.abs(delta)<.5)return Math.min(start,limit)
 if(unit===1)return clamp(Math.round(start+delta),min,limit)
 if(Math.abs(delta)<unit*.5&&start+delta>min&&start+delta<limit)return Math.min(start,limit)
 const raw=start+delta
 if(raw<=min)return min
 if(raw>=limit)return limit
 if(Math.abs(raw-last)<unit*.56)return last
 return clamp(Math.round(raw/unit)*unit,min,limit)
}
function growCard(g,p){
 const n=g.node,origin=g.plane,q=origin.local(p),el=elements.get(n.id)
 const w=snappedSide(origin.w,q.x-g.at.x,g.w,n.type==='pen'?36:n.cells||n.type==='goal'?220:144,g)
 const h=snappedSide(origin.h,q.y-g.at.y,g.h,n.type==='pen'?25:n.type==='image'?140:n.type==='goal'?108:62,g)
 const measure=w+' × '+h+(w===g.limit||h===g.limit?' · 上限':'')
 if(el.dataset.measure!==measure)el.dataset.measure=measure
 if(w===g.w&&h===g.h)return
 if(!g.changed){
   g.historyBefore={undo:undoStack.slice(),redo:redoStack}
   remember();g.changed=true
   g.entry=undoStack[undoStack.length-1]
 }
 g.w=w;g.h=h
 const mid=origin.moved(w-origin.w,h-origin.h)
 n.x=bound(mid.x);n.y=bound(mid.y)
 if(b.view.three&&b.view.gap>0&&!n.parent)n.shift=clamp(mid.z/b.view.gap-n.z,-50,50)
 if(n.type==='group'||n.type==='pen'){
   n.w=w;n.h=h;n.autoText=false;n.manualSize=true
 }else{
   n.size={w,h};el.classList.add('sized');el.classList.toggle('memoTiny',h<122)
 }
 el.style.width=w+'px';el.style.height=h+'px'
 adjustInk(n);g.reframe=true;requestLayout()
}
function endResize(g){
 const n=g.node,now=performance.now()
 if(g.changed&&g.w===g.plane.w&&g.h===g.plane.h){
   // Reversing all steps also restores automatic sizing.
   for(const k of ['size','shift','manualSize','autoText'])if(!(k in g.startCard))delete n[k]
   Object.assign(n,g.startCard)
   if(undoStack[undoStack.length-1]===g.entry){
     undoStack=g.historyBefore.undo;redoStack=g.historyBefore.redo
   }
   Object.assign(b.view,canvasFrame(g.view));controls();renderCards()
 }
 if(!g.moved&&lastGrip?.id===n.id&&now-lastGrip.time<350&&n.type!=='group'&&n.type!=='pen'){
   remember();delete n.size;renderCards();lastGrip=null
 }else lastGrip=g.moved?null:{id:n.id,time:now}
 delete elements.get(n.id).dataset.measure;layout();save()
}
