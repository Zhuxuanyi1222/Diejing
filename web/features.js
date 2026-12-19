
'use strict'
function convertMenu(n){
 if(n.type!=='plain')return ''
 const d=`data-id="${n.id}"`
 return item('convertTodo','list',uiText('转为待办'),d)+item('convertProgress','progress',uiText('转为进度条'),d)
}
function convertAction(act,d){
 if(!['convertTodo','convertProgress'].includes(act))return false
 const n=here(d.id)
 if(!n||n.type!=='plain'||n.conditionOf)return true
 if(n._lazy){openDetail(n,()=>convertAction(act,d));return true}
 endTyping();remember()
 const text=n.text
 if(act==='convertTodo'){
   n.type='list';n.title=''
   const labels=text.split(/\r?\n/).filter(s=>s.trim())
   n.rows=(labels.length?labels:['']).map(s=>({...row('check',s),done:!!n.conditionDone}))
 }else{
   n.type='progress';n.title=text;nameNewCard(n,titlePool(b,n.id));n.progress=n.conditionDone?100:0
 }
 n.text='';delete n.size
 changeMode('select');renderCards();pickCard(n)
 if(snapCard(n))layout()
 save();animateEntry(n)
 return true
}
function fixedMeter(p,index){
 const v=clamp(p.value*100,0,100)
 return `<div class="fixedMeter" data-fixed="${index}" role="progressbar" aria-label="${uiText('数值条件进度')}" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100"><i><b style="width:${v}%"></b></i><small>${ratioStr(p.value)}</small></div>`
}
function unbindProgress(id){
 const src=here(id)
 if(!src||src.type!=='progress')return
 for(const chart of b.items){
   if(!chart.chartLinks)continue
   chart.chartLinks.forEach((key,i)=>{
     if(key!==id)return
     chart.chartLinks[i]=''
     if(chart.cells[i])chart.cells[i][1]=String(src.progress||0)
   })
 }
}
function gridPitch(s){
 let step=26
 while(step*s<15)step*=2
 while(step*s>34)step/=2
 return step
}
// Match the top-left corner to a drawn grid intersection. All selected
// elements share the translation so their relative spacing remains intact.
function snapCard(n,targets=null){
 if(!prefs()?.snap||!n||!visibleItem(n))return false
 const el=elements.get(n.id),v=b.view
 if(!el)return false
 const step=gridPitch(v.s)
 const delta=coord=>Math.round(coord/step)*step-coord
 const dx=delta(n.x-el.offsetWidth/2),dy=delta(n.y-el.offsetHeight/2)
 const members=targets?null:familyIds([n.id])
 const dest=targets||b.items.filter(t=>members.has(t.id))
 for(const card of dest){
   card.x=bound(card.x+dx);card.y=bound(card.y+dy)
 }
 return dx!==0||dy!==0
}
function releaseRow(goal,r){
 if(r?.cardId)releaseCondition(goal,r)
}
function hoverDestination(g,p){
 const target=portalUnder(g,p)
 if(target){clearHover();elements.get(target.id)?.classList.add('dropReady');return}
 const goal=goalDropAt(g,p)
 if(!goal){hoverBox(g,p);return}
 clearHover()
 elements.get(goal.id)?.classList.add('dropReady')
}
function boardContent(n){
 const id=`data-id="${n.id}"`
 return `<div class="settingsGrid convertPlain">${action('convertTodo','list',uiText('转为待办'),'settingAction',id)}${action('convertProgress','progress',uiText('转为进度条'),'settingAction',id)}</div>`
}

// These actions only appear on progress cards. The existing “放入目标”
// command still packs a card, while a reference keeps it on the canvas.
function meterMenu(card){
 if(card.type!=='progress'||card.conditionOf)return ''
 const attrs=`data-id="${esc(card.id)}"`
 return item('linkMeterGoal','link',uiText('关联目标'),attrs)+item('meterSteps','progress',uiText('拖动步长'),attrs)
}
function showMeterSteps(card,source){
 const count=meterSegments(card.segments)
 const choices=[0,...meterSteps].map(steps=>{
   const text=steps?'1/'+steps:uiText('连续')
   return item('setMeterStep',steps===count?'check':'progress',text,`data-id="${esc(card.id)}" data-steps="${steps}"`)
 }).join('')
 showConditionMenu(card,uiText('拖动步长'),choices,source)
}
function meterLinkIndex(goal,card){
 return goal.rows.findIndex(r=>r.kind==='ref'&&r.ref===card.id)
}
function toggleMeterGoal(goal,card){
 const i=meterLinkIndex(goal,card)
 if(i>=0){goal.rows.splice(i,1);return}
 addLinkedCondition(goal,card)
}
function showMeterGoals(card,source){
 const attrs=`data-id="${esc(card.id)}"`
 const links=b.items.filter(t=>t.type==='goal').map(goal=>{
   const linked=meterLinkIndex(goal,card)>=0
   const label='<span class="ellipsis">'+esc(titleOf(goal))+'</span>'+(linked?'<small>'+uiText('取消关联')+'</small>':'')
   return item('toggleMeterGoal',linked?'check':'target',label,attrs+' data-goal="'+esc(goal.id)+'"')
 }).join('')
 showConditionMenu(card,uiText('关联目标'),links+item('newMeterGoal','plus',uiText('新建目标'),attrs),source)
}
// Refresh just the visible dependent rows while a slider owns the pointer.
// Resolve the reverse reference graph once per drag, including parent goals.
function refreshMeterGoals(card,slider){
 if(!slider._goals){
   const parents=new Map(),index=new Map()
   for(const n of b.items){
     index.set(n.id,n)
     if(n.type==='goal')for(const r of n.rows)if(r.kind==='ref'&&r.ref){
       if(!parents.has(r.ref))parents.set(r.ref,[])
       parents.get(r.ref).push(n.id)
     }
   }
   const affected=new Set([card.id])
   for(const id of affected)for(const parent of parents.get(id)||[])affected.add(parent)
   slider._goals={affected,index}
 }
 const {affected,index}=slider._goals
 if(affected.size===1)return
 const memo=new Map(),previous=layoutIndex
 layoutIndex=index
 try{
   for(const id of affected){
     if(id===card.id)continue
     const goal=index.get(id),el=elements.get(id)
     if(!el||el.hidden||el._lite||!el.querySelector('.readout'))continue
     const m=metrics(b,goal,memo)
     el._last=null
     el.classList.toggle('done',m.complete)
     el.querySelector('.readout').outerHTML=donut(m)
     for(const [i,p] of m.parts.entries())if(p.ref&&affected.has(p.ref.id)&&!hiddenMeterRow(p)){
       const tile=el.querySelector('[data-ordinal="'+i+'"]')
       if(tile)tile.outerHTML=rowHtml(p,i,goal)
     }
   }
 }finally{layoutIndex=previous}
}
