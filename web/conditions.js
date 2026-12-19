
'use strict'
// A packed card keeps its id, formatting, handwritten notes and incoming links.
// The goal row owns its editable label and completion state until it is released.
const canPackCondition=n=>n&&!n.box&&!n.conditionOf&&['plain','list','progress'].includes(n.type)
function conditionAccepts(goal,card){
 return goal?.type==='goal'&&canPackCondition(card)&&!goal.box&&!goal.conditionOf&&
   !goal.rows.some(r=>r.cardId===card.id)&&!depends(b,card,goal.id)
}
function writeCondition(card,r){
 card.conditionWeight=r.weight||1
 if(card.type==='plain'){
   card.text=r.label
   card.conditionDone=!!r.done
 }else if(card.type==='progress'){
   card.title=r.label
   card.conditionTotal=r.total
   card.conditionUnit=r.unit
   card.conditionNow=r.now
   card.progress=r.total>0?clamp(100*r.now/r.total,0,100):0
 }
}
function syncConditions(){
 if(!b)return
 const contained=new Map()
 for(const card of b.items)if(card.conditionOf)contained.set(card.id,card)
 if(!contained.size)return
 for(const goal of b.items)if(goal.type==='goal'){
   for(const r of goal.rows){
     const card=contained.get(r.cardId)
     if(card?.conditionOf===goal.id)writeCondition(card,r)
   }
 }
}
function addConditionCard(goal,card){
 const list=card.type==='list',number=card.type==='progress'
 // Reuse an existing link when a meter or list is dropped into its goal.
 // This preserves the original weight, order and line annotation.
 let r=goal.rows.find(t=>t.kind==='ref'&&t.ref===card.id&&!t.cardId)
 if(!r){
   r=row(list?'ref':number?'number':'check',card.type==='plain'?card.text:card.title)
   r.weight=val(card.conditionWeight,1,100,1)
   if(list)r.ref=card.id
   else if(!number)r.done=!!card.conditionDone
   goal.rows.push(r)
 }
 if(number){
   const sum=card.conditionTotal,now=card.conditionNow,percent=card.progress||0
   r.kind='number';r.ref='';r.label=card.title
   r.total=sum>0?sum:meterSegments(card.segments)||100
   r.unit=card.conditionUnit||''
   const prior=sum>0?Math.min(100,now*100/sum):0
   if(sum===0&&percent===0)r.total=0
   r.now=Number.isFinite(now)&&Math.abs(prior-percent)<1e-8?now:+(r.total*percent/100).toPrecision(12)
 }
 if(number||list)adoptGoalLine(goal,card,r)
 card.parent=null
 card.conditionOf=goal.id
 r.cardId=card.id
}
function storeConditions(goal,items,remembered){
 if(!items.length||!items.every(card=>conditionAccepts(goal,card)))return false
 if(items.some(n=>n._lazy)){
   const owner=b
   Promise.all(items.map(n=>materialize(n,owner))).then(ok=>{
     if(owner===b&&ok.every(Boolean)&&here(goal.id)===goal&&items.every(n=>here(n.id)===n))storeConditions(goal,items,remembered)
   })
   return true
 }
 endTyping()
 if(!remembered)remember()
 for(const card of items)addConditionCard(goal,card)
 changeMode('select');renderCards();pickCard(goal);save()
 const list=elements.get(goal.id)?.querySelector('.cardContent')
 if(list)list.scrollTop=list.scrollHeight
 toast(`${uiText('已加入')} `+items.length+` ${uiText('项必要条件')}`)
 return true
}
function goalDropAt(g,p){
 if(!g.moving?.length||!g.moving.every(t=>canPackCondition(t.n))||!document.elementsFromPoint)return null
 const at=stage.getBoundingClientRect()
 for(const el of document.elementsFromPoint(p.x+at.left,p.y+at.top)){
   if(!el.matches('article.goal,article.module'))continue
   if(el.classList.contains('module'))return null
   const goal=here(el.dataset.id)
   return g.moving.every(t=>conditionAccepts(goal,t.n))?goal:null
 }
 return null
}
function dropInGoal(g,p){
 const goal=goalDropAt(g,p)
 return !!goal&&storeConditions(goal,g.moving.map(t=>t.n),true)
}
function conditionPosition(goal,card,point){
 const cam=cameraForView(),a=positions.get(goal.id)
 const baseX=a?.x??cam.cx,baseY=a?.y??cam.cy
 const scale=a?.s||b.view.s
 const halfW=(card.size?.w||elements.get(card.id)?.offsetWidth||280)*scale/2
 const halfH=(card.size?.h||elements.get(card.id)?.offsetHeight||Math.max(180,95+44*card.rows.length))*scale/2
 const gap=Math.max(36,prefs().snap?gridPitch(b.view.s):0)*scale
 const halfGoal=(elements.get(goal.id)?.offsetWidth||goal.size?.w||308)*scale/2
 const x=point?.x??baseX+halfGoal+halfW+gap
 let y=point?.y??baseY
 // Only automatic placement searches for a free slot. A drag uses the drop point.
 if(!point){
   const occupied=[]
   for(const n of b.items){
     if(n===goal||n===card||!visibleItem(n)||n.type==='group')continue
     const p=positions.get(n.id)||cam.project(n.x,n.y,depth(n))
     const w=(elements.get(n.id)?.offsetWidth||shownSize(n)?.w||280)*p.s/2
     if(Math.abs(x-p.x)>=w+halfW+gap)continue
     const h=(elements.get(n.id)?.offsetHeight||shownSize(n)?.h||Math.max(180,95+44*n.rows.length))*p.s/2
     occupied.push([p.y-h-halfH-gap,p.y+h+halfH+gap])
   }
   for(const [lo,hi] of occupied.sort((a,b)=>a[0]-b[0])){
     if(y<=lo)break
     if(y<hi)y=hi
   }
 }
 const pos=cam.atDepth(x,y,a?.d||0)
 const position=b.view.three?dropOnPlane(cam,x,y,depth(card),pos):pos
 card.x=bound(position.x);card.y=bound(position.y)
}
// Used by the editor when the parent/row is deleted or its type is changed.
function releaseCondition(goal,r){
 if(!r?.cardId)return null
 const card=here(r.cardId)
 delete r.cardId
 if(!card||card.conditionOf!==goal.id)return null
 writeCondition(card,r)
 card.conditionOf=null;card.parent=null
 if(card.segments)snapMeter(card)
 if(card.title)nameNewCard(card,titlePool(b,card.id))
 conditionPosition(goal,card)
 return card
}
function conditionAsCard(goal,r){
 const stored=releaseCondition(goal,r)
 if(stored)return stored
 const ref=r.kind==='ref'&&here(r.ref)
 if(ref&&!ref.box&&!ref.conditionOf)return ref
 const card=make(r.kind==='number'?'progress':ref?'goal':'list',goal.x,goal.y)
 card.conditionWeight=r.weight||1
 if(card.type==='progress')writeCondition(card,r)
 else if(ref){card.title=titleOf(ref);card.rows=[{...r}]}
 else card.rows=[{...row('check',r.label),done:!!r.done}]
 if(card.title)nameNewCard(card,titlePool(b))
 b.items.push(card)
 return card
}
function extractCondition(goal,i,point){
 if(goal?.type!=='goal'||!goal.rows[i])return
 const r=goal.rows[i]
 // Unpacking a stored card or locating its current target adds no card.
 // A free-form row needs space for its newly created card.
 const stored=r.cardId&&here(r.cardId)?.conditionOf===goal.id
 const ref=r.kind==='ref'&&here(r.ref)
 // An already linked meter belongs on its original canvas or in its
 // existing host. The editor's extract button is not an unlink command.
 if(!stored&&ref?.type==='progress'&&(!point||ref.box||ref.conditionOf))return focusResult(ref.id)
 const existing=!stored&&ref&&!ref.box&&!ref.conditionOf?ref:null
 if(!stored&&!existing&&!canFitCards(b,1))return
 endTyping();remember()
 const card=conditionAsCard(goal,r)
 if(card.type==='progress'){
   // Retain the same weighted slot and line metadata. Deleting a row or
   // changing its type calls releaseCondition directly, without relinking.
   r.kind='ref';r.ref=card.id;delete r.cardId
   adoptGoalLine(goal,card,r)
 }else goal.rows.splice(i,1)
 // An ordinary link can already own a position. Keep it when detaching by tap.
 if(card!==existing||point){
   if(point)card.parent=null
   conditionPosition(goal,card,point)
 }
 changeMode('select');renderCards();pickCard(card)
 if(card!==existing||point){
   const snapped=snapCard(card)
   if(separateCards([card])||snapped)layout()
 }
 if(!point&&card===existing)focusOn(card)
 else revealNew(card)
 save();animateEntry(card)
 toast(card.type==='progress'?uiText('已取出，仍关联目标'):existing===card?uiText('已移除关联并定位原卡片'):uiText('已取出为独立卡片'))
}
function conditionMenu(n){
 const attrs=`data-id="${esc(n.id)}"`
 if(n.type==='goal')return item('numericProgress','progress',uiText('添加数值条件'),attrs)+
   item('newTask','plus',uiText('添加必要条件'),attrs)+item('chooseCondition','insert',uiText('从卡片添加'),attrs)
 if(!canPackCondition(n)||!b.items.some(goal=>conditionAccepts(goal,n)))return ''
 return item('chooseCondition','target',uiText('放入目标'),attrs)
}
function showConditionPicker(n,source){
 const picking=n.type==='goal'
 const targets=b.items.filter(c=>picking?conditionAccepts(n,c):conditionAccepts(c,n))
 if(!targets.length){toast(picking?uiText('画布上还没有可加入的文字、待办或进度条卡片'):uiText('请先在画布上创建目标'));return}
 const heading=picking?uiText('选择必要条件'):uiText('放入目标')
 const html=targets.map(c=>item('packCondition',c.type,`<span class="ellipsis">${esc(titleOf(c))}</span>`,`data-id="${esc(picking?n.id:c.id)}" data-card="${esc(picking?c.id:n.id)}"`)).join('')
 showConditionMenu(n,heading,html,source)
}
function showConditionMenu(n,heading,html,source){
 const anchor=source&&source.isConnected&&!menu.contains(source)?source:elements.get(n.id)
 const rect=anchor?.getBoundingClientRect()
 menu.hidden=false;menuCard=n.id;menu.className='float context'
 menu.innerHTML=`<div class="menuTitle"><b>${heading}</b>${btn('dismiss','close',uiText('关闭菜单'))}</div>${html}`
 menu.scrollTop=0
 const left=rect?rect.left+12:(innerWidth-menu.offsetWidth)/2
 const top=rect?(rect.height>64?rect.top+25:rect.bottom+4):(innerHeight-menu.offsetHeight)/2
 positionMenu(left,top+menu.offsetHeight+8<innerHeight?top:Math.max(8,(rect?.top||top)-menu.offsetHeight-4))
}
function reorderCondition(n,from,to){
 if(!n?.rows[from]||!n.rows[to]||from===to)return
 endTyping();remember()
 const [moved]=n.rows.splice(from,1)
 n.rows.splice(to,0,moved)
 renderCards()
 const editing=panel==='edit'&&current()===n
 if(editing)renderPanel(true)
 const target=editing?drawer.querySelector(`[data-row="${to}"]`):elements.get(n.id)?.querySelector(`[data-ordinal="${to}"]`)
 const viewport=editing?$('#panelBody'):target?.closest('.cardContent')
 if(viewport&&target){
   const rect=target.getBoundingClientRect(),v=viewport.getBoundingClientRect()
   const factor=editing?1:Math.max(.06,positions.get(n.id)?.s||1)
   if(rect.top<v.top)viewport.scrollTop+=(rect.top-v.top-10)/factor
   else if(rect.bottom>v.bottom)viewport.scrollTop+=(rect.bottom-v.bottom+10)/factor
 }
 save()
}
function conditionEditorButtons(n,i){
 const attrs=`data-id="${esc(n.id)}" data-index="${i}"`
 const up=btn('moveCondition','conditionUp',(uiLocale==='en'?'Move up item '+(i+1):`${uiText('上移第')} `+(i+1)+` ${uiText('项')}`),'iconbtn',attrs+` data-to="${i-1}"`+(i===0?' disabled':''))
 const down=btn('moveCondition','down',(uiLocale==='en'?'Move down item '+(i+1):`${uiText('下移第')} `+(i+1)+` ${uiText('项')}`),'iconbtn',attrs+` data-to="${i+1}"`+(i===n.rows.length-1?' disabled':''))
 const stored=n.rows[i],outsideMeter=stored.kind==='ref'&&!stored.cardId&&here(stored.ref)?.type==='progress'
 const extract=n.type==='goal'&&!outsideMeter?action('extractCondition','unbox',uiText('取出为卡片'),'textbtn',attrs):''
 return `<div class="conditionEditButtons">${n.rows.length>1?up+down:''}${extract}</div>`
}
function conditionRow(p,i,n,bodyHtml){
 const goal=n.type==='goal',attrs=`data-id="${esc(n.id)}" data-index="${i}"`
 const title=goal?uiText('拖动排序或拖出为卡片，点按调整顺序'):uiText('拖动排序，点按调整顺序')
 // A one-task card remains checkable inside its goal. Its label still opens
 // the original list, so editing or adding another task keeps the same id.
 if(p.ref?.type==='list'&&p.r.cardId===p.ref.id&&p.ref.rows.length===1){
   const list=p.ref,key=esc(list.id),label=list.title.trim()||list.rows[0].label.trim()||uiText('待办事项')
   bodyHtml=`<div class="task ${p.complete?'finished':''}">${checkbox(p.complete,`data-id="${key}" data-index="0"`)}<button class="followRef ellipsis" data-a="follow" data-id="${key}" title="${uiText('打开待办事项')}">${esc(label)}</button></div>`
 }
 const handle=btn('conditionOrder','sixDots',title,'conditionHandle',attrs)
 const extract=goal?btn('extractCondition','unbox',`${uiText('取出第')} `+(i+1)+` ${uiText('项为卡片')}`,'conditionExtract',attrs):''
 return `<div class="conditionTile${goal?' goalTile':''}" data-ordinal="${i}">${handle}<div class="conditionText">${bodyHtml}</div>${extract}</div>`
}
// Hidden progress links still own row indices. Use visible positions only
// for gesture math and present the underlying ordinal to each model action.
function conditionSlots(n){
 return Array.from(elements.get(n.id)?.querySelectorAll('.conditionTile')||[],tile=>+tile.dataset.ordinal)
}
function orderMenu(n,i,el){
 const slots=conditionSlots(n),at=slots.indexOf(i)
 if(at<0)return
 const attrs=`data-id="${esc(n.id)}" data-index="${i}"`
 const move=(icon,s,to)=>item('moveCondition',icon,s,attrs+` data-to="${to}"`)
 let html=''
 if(at>1)html+=move('conditionUp',uiText('移到最上方'),slots[0])
 if(at>0)html+=move('conditionUp',uiText('向上移动'),slots[at-1])
 if(at<slots.length-1)html+=move('down',uiText('向下移动'),slots[at+1])
 if(at<slots.length-2)html+=move('down',uiText('移到最下方'),slots[slots.length-1])
 if(n.type==='goal')html+=item('extractCondition','unbox',uiText('取出为卡片'),attrs)
 if(!html){toast(uiText('添加更多待办事项后可以调整顺序'));return}
 showConditionMenu(n,(uiLocale==='en'?'Item '+(at+1):`${uiText('第')} `+(at+1)+` ${uiText('项')}`),html,el)
}
function conditionAction(act,d,el){
 const n=d.id&&here(d.id),i=+d.index
 switch(act){
 case 'meterSteps':if(n?.type==='progress'&&!n.conditionOf)showMeterSteps(n,el);return true
 case 'setMeterStep':{
   const count=Number(d.steps)
   if(n?.type!=='progress'||n.conditionOf||(count!==0&&!meterSegments(count))||meterSegments(n.segments)===count)return true
   endTyping();remember()
   if(count){n.segments=count;snapMeter(n)}
   else delete n.segments
   refreshCharts(n);renderCards();save();return true
 }
 case 'linkMeterGoal':if(n?.type==='progress'&&!n.conditionOf)showMeterGoals(n,el);return true
 case 'toggleMeterGoal':{
   const goal=here(d.goal)
   if(n?.type!=='progress'||n.conditionOf||goal?.type!=='goal')return true
   endTyping();remember()
   toggleMeterGoal(goal,n)
   renderCards();save();return true
 }
 case 'newMeterGoal':{
   if(n?.type!=='progress'||n.conditionOf||!canFitCards(b,1))return true
   endTyping();remember()
   const goal=spawn('goal',null,{title:n.title})
   toggleMeterGoal(goal,n)
   renderCards();revealNew(goal);pickCard(goal);editHere(goal,'title');save()
   return true
 }
 case 'chooseCondition':if(n)showConditionPicker(n,el);return true
 case 'packCondition':if(n)storeConditions(n,[here(d.card)],false);return true
 case 'conditionOrder':if(n?.rows[i])orderMenu(n,i,el);return true
 case 'moveCondition':if(n)reorderCondition(n,i,+d.to);return true
 case 'extractCondition':extractCondition(n,i);return true
 }
 return false
}


function setupConditions(){
 let drag=null,raf=0
 function clear(){
   if(!drag)return
   cancelAnimationFrame(raf);raf=0
   drag.source.classList.remove('conditionSource')
   drag.marker?.classList.remove('putBefore','putAfter')
   drag.ghost?.remove()
   drag=null
 }
 // Use the inverse card plane for hit testing in both perspectives. A pointer
 // need not remain over a narrow row while dragging vertically on a phone.
 function update(){
   if(!drag?.ghost)return
   const g=drag,card=g.card
   if(!card.isConnected||here(g.n.id)!==g.n||!positions.has(g.n.id)){clear();return}
   const plane=planeFor(g.n),local=plane.local(localPoint(g))
   const x=local.x,y=local.y,rect=g.scroll.getBoundingClientRect()
   g.out=g.n.type==='goal'&&(x< -14||x>plane.w+14||y< -22||y>plane.h+22)
   g.marker?.classList.remove('putBefore','putAfter')
   g.marker=null
   const scale=Math.max(.06,positions.get(g.n.id).s)
   const dy=Math.min(15,Math.max(-15,g.clientY<rect.top+28?(g.clientY-rect.top-28)/2:g.clientY>rect.bottom-28?(g.clientY-rect.bottom+28)/2:0))
   if(!g.out&&dy&&g.scroll.scrollHeight>g.scroll.clientHeight+2){
     const top=g.scroll.scrollTop
     g.scroll.scrollTop+=dy/scale
     if(top!==g.scroll.scrollTop&&!raf)raf=requestAnimationFrame(()=>{raf=0;update()})
   }
   if(!g.out){
     let target=0
     for(const tile of card.querySelectorAll('.conditionTile')){
       if(tile===g.source)continue
       const rect=tile.getBoundingClientRect()
       const center=plane.local(localPoint({clientX:(rect.left+rect.right)/2,clientY:(rect.top+rect.bottom)/2}))
       if(y>center.y)target++
     }
     g.rank=clamp(target,0,g.slots.length-1)
     g.to=g.slots[g.rank]
     if(g.to!==g.from){
       g.marker=card.querySelector(`[data-ordinal="${g.to}"]`)
       g.marker?.classList.add(g.to<g.from?'putBefore':'putAfter')
     }
   }
   g.ghost.classList.toggle('conditionLift',g.out)
   g.ghost.querySelector('small').textContent=g.out?uiText('松开取出'):(uiLocale==='en'?'Item '+(g.rank+1):`${uiText('第')} `+(g.rank+1)+` ${uiText('项')}`)
   g.ghost.style.left=clamp(g.clientX-22,6,Math.max(6,innerWidth-g.ghost.offsetWidth-6))+'px'
   g.ghost.style.top=clamp(g.clientY-54,6,Math.max(6,innerHeight-g.ghost.offsetHeight-6))+'px'
 }
 function begin(e){
   const handle=e.target.closest('.conditionHandle')
   if(!handle||e.button!==0||mode!=='select'||customLayout||gesture||heldSpace||drag)return
   const n=here(handle.dataset.id),from=+handle.dataset.index
   if(!n?.rows[from]||!selected.has(n.id))return
   e.stopPropagation();stopOrbit();cancelHold()
   drag={n,from,to:from,slots:conditionSlots(n),entry:n.rows[from],startX:e.clientX,startY:e.clientY,clientX:e.clientX,clientY:e.clientY,
     id:e.pointerId,handle,card:elements.get(n.id),scroll:handle.closest('.cardContent'),source:handle.closest('.conditionTile')}
 }
 function move(e){
   const g=drag
   if(!g||g.id!==e.pointerId)return
   g.clientX=e.clientX;g.clientY=e.clientY
   if(!g.ghost){
     if(Math.hypot(g.clientX-g.startX,g.clientY-g.startY)<6)return
     try{stage.setPointerCapture(g.id)}catch{}
     const label=metrics(b,g.n).parts[g.from]?.label||(uiLocale==='en'?'Item '+(g.from+1):`${uiText('第')} `+(g.from+1)+` ${uiText('项')}`)
     const ghost=g.ghost=document.createElement('div')
     ghost.className='conditionGhost'
     ghost.innerHTML=`${ic('sixDots',16)}<span class="ellipsis">${esc(label)}</span><small></small>`
     document.body.append(ghost);g.source.classList.add('conditionSource')
   }
   e.preventDefault();e.stopPropagation();update()
 }
 function finish(e){
   const g=drag
   if(!g||g.id!==e.pointerId)return
   if(!g.ghost){clear();return}
   e.preventDefault();e.stopPropagation();pauseClick()
   g.clientX=e.clientX;g.clientY=e.clientY;update()
   if(!drag)return
   clear()
   if(g.n.rows[g.from]!==g.entry)return
   if(g.out)extractCondition(g.n,g.from,localPoint(e))
   else reorderCondition(g.n,g.from,g.to)
 }
 stage.addEventListener('pointerdown',begin,true)
 const fromPointer=fn=>e=>{if(drag?.touchId==null)fn(e)}
 window.addEventListener('pointermove',fromPointer(move),{capture:true,passive:false})
 window.addEventListener('pointerup',fromPointer(finish),true)
 window.addEventListener('pointercancel',fromPointer(e=>{if(drag?.id===e.pointerId)clear()}),true)
 // Some WebViews cancel a pointer when it crosses a scrollable card.
 // Once touchstart is present let that finger own the drag until release.
 function onFinger(e){
   for(const t of Array.from(e.changedTouches)){
     if(e.type==='touchstart'){
       if(!drag&&t.target.closest?.('.conditionHandle')){
         begin({button:0,pointerId:'row'+t.identifier,clientX:t.clientX,clientY:t.clientY,target:t.target,stopPropagation:()=>e.stopPropagation()})
       }
       if(drag&&drag.touchId==null&&drag.handle.contains(t.target))drag.touchId=t.identifier
       continue
     }
     if(!drag||drag.touchId!==t.identifier)continue
     if(e.type==='touchcancel'){clear();return}
     const event={pointerId:drag.id,clientX:t.clientX,clientY:t.clientY,stopPropagation:()=>e.stopPropagation(),preventDefault:()=>{if(e.cancelable)e.preventDefault()}}
     if(e.type==='touchmove')move(event)
     else finish(event)
   }
 }
 for(const type of ['touchstart','touchmove','touchend','touchcancel'])stage.addEventListener(type,onFinger,{capture:true,passive:false})
 window.addEventListener('blur',clear)
 stage.addEventListener('contextmenu',e=>{
   if(drag||e.target.closest('.conditionHandle')){e.preventDefault();e.stopPropagation()}
 },true)
 window.addEventListener('keydown',e=>{
   if(drag&&e.key==='Escape'){e.preventDefault();e.stopPropagation();clear();return}
   const target=e.target.closest?.('.conditionHandle')
   if(!target||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault();e.stopPropagation()
   const n=here(target.dataset.id),i=+target.dataset.index
   if(!n?.rows[i])return
   const slots=conditionSlots(n),at=slots.indexOf(i),j=slots[at+(e.key==='ArrowUp'?-1:1)]
   if(at<0||j===undefined)return
   reorderCondition(n,i,j)
   elements.get(n.id)?.querySelector(`.conditionHandle[data-index="${j}"]`)?.focus({preventScroll:true})
 },true)
}
