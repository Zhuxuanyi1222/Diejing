
'use strict'
const lineChoices={
 direction:[['forward','正向'],['reverse','反向'],['both','双向'],['none','无箭头']],
 route:[['curve','曲线'],['straight','直线'],['elbow','折线']],
 pattern:[['solid','实线'],['dash','虚线'],['dot','点线']]
}
function styleOf(t){
 const l=t.obj.line||{}
 const safe=cleanLine(l)
 return {direction:t.ref?'none':'forward',pattern:t.ref?'dash':'solid',width:2.5,route:'curve',...safe,color:darkMode()?'#c2c7d0':'#515966'}
}
function relations(){
 const lines=b.edges.map(e=>({a:e.a,b:e.b,ref:false,obj:e}))
 for(const n of b.items)for(const r of n.rows){
   if(r.kind==='ref'&&r.ref&&here(r.ref))lines.push({a:n.id,b:r.ref,ref:true,obj:r})
 }
 return lines
}
const keyOf=t=>[t.ref?'r':'l',t.a,t.b].join(':')
const relationsFor=n=>relations().filter(t=>t.a===n.id||t.b===n.id)
const selectedLine=()=>relations().find(t=>keyOf(t)===lineKey)
let contextOrigin=null,skipInlineTap=''
let eatRelease=false,lineKey='',menuCard='',holdTimer,rotationFrame=0,lastAngleTime=0,wirePoint=null,secondTap=null
function attachControls(){
 icons.memo='M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM7 8h10M7 12h6'
 icons.contextBack='m14 6-6 6 6 6'
 icons.play='M7 4l13 8-13 8Z'
 icons.pause='M8 5v14M16 5v14'
 icons.edit='M14 4H5Q3 4 3 6v13q0 2 2 2h13q2 0 2-2v-8M9 15l1-4L19 2l3 3-9 9Z'
 const area=$('#area')
 area.insertAdjacentHTML('beforeend','<div class="float" id="selection" hidden></div><div class="float" id="orbitHud" hidden></div>')
 drawer.setAttribute('aria-label','画布面板')
 stage.addEventListener('contextmenu',e=>{
   if(e.target.closest('[contenteditable],textarea,input'))return
   e.preventDefault()
   if(customLayout||gesture?.touch||rightOrbit||Date.now()<noMenuBefore||mode==='pen'||gesture&&!gesture.node&&e.pointerType!=='mouse')return
   const card=e.target.closest('.card'),wire=e.target.closest('[data-wire]')
   if(menuCard&&!menu.hidden&&e.pointerType==='touch')return
   const target=card?here(card.dataset.id):gesture?.node
   if(e.pointerType==='touch'||gesture?.type==='move')eatRelease=true
   cancelHold();gesture=null;pointers.clear()
   if(wire)openLine(wire.dataset.wire)
   else if(target)cardMenu(target,e.clientX,e.clientY)
   else boardMenu(e.clientX,e.clientY)
 })
 stage.addEventListener('pointermove',e=>{
   if(mode==='connect'&&source&&(!gesture||gesture.type==='wire')){
     wirePoint=localPoint(e);previewWire()
   }
 })
 stage.addEventListener('pointerleave',()=>{if(mode==='connect'){wirePoint=null;previewWire()}})
 menu.addEventListener('contextmenu',e=>e.preventDefault())
 menu.addEventListener('click',e=>{
   // Clicking a separator, padding or scrollbar must not dismiss a picker.
   if(!e.target.closest('[data-a]'))e.stopPropagation()
 })
 document.addEventListener('pointerdown',e=>{
   skipInlineTap='';eatRelease=false
   if(rotationFrame&&!e.target.closest('[data-a=spin]'))stopOrbit()
   if(e.target.closest('#menu'))return
   if(!menu.hidden&&menuCard){
     const trigger=e.target.closest('[data-a]')
     if(trigger?.dataset.a==='cardMenu'&&trigger.dataset.id===menuCard&&menu.classList.contains('cardPopup')){
       clickedMenu='cardMenu';return
     }
     if(trigger?.dataset.a==='insert'&&menuCard==='insert'){clickedMenu='insert';return}
     // The first tap outside dismisses the popup without starting text entry.
     if(e.button===0&&e.target.closest('.card')?.dataset.id===menuCard)skipInlineTap=menuCard
     dismissContext()
   }else contextOrigin=null
 },true)
 document.addEventListener('visibilitychange',()=>{if(document.hidden){stopOrbit();dismissContext()}})
 window.addEventListener('blur',()=>{
   stopOrbit();cancelHold()
   // Native colour pickers temporarily move focus outside the WebView.
   if(!document.activeElement?.closest('#menu.styleMenu input[type=color]'))dismissContext()
 })
 window.addEventListener('resize',dismissContext)
 stage.addEventListener('wheel',dismissContext,{passive:true,capture:true})
 document.addEventListener('keydown',e=>{
   if(e.isComposing||modal.open||!ready)return
   if(!menu.hidden&&menuCard&&menu.classList.contains('styleMenu')){
     if(e.key==='Tab'){
       const controls=[...menu.querySelectorAll('button,input,select')].filter(c=>!c.disabled&&c.offsetWidth)
       const i=controls.indexOf(document.activeElement)
       const next=i<0?(e.shiftKey?controls.length-1:0):(i+(e.shiftKey?-1:1)+controls.length)%controls.length
       e.preventDefault();e.stopImmediatePropagation();controls[next]?.focus();return
     }
     if(e.key==='Escape'&&menu.contains(e.target))e.target.blur()
     else if(e.target.closest('input,select'))return
   }else if(e.target.closest('input,textarea,select,[contenteditable]'))return
   if(!menu.hidden&&menuCard){
     eatRelease=false
     if(e.key==='Escape'){
       e.preventDefault();e.stopImmediatePropagation()
       const origin=contextOrigin
       const id=menuCard
       if(origin&&menu.querySelector('[data-a=contextBack]')&&here(origin.id)){
         cardMenu(here(origin.id),origin.x,origin.y,origin.align)
         menu.querySelector('button:not(.iconbtn)')?.focus({preventScroll:true})
       }else{
         dismissContext()
         elements.get(id)?.focus({preventScroll:true})
       }
       return
     }
     if(['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
       e.preventDefault();e.stopImmediatePropagation()
       const list=[...menu.querySelectorAll('button:not(:disabled)')].filter(el=>el.offsetWidth)
       const index=list.indexOf(document.activeElement)
       const next=e.key==='Home'?0:e.key==='End'?list.length-1:index<0?0:
         (index+(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1)+list.length)%list.length
       list[next]?.focus()
       return
     }
     if(e.key==='Tab'){dismissContext();return}
     if(e.target.closest('#menu')&&(e.key==='Enter'||e.key===' ')){e.stopImmediatePropagation();return}
     if(e.ctrlKey||e.metaKey||['Backspace','Delete','p','v','f'].includes(e.key))dismissContext()
   }
   if(e.key==='Escape'){stopOrbit();menuCard=''}
   if((e.shiftKey&&e.key==='F10')||e.key==='ContextMenu'){
     const id=e.target.closest('.card')?.dataset.id||[...selected][0]
     if(id&&here(id)){e.preventDefault();const r=elements.get(id).getBoundingClientRect();cardMenu(here(id),r.left+26,r.top+26);menu.querySelector('button:not(.iconbtn)')?.focus({preventScroll:true})}
   }
   if(panel==='line'&&(e.key==='Delete'||e.key==='Backspace')){
     e.preventDefault();if(!selectedLine()?.ref)removeLine()
   }
 },true)
}
function cancelHold(){clearTimeout(holdTimer)}
function scheduleMenu(e,node){
 cancelHold()
 if(!node||e.pointerType==='mouse'||gesture?.type!=='move')return
 const origin=gesture,px=e.clientX,py=e.clientY
 holdTimer=setTimeout(()=>{
   if(gesture!==origin||origin.moved||pointers.size!==1)return
   gesture=null;pointers.clear()
   eatRelease=true;cardMenu(node,px,py)
   pauseClick()
 },490)
}
function selectionBar(){
 const s=$('#selection'),n=selected.size===1&&here([...selected][0])
 s.hidden=!!panel||!n||mode!=='select'
 toolbar.hidden=(!s.hidden&&!prefs().hidden.selection)||mode==='connect'||mode==='pen'||!!panel
 if(s.hidden){s.innerHTML='';return}
 const id=`data-id="${n.id}"`
 s.innerHTML=`<div class="picked">${ic(n.type,19)}<span class="ellipsis">${esc(titleOf(n))}</span></div>`+
  (n.memo?action('memo','memo','备注','mutedbtn',id+' aria-label="查看备注" title="查看备注"'):'')+action('startEdge','connect','关系线','quick',id)+
  split+btn('duplicate','copy','复制卡片')+btn('delete','trash','删除卡片','iconbtn danger')+
  btn('cardMenu','more','更多操作','iconbtn',id)+btn('stop','close','取消选择')
}
function pickCard(n){
 if(!n)return
 if(panel)closePanel()
 selected.clear();selected.add(n.id);source='';mode='select'
 toolsState();highlight()
}
function tapCard(n,g,e){
 const again=selected.size===1&&selected.has(n.id)&&mode==='select'
 if(!again||skipInlineTap===n.id){skipInlineTap='';pickCard(n);return}
 if(positions.get(n.id)?.back){showCardFront(n);return}
 if(g.field)editHere(n,g.field,e)
 else if(n.type==='note'||n.type==='plain')editHere(n,'text')
 else if(n.type==='pen'&&n.kind==='text')editHere(n,'text')
 else if(!['image','pen','module'].includes(n.type)&&!n.cells)editHere(n,'title')
}

function dismissContext(){
 if(menuCard||menu.classList.contains('context')){menu.hidden=true;menuCard='';clickedMenu=''}
 contextOrigin=null
}

function editMemo(n){
 if(!n||modal.open)return
 stopOrbit();endTyping()
 const original=n.memo||''
 // Reading a saved memo should not focus a text field or open the keyboard.
 let field=null
 const owner=`<span class="memoOwner">${ic(n.type,15)}<span class="ellipsis">${esc(titleOf(n))}</span></span>`
 showModal(original?'备注':'添加备注',`<div class="memoBody">${owner}<div class="memoArea"></div></div>`,()=>{
   if(!field){startEdit();return false}
   const value=field.value.trim()?field.value:''
   if(value===original||here(n.id)!==n)return
   remember()
   n.memo=value
   renderCards();toolsState();save()
 },original?'编辑':'保存')
 const area=modal.querySelector('.memoArea')
 const submit=modal.querySelector('[type=submit]'),cancel=modal.querySelector('.actions [data-a=cancel]')
 if(original){
   cancel.textContent='关闭'
   area.innerHTML='<div class="memoRead" dir="auto" role="region" aria-label="备注内容" tabindex="0"></div>'
   const text=area.firstElementChild
   text.textContent=original
   text.focus({preventScroll:true})
 }else startEdit()
 function startEdit(){
   modal.querySelector('h2').textContent=original?'编辑备注':'添加备注'
   submit.textContent='保存';cancel.textContent='取消'
   area.innerHTML=`<textarea dir="auto" rows="5" class="memoEditor" placeholder="输入备注" aria-label="卡片备注"></textarea>
   <div class="memoTools"><span role="status"></span><button type="button">清空</button></div>`
   field=area.querySelector('textarea')
   field.value=original
   const clear=area.querySelector('button'),status=area.querySelector('[role=status]')
   let previous=''
   function refresh(){
     if(field.value)previous=''
     clear.disabled=!field.value&&!previous
     clear.textContent=previous?'恢复':'清空'
     status.textContent=original&&!field.value.trim()?'保存后将移除备注。':''
   }
   clear.addEventListener('click',()=>{
     const next=previous
     previous=field.value
     field.value=next
     refresh()
     field.focus({preventScroll:true})
   })
   field.addEventListener('input',refresh)
   field.addEventListener('keydown',e=>{
     if(e.isComposing||e.key!=='Enter'||!(e.ctrlKey||e.metaKey))return
     e.preventDefault();submit.click()
   })
   refresh();field.focus({preventScroll:true})
   field.setSelectionRange(0,0)
 }
}
function cardEditActions(n,extra){
 const t=n.type
 if(t==='goal'||t==='list')return item('details',t,t==='goal'?'编辑条件':'编辑待办',extra)
 if(t==='image')return item('contextImage','eye','查看大图',extra)+item('download','export','下载图片',extra)+
   (prefs().imageNames?item('inline','edit','编辑名称',extra):'')
 if(t==='pen'&&n.kind!=='text')return ''
 const label=n.cells?(t==='table'?'编辑表格':'编辑数据'):t==='link'?'编辑链接':
   ['plain','note','pen'].includes(t)?'编辑内容':'编辑名称'
 return item('inline','edit',label,extra)
}
function memoPreview(n,extra){
 if(!n.memo)return ''
 const text=n.memo.trim().replace(/\s+/g,' ')
 const brief=text.length>160?text.slice(0,160)+'…':text
 return `<button class="memoPreview" data-a="memo" ${extra} aria-label="查看备注">
   <span class="memoHeading">${ic('memo',16)}查看备注${ic('right',14)}</span>
   <span class="memoPeek" dir="auto">${esc(brief)}</span></button>`
}
function cardMenu(n,x,y,align='point'){
 if(!n||!visibleItem(n))return
 stopOrbit();endTyping();secondTap=null
 const multi=selected.size>1&&selected.has(n.id)
 if(!multi)pickCard(n)
 const title=multi?'已选 '+selected.size+' 项':titleOf(n)
 const header=`<div class="menuTitle">${ic(multi?'group':n.type,17)}<span class="ellipsis">${esc(title)}</span>${btn('dismiss','close','关闭菜单')}</div>`
 if(multi){
   menu.innerHTML=header+item('group','group','分组')+item('duplicate','copy','复制所选')+item('delete','trash','删除所选','','danger')
 }else{
   const count=relationsFor(n).length
   const extra=`data-id="${n.id}"`
   const actions=cardEditActions(n,extra)+(n.memo?'':item('memo','memo','添加备注',extra))+
     item('styleMenu','tune','样式与层级',extra)+item('annotate','pen','自由批注',extra)+
     item('startEdge','connect','新建关系线',extra,'accentAction')+
     (count?item('manageLines','link','管理关系线',extra+` aria-label="管理关系线，共 ${count} 条"`):'')+
     convertMenu(n)+conditionMenu(n)+chartMenu(n)+boxActions(n)
   const footer=item('duplicate','copy','复制','aria-label="复制卡片"')+
     item('centerCard','fit','定位',extra+' aria-label="定位卡片"')+
     item('delete','trash','删除','aria-label="删除卡片"','danger')
   menu.innerHTML=header+memoPreview(n,extra)+`<div class="cardActions">${actions}</div><div class="cardFooter">${footer}</div>`
 }
 contextOrigin={id:n.id,x,y,align}
 menuCard=n.id;clickedMenu='';menu.className='float context cardPopup';menu.hidden=false
 positionMenu(x,y,align)
}
function positionMenu(x,y,align='point'){
 const picker=!menu.classList.contains('cardPopup')&&contextOrigin&&menuCard===contextOrigin.id
 if(picker){
   const title=menu.querySelector('.menuTitle')
   if(title&&!title.querySelector('[data-a=contextBack]'))title.insertAdjacentHTML('afterbegin',btn('contextBack','contextBack','返回卡片菜单'))
   x=contextOrigin.left;y=contextOrigin.top;align='picker'
 }
 menu.scrollTop=0
 const pad=9,offset=7
 const w=menu.offsetWidth,h=menu.offsetHeight
 const maxX=Math.max(pad,innerWidth-w-pad),maxY=Math.max(pad,innerHeight-h-pad)
 // Place beside the pointer when possible. On narrow screens the menu
 // instead opens above or below the touch so no command is under the finger.
 let left=x,top=y
 if(align==='above'){
   left=x-w/2
   top=y-h-offset>=pad?y-h-offset:y+48<=maxY?y+48:y-h-offset
 }else if(align!=='picker'){
   const beside=x+offset<=maxX||x-w-offset>=pad
   left=x+offset<=maxX?x+offset:x-w-offset>=pad?x-w-offset:x-w/2
   top=y+offset<=maxY?y+offset:y-h-offset>=pad?y-h-offset:beside?y-18:y-h/2
 }
 left=Math.round(clamp(left,pad,maxX));top=Math.round(clamp(top,pad,maxY))
 if(contextOrigin&&!picker&&menu.classList.contains('cardPopup'))Object.assign(contextOrigin,{left,top})
 menu.style.left=left+'px';menu.style.top=top+'px'
 menu.style.setProperty('--menuX',left+'px');menu.style.setProperty('--menuY',top+'px')
}
function manageLines(n){
 if(!n)return
 const r=elements.get(n.id).getBoundingClientRect()
 pickCard(n)
 menuCard=n.id;clickedMenu='';menu.className='float context'
 menu.innerHTML=`<div class="menuTitle">${ic('connect',18)}<b>关系线</b>${btn('dismiss','close','关闭菜单')}</div>`+
   relationsFor(n).map(t=>item('lineEditor','connect',`<span class="ellipsis">${esc(titleOf(here(n.id===t.a?t.b:t.a)))}</span><small>${t.ref?'关联':'编辑'}</small>`,`data-wire="${keyOf(t)}" style="--lc:${styleOf(t).color}"`)).join('')+
   divider+item('startEdge','plus','新建关系线',`data-id="${n.id}"`,'accentAction')
 menu.hidden=false;positionMenu(r.right+8,r.top)
}
function beginLine(n){
 if(!n)return
 if(!b.items.some(t=>t!==n&&visibleItem(t))){toast('请先添加另一张卡片');return}
 changeMode('connect');source=n.id;wirePoint=null;highlight();toolsState()
 const w=stage.clientWidth,h=stage.clientHeight
 if(!b.items.some(other=>{
   const p=positions.get(other.id)
   return other!==n&&p&&p.x>15&&p.x<w-15&&p.y>67&&p.y<h-30
 }))fit()
}
function connect(a,c){
 if(!a||!c||a===c)return
 let t=relations().find(t=>t.a===a&&t.b===c||t.b===a&&t.a===c)
 if(!t){
   remember();const edge={a,b:c,line:{direction:'forward'}}
   b.edges.push(edge);save();t={a,b:c,obj:edge,ref:false}
 }
 openLine(keyOf(t))
}
function openLine(key){
 const t=relations().find(v=>keyOf(v)===key)
 if(!t)return
 stopOrbit();menu.hidden=true;menuCard='';lineKey=key
 wirePoint=null;$('#stroke').innerHTML=''
 openPanel('line')
}
function endSheet(){
 document.body.classList.remove('detailSheet','lineSheet')
}
function paintLinePanel(){
 const t=selectedLine()
 if(!t){closePanel();return}
 const l=styleOf(t),a=esc(titleOf(here(t.a))),c=esc(titleOf(here(t.b)))
 const controls=(key,label)=>`<section><h3>${label}</h3><div class="choices">${lineChoices[key].map(([value,s])=>`<button data-a="lineStyle" data-prop="${key}" data-value="${value}" aria-pressed="${l[key]===value}">${s}</button>`).join('')}</div></section>`
 drawer.innerHTML=`<div class="spread" id="panelHead"><div class="line">${ic('connect',19)}<h2>关系线</h2><span class="edgeBadge">${t.ref?'条件关联':'普通连线'}</span></div><div class="line">${t.ref?'':btn('removeLine','trash','删除关系线','iconbtn danger')}${action('close','check','完成','primary')}</div></div>
 <div id="panelBody">
 <div class="lineTitle"><span class="ellipsis">${a}</span><svg id="lineSample" viewBox="0 0 100 28"></svg><span class="ellipsis">${c}</span></div>
 <div class="lineFields">${controls('direction','箭头方向')}${controls('route','路径')}${controls('pattern','线型')}
 <section><div class="spread"><h3>粗细</h3><span class="tiny" id="lineWeight">${l.width} px</span></div><input id="lineWidth" type="range" min="1" max="8" step="0.5" value="${l.width}" aria-label="关系线粗细"></section>
 <button class="textbtn resetStyle" data-a="lineDefault">${ic('reset',16)}恢复默认</button></div>
 ${t.ref?'<p class="tiny">箭头仅表示视觉方向，不改变目标和条件的计算关系。</p>':''}</div>`
 updateLinePanel()
}
function updateLinePanel(){
 const t=selectedLine()
 if(!t||!$('#lineSample'))return
 const l=styleOf(t)
 drawer.querySelectorAll('[data-prop]').forEach(btn=>{
   const on=btn.dataset.value===l[btn.dataset.prop]
   btn.setAttribute('aria-pressed',String(on));btn.classList.toggle('on',on)
 })
 $('#lineWidth').value=l.width
 $('#lineWeight').textContent=l.width+' px'
 $('#lineSample').innerHTML=paintStroke('M5 14 H95',l,'sample')
}
function setLine(key,value,control){
 const t=selectedLine()
 if(!t)return
 remember(control||null)
 t.obj.line=key?cleanLine({...styleOf(t),[key]:value}):{}
 updateLinePanel();layout();save()
}
function removeLine(){
 const t=selectedLine();if(!t||t.ref)return
 remember();b.edges=b.edges.filter(e=>e!==t.obj)
 closePanel();toolsState();save();toast('关系线已删除，可撤销')
}
function paintStroke(path,l,id,interactive=''){
 const {width:w,color,direction:dir,pattern}=l
 const a=dir==='reverse'||dir==='both',b=dir==='forward'||dir==='both'
 const k=l.scale||1,size=9*k+w*1.35,space=pattern==='dash'?`${w*3+4*k} ${w+5*k}`:pattern==='dot'?`0.1 ${w*1.6+4*k}`:'none'
 return `<defs><marker id="${id}" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="${size}" markerHeight="${size}" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 L12 6 0 12 2.7 6Z" fill="${color}"/></marker></defs>
 <path d="${path}" fill="none" stroke="${color}" stroke-linejoin="round" stroke-linecap="round" stroke-width="${w}" stroke-dasharray="${space}" ${a?'marker-start="url(#'+id+')"':''} ${b?'marker-end="url(#'+id+')"':''} />`+
 (interactive?`<path class="wireHit" d="${path}" fill="none" stroke="transparent" stroke-width="${Math.max(finePointer()?9:20,w+7)}" data-a="lineEditor" data-wire="${interactive}" tabindex="0" role="button" aria-label="编辑关系线"><title>编辑关系线</title></path>`:'')
}
// Intersect the desired direction with the projected outline of each card.
function rimPoint(origin,dx,dy,margin){
 const length=Math.hypot(dx,dy)||1,ux=dx/length,uy=dy/length
 const corners=origin.corners
 let dist=Infinity
 for(let i=0;i<corners.length;i++){
   const a=corners[i],c=corners[(i+1)%corners.length],ex=c.x-a.x,ey=c.y-a.y,ax=a.x-origin.x,ay=a.y-origin.y
   const cross=ux*ey-uy*ex
   if(Math.abs(cross)<1e-7)continue
   const hit=(ax*ey-ay*ex)/cross,frac=(ax*uy-ay*ux)/cross
   if(hit>=0&&frac>=-1e-5&&frac<=1.00001)dist=Math.min(dist,hit)
 }
 if(!Number.isFinite(dist))dist=0
 return {x:origin.x+ux*(dist+margin),y:origin.y+uy*(dist+margin)}
}
function edgePath(p,q,l){
 const dx=q.x-p.x,dy=q.y-p.y
 const hor=Math.abs(dx)>Math.abs(dy)
 const straight=l.route==='straight'
 const rx=straight||hor?dx:0,ry=straight||!hor?dy:0
 const gap=4*(l.scale||1),a=rimPoint(p,rx,ry,gap),z=rimPoint(q,-rx,-ry,gap)
 const x=(a.x+z.x)/2,y=(a.y+z.y)/2
 if(!straight&&((hor?(z.x-a.x)*Math.sign(dx):(z.y-a.y)*Math.sign(dy))<12*(l.scale||1))){
   if(Math.abs(dy)>Math.abs(dx)*.3&&Math.abs(dx)>Math.abs(dy)*.3)return edgePath(p,q,{...l,route:'straight'})
   const start=rimPoint(p,hor?0:1,hor?-1:0,gap),end=rimPoint(q,hor?0:1,hor?-1:0,gap)
   const bend=hor?Math.min(start.y,end.y)-55*(l.scale||1):Math.max(start.x,end.x)+55*(l.scale||1)
   return hor?`M${start.x} ${start.y} V${bend} H${end.x} V${end.y}`:`M${start.x} ${start.y} H${bend} V${end.y} H${end.x}`
 }
 const m=`M${a.x} ${a.y} `,end=`${z.x} ${z.y}`
 if(straight)return m+'L'+end
 if(l.route==='elbow')return m+(hor?`H${x} V${z.y} H${z.x}`:`V${y} H${z.x} V${z.y}`)
 return m+(hor?`C${x} ${a.y} ${x} ${z.y} `:`C${a.x} ${y} ${z.x} ${y} `)+end
}
function wirePosition(id){
 const node=here(id)
 const owner=here(node?.conditionOf)||node
 return positions.get(owner?.box||owner?.id)
}
function renderLines(cam){
 let html=''
 relations().forEach((t,i)=>{
   const p=wirePosition(t.a),q=wirePosition(t.b)
   if(!p||!q||p===q||p.d>cam.focal*.9||q.d>cam.focal*.9)return
   const l=styleOf(t)
   l.scale=Math.sqrt(p.s*q.s);l.width=Math.max(.45,l.width*l.scale)
   if(b.view.three){html+=paintWire3D(p,q,l,keyOf(t),'e'+i,cam);return}
   const path=edgePath(p,q,l)
   if(panel==='line'&&keyOf(t)===lineKey)html+=`<path d="${path}" fill="none" stroke="${l.color}" stroke-linecap="round" opacity=".14" stroke-width="${l.width+9}"/>`
   html+=paintStroke(path,l,'e'+i,keyOf(t))
 })
 if(wires._html!==html){wires.innerHTML=html;wires._html=html}
 if(mode==='connect')previewWire()
}
function previewWire(){
 const p=positions.get(source)
 if(!p||!wirePoint){$('#stroke').innerHTML='';return}
 const a=rimPoint(p,wirePoint.x-p.x,wirePoint.y-p.y,4*p.s)
 $('#stroke').innerHTML=paintStroke(`M${a.x} ${a.y} L${wirePoint.x} ${wirePoint.y}`,{width:Math.max(.45,2*p.s),color:themeInk(),scale:p.s,direction:'forward',pattern:'dash'},'draft')
}


function refreshOrbit(){
 const hud=$('#orbitHud')
 hud.hidden=!b.view.three||!!panel||mode==='pen'||mode==='connect'||selected.size>1
 $('#sphere').hidden=hud.hidden
 if(hud.hidden)return
 const playing=rotationFrame!==0
 const button=hud.querySelector('button')
 if(button){
   const label=playing?'暂停自动环绕':'自动环绕'
   button.title=label;button.setAttribute('aria-label',label)
   button.classList.toggle('active',playing)
   button.innerHTML=ic(playing?'pause':'play',16)+'<span id="degrees">0°</span>'
   meter();return
 }
 hud.innerHTML=`<i class="compass">${ic('upArrow',21)}</i><button data-a="spin" aria-label="${playing?'暂停自动环绕':'自动环绕'}" title="${playing?'暂停自动环绕':'自动环绕'}" class="${playing?'active':''}">${ic(playing?'pause':'play',16)}<span id="degrees">0°</span></button><i class="split"></i><input id="angle" type="range" min="0" max="360" step="1" aria-label="环绕角度">${split}<button title="正视" data-a="snapView" data-yaw="0" data-pitch="0">正</button><button title="侧视" data-a="snapView" data-yaw="90" data-pitch="0">侧</button><button title="背视" aria-label="背视" data-a="snapView" data-yaw="180" data-pitch="0">背</button><button title="俯视" data-a="snapView" data-yaw="0" data-pitch="90">俯</button>${btn('reset3','reset','重置视角')}`
 meter()
}
function meter(){
 drawSphere()
 const shown=$('#degrees')
 if(!shown||!b.view.three)return
 const rear=$('#orbitHud [data-yaw="180"]')
 if(rear)rear.hidden=!backsOn(b.view)
 const deg=(Math.round(b.view.yaw*180/Math.PI)%360+360)%360
 const s=$('#angle')
 const angle=s&&+s.value===360&&deg===0&&!rotationFrame?360:deg
 shown.textContent=angle+'°'
 if(s)s.value=angle
 $('#orbitHud .compass').style.transform='rotate('+(-angle)+'deg)'
 for(const el of $$('#orbitHud [data-yaw]'))el.classList.toggle('active',+el.dataset.yaw===deg&&Math.round(b.view.pitch*180/Math.PI)===+el.dataset.pitch)
}
function startOrbit(){
 if(rotationFrame){stopOrbit();return}
 if(!b.view.three)return
 fit(true);lastAngleTime=performance.now()
 function advance(t){
   if(!b.view.three||document.hidden||panel){stopOrbit();return}
   b.view.yaw=wrap(b.view.yaw+clamp(t-lastAngleTime,0,100)*prefs().speed*Math.PI/180000)
   lastAngleTime=t;layout()
   rotationFrame=requestAnimationFrame(advance)
 }
 rotationFrame=requestAnimationFrame(advance);refreshOrbit()
}
function stopOrbit(){
 if(!rotationFrame)return
 cancelAnimationFrame(rotationFrame);rotationFrame=0;refreshOrbit();save()
}
function translateView(v,original,from,to){
 v.x=bound(original.x+from.x-to.x);v.y=bound(original.y+from.y-to.y)
 if(v.three)v.cz=bound((original.cz||0)+from.z-to.z)
}
function dragItems(g,p){
 const v=b.view,from=g.cam.atDepth(g.start.x,g.start.y,g.d),to=g.cam.atDepth(p.x,p.y,g.d)
 for(const item of g.moving){
   const n=item.n
   n.x=bound(item.x+to.x-from.x);n.y=bound(item.y+to.y-from.y)
   if(v.three&&v.gap>0&&!n.parent)n.shift=clamp(item.shift+(to.z-from.z)/v.gap,-50,50)
 }
}
function projectDrag(g,p){
 if(g.type==='move')dragItems(g,p)
 else translateView(b.view,g.view,g.cam.atDepth(g.start.x,g.start.y),g.cam.atDepth(p.x,p.y))
 layout()
}
function handleAction(act,d,el){
 if(conditionAction(act,d,el)||convertAction(act,d,el))return true
 if(handleControls(act,d,el)||specialAction(act,d,el))return true
 switch(act){
 case 'preferences':if(panel==='preferences'){closePanel();toolsState()}else openPanel('preferences');break
 case 'flip':switchView();break
 case 'snapView':stopOrbit();glide(()=>{b.view.yaw=Number(d.yaw)*Math.PI/180;b.view.pitch=Number(d.pitch)*Math.PI/180;fit()});break
 case 'dismissBoard':break
 case 'fromHere':add(d.type,menuPosition);break
 case 'inline':{
   const n=here(d.id)
   if(n&&(n.type!=='image'||prefs().imageNames)){
     const slot=n.cells?'cell-0-0':n.type==='link'?'url':['plain','note','pen'].includes(n.type)?'text':'title'
     editHere(n,slot)
   }
   break
 }
 case 'memo':editMemo(here(d.id));break
 case 'styleMenu':if(here(d.id))openStyleMenu(here(d.id));break
 case 'contextImage':{
   const n=here(d.id)
   if(n?.type==='image')showModal('图片',`<img class="fullimage" src="${esc(n.data)}" alt="${esc(titleOf(n))}">`,null,'关闭')
   break
 }
 case 'contextBack':{
   const origin=contextOrigin
   if(origin)cardMenu(here(origin.id),origin.x,origin.y,origin.align)
   break
 }
 case 'focusField':editHere(here(d.id),d.field);break
 case 'newTask':inlineRow(here(d.id));break
 case 'annotate':changeMode('pen');break
 case 'drawKind':brush=d.kind;b.hideMarks=false;toolsState();layout();break
 case 'pref':setPref(d.key,d.value);break
 case 'resetSize':{const n=here(d.id)||current();if(n){remember();delete n.size;refreshEdit()}break}
 case 'details':openPanel('edit',d.id);break
 case 'centerCard':focusOn(here(d.id),1);break
 case 'cardMenu':{
   const r=el.getBoundingClientRect();cardMenu(here(d.id),r.left+r.width/2,r.top,'above');break
 }
 case 'manageLines':manageLines(here(d.id));break
 case 'lineEditor':openLine(d.wire);break
 case 'lineStyle':setLine(d.prop,d.value);break
 case 'lineDefault':setLine();break
 case 'removeLine':removeLine();break
 case 'startEdge':beginLine(here(d.id)||current());break
 case 'spin':startOrbit();break
 case 'dismiss':break
 default:return false
 }
 return true
}
