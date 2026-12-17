
'use strict'
function convertMenu(n){
 if(n.type!=='plain')return ''
 const d=`data-id="${n.id}"`
 return item('convertTodo','list','转为待办',d)+item('convertProgress','progress','转为进度条',d)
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
 return `<div class="fixedMeter" data-fixed="${index}" role="progressbar" aria-label="数值条件进度" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100"><i><b style="width:${v}%"></b></i><small>${ratioStr(p.value)}</small></div>`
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
 return `<div class="settingsGrid convertPlain">${action('convertTodo','list','转为待办','settingAction',id)}${action('convertProgress','progress','转为进度条','settingAction',id)}</div>`
}

