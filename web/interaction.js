
'use strict'
const lineChoices={
 direction:[['forward','正向'],['reverse','反向'],['both','双向'],['none','无箭头']],
 route:[['curve','曲线'],['straight','直线'],['elbow','折线']],
 pattern:[['solid','实线'],['dash','虚线'],['dot','点线']]
}
function styleOf(t){
 const l=t.obj.line||{}
 const safe=cleanLine(l)
 return {direction:t.ref?'none':'forward',pattern:t.ref?'dash':'solid',width:2.5,route:'curve',color:darkMode()?'#c2c7d0':'#515966',...safe}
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
 const area=$('#area')
 $('#uiPlane').insertAdjacentHTML('beforeend','<div class="float" id="selection" hidden></div>')
 bindDepthDrag($('#selection'))
 bindSpinTap($('#orbitHud'))
 drawer.setAttribute('aria-label','画布面板')
 stage.addEventListener('contextmenu',e=>{
   if(e.target.closest('[contenteditable],textarea,input')&&!e.target.closest('article.table .dataSheet td'))return
   e.preventDefault()
   if(mode==='follow'){changeMode('select');return}
   if(customLayout||gesture?.touch||rightOrbit||Date.now()<noMenuBefore||mode==='pen'||gesture&&!gesture.node&&e.pointerType!=='mouse')return
   const card=e.target.closest('.card'),wire=e.target.closest('[data-wire]')
   if(menuCard&&!menu.hidden&&e.pointerType==='touch')return
   const target=card?here(card.dataset.id):gesture?.node
   if(e.pointerType==='touch'||gesture?.type==='move')eatRelease=true
   cancelBox(gesture);cancelHold();gesture=null;pointers.clear()
   if(flatGestureJob)layout()
   const key=wire?.dataset.wire||(!target&&denseWireAt(localPoint(e)))
   if(key)openLine(key)
   else if(target)cardMenu(target,e.clientX,e.clientY,'point',e.target)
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
   eatRelease=true;cardMenu(node,px,py,'point',e.target)
   pauseClick()
 },490)
}
function selectionBar(){
 const s=$('#selection'),n=selected.size===1&&here(selected.values().next().value)
 setUiHidden(s,!!panel||!n||mode!=='select')
 setUiHidden(toolbar,(!s.hidden&&!prefs().hidden.selection)||mode==='connect'||mode==='follow'||mode==='pen'||!!panel)
 if(s.hidden){if(s.firstChild)s.replaceChildren();return}
 // Keep focus, captions and customized button sizes when only the card changes.
 const picked=s.firstElementChild,shape=n.type+':'+!!n.memo+':'+!!n.parent+':'+!!n.inkOwner
 if(picked?.classList.contains('picked')&&s._shape===shape){
   const label=picked.querySelector('.ellipsis'),title=surfaceTitle(n)
   if(label.textContent!==title)label.textContent=title
   const depthKey=s.querySelector('[data-a=depthDrag]')
   if(depthKey&&(+depthKey.getAttribute('aria-valuemin')!==n.z-50||
      Math.abs(+depthKey.getAttribute('aria-valuenow')-n.z-(n.shift||0))>.005))syncDepthValue(depthKey,n)
   for(const button of s.querySelectorAll('button[data-id]'))if(button.dataset.id!==n.id)button.dataset.id=n.id
   return
 }
 s._shape=shape
 const id=`data-id="${n.id}"`
 s.innerHTML=`<div class="picked">${ic(n.type,19)}<span class="ellipsis">${esc(surfaceTitle(n))}</span></div>`+
  (n.memo?action('memo','memo','备注','mutedbtn',id+' aria-label="查看备注" title="查看备注"'):'')+
  depthButton(n)+split+btn('duplicate','copy','复制卡片')+btn('delete','trash','删除卡片','iconbtn danger')+
  btn('cardMenu','more','更多操作','iconbtn',id)+btn('stop','close','取消选择')
}
function pickCard(n){
 if(!n)return
 if(panel)closePanel()
 selected.clear();selected.add(n.id);source='';mode='select'
 const el=elements.get(n.id)
 if(el&&!el._lite&&n.text?.length>4096&&heavyScene&&b.items.length>=12&&!b.view.three){
   el._dirty=true;layout()
 }
 toolsState();highlight()
}
function tapCard(n,g,e){
 const again=selected.size===1&&selected.has(n.id)&&mode==='select'
 if(!again||skipInlineTap===n.id){skipInlineTap='';pickCard(n);return}
 if(outlinesOnly()&&!isStroke(n)&&n.type!=='board'){focusOn(n,1);return}
 if(positions.get(n.id)?.back){showCardFront(n);return}
 if(n.type==='board'){if(g.field==='title')editBoardTitle(n);else openBoardCard(n);return}
 if(elements.get(n.id)?._lite){revealBody(n);return}
 if(g.field)editHere(n,g.field,e)
 else if(n.type==='note'||n.type==='plain')editHere(n,'text')
 else if(n.type==='pen'&&n.kind==='text')editHere(n,'text')
 else if(!['image','pen','module'].includes(n.type)&&!n.cells)editHere(n,'title')
}

function dismissContext(){
 if(menuCard||menu.classList.contains('context')){menu.hidden=true;menuCard='';clickedMenu=''}
 contextOrigin=null
}

// A memo is a small extension of its card, outside the perspective transform.
// Keep input text upright and the controls reachable above the phone keyboard.
let memoStrip=null,memoPlaceFrame=0
function queueMemoPosition(){
 if(memoStrip&&!memoPlaceFrame)memoPlaceFrame=requestAnimationFrame(()=>{
   memoPlaceFrame=0;placeMemo()
 })
}
function placeMemo(){
 if(!memoStrip)return
 const {node,n}=memoStrip,el=elements.get(n.id)
 if(!el||el.hidden||here(n.id)!==n){closeMemo('cancel');return}
 const rect=el.getBoundingClientRect(),view=window.visualViewport
 const top=(view?.offsetTop||0)+8,left=(view?.offsetLeft||0)+8
 const width=(view?.width||innerWidth)-16,height=(view?.height||innerHeight)-16
 const w=Math.min(width,clamp(rect.width,272,356)),mid=clamp(rect.x+rect.width/2,left,left+width)
 const x=clamp(mid-w/2,left,left+width-w)
 node.classList.toggle('shortMemo',!!memoStrip.field&&height<535)
 node.style.width=w+'px'
 node.style.setProperty('--memo-room',Math.max(36,Math.min(220,height-64))+'px')
 const h=node.offsetHeight,bottom=top+height
 let lower=bottom,upper=top
 const head=document.querySelector('header').getBoundingClientRect()
 if(head.bottom<top+height*.3)upper=Math.max(top,head.bottom+8)
 for(const id of ['#selection','#toolbar','#history','#viewtools']){
   const bar=$(id)
   if(!bar||bar.hidden)continue
   const r=bar.getBoundingClientRect()
   if(r.width&&r.height&&r.y>top+height*.66&&r.x<x+w&&r.right>x)lower=Math.min(lower,r.y-8)
 }
 if(lower-upper<h){lower=bottom;upper=top}
 // If the keyboard leaves room only where the view controls sit, temporarily
 // tuck those controls away rather than cover the card's text.
 const tucked=!!memoStrip.field&&rect.top-upper<h+7&&lower-rect.bottom<h+7&&bottom-rect.bottom>=h+7
 document.body.classList.toggle('memoTucked',tucked)
 if(tucked)lower=bottom
 const above=rect.top-upper-7,below=lower-rect.bottom-7
 const up=below<h&&above>below
 const edge=up?rect.top-h-7:rect.bottom+7
 node.style.left=x+'px'
 node.style.top=clamp(edge,upper,Math.max(upper,lower-h))+'px'
 node.style.transformOrigin=clamp(mid-x,14,w-14)+'px '+(up?'100%':'0')
 node.dataset.edge=up?'top':'bottom'
}
function closeMemo(how='save'){
 const s=memoStrip
 if(!s)return
 memoStrip=null
 document.body.classList.remove('memoTucked')
 const {n,node,field,original}=s
 const text=field?.value||'',value=text.trim()?text:''
 const commit=field&&how!=='cancel'&&value!==original&&(how==='save'||value)&&here(n.id)===n
 if(node.contains(document.activeElement))document.activeElement.blur()
 node.inert=true;node.style.pointerEvents='none'
 node.removeAttribute('id')
 if(how!=='leave'&&motionAllowed()&&node.animate){
   const away=node.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(.98)'}],
     {duration:motionTime(125),easing:'ease-in',fill:'forwards'})
   away.onfinish=away.oncancel=()=>node.remove()
 }else node.remove()
 if(commit){
   remember();n.memo=value
   renderCards();toolsState();save()
 }
}
function editMemo(n){
 if(!n||modal.open||!elements.has(n.id))return
 if(memoStrip?.n===n){closeMemo('leave');return}
 closeMemo('leave');stopOrbit();stopFly();endTyping();dismissContext()
 const original=n.memo||''
 const node=document.createElement('section')
 node.id='memoStrip'
 node.className='memoStrip float'
 node.setAttribute('role','region')
 node.setAttribute('aria-label','卡片备注')
 node.innerHTML=`<div class="memoArea"></div><div class="memoRail">
   <span class="memoOwner">${ic('memo',15)}<span class="ellipsis"></span></span>
   <button type="button" class="memoClear" hidden>清空</button>
   <button type="button" class="memoCancel">关闭</button>
   <button type="button" class="memoOK">编辑</button></div>`
 const state=memoStrip={n,node,field:null,original}
 document.body.append(node)
 const area=node.querySelector('.memoArea'),ok=node.querySelector('.memoOK')
 const cancel=node.querySelector('.memoCancel'),clear=node.querySelector('.memoClear')
 const hint=node.querySelector('.memoOwner span')
 hint.textContent='备注'
 node.addEventListener('click',e=>e.stopPropagation())
 node.addEventListener('keydown',e=>{
   e.stopPropagation()
   if(e.isComposing||e.keyCode===229)return
   if(e.key==='Escape'){e.preventDefault();closeMemo('cancel')}
   else if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();ok.click()}
 })
 cancel.onclick=()=>closeMemo('cancel')
 ok.onclick=()=>state.field?closeMemo('save'):startEdit()
 if(original){
   area.innerHTML='<div class="memoRead" dir="auto" aria-label="备注内容" tabindex="0"></div>'
   area.firstChild.textContent=original
   placeMemo();area.firstChild.focus({preventScroll:true})
 }else startEdit()
 if(motionAllowed()&&node.animate){
   const dy=node.dataset.edge==='top'?6:-6
   node.animate([{opacity:0,transform:'translateY('+dy+'px) scale(.975)'},{opacity:1,transform:'none'}],
     {duration:motionTime(220),easing:'cubic-bezier(.17,.84,.23,1)'})
 }
 function startEdit(){
   ok.textContent='保存';cancel.textContent='取消';clear.hidden=false
   area.innerHTML='<textarea dir="auto" rows="3" class="memoEditor" placeholder="输入备注" aria-label="卡片备注"></textarea>'
   const field=state.field=area.firstChild
   field.value=original
   let previous=''
   function refresh(){
     if(field.value)previous=''
     clear.disabled=!field.value&&!previous
     clear.textContent=previous?'恢复':'清空'
     hint.textContent=original&&!field.value.trim()?'保存将移除':'备注'
   }
   clear.onclick=()=>{
     const next=previous;previous=field.value;field.value=next
     refresh();field.focus({preventScroll:true})
   }
   field.oninput=refresh
   refresh();placeMemo();field.focus({preventScroll:true})
   field.setSelectionRange(field.value.length,field.value.length)
   queueMemoPosition()
 }
}
function setupMemo(){
 document.addEventListener('pointerdown',e=>{
   if(!memoStrip||memoStrip.node.contains(e.target))return
   const id=memoStrip.n.id
   if(e.target.closest('[data-a="memo"]')?.dataset.id===id)return
   closeMemo('leave')
   if(e.target.closest('.card')?.dataset.id===id)skipInlineTap=id
 },true)
 document.addEventListener('focusin',e=>{
   if(memoStrip&&!memoStrip.node.contains(e.target)&&e.target.closest('[data-a=memo]')?.dataset.id!==memoStrip.n.id)closeMemo('leave')
 })
 stage.addEventListener('wheel',()=>closeMemo('leave'),{capture:true,passive:true})
 window.addEventListener('resize',queueMemoPosition)
 window.visualViewport?.addEventListener('resize',queueMemoPosition)
 window.visualViewport?.addEventListener('scroll',queueMemoPosition)
 window.addEventListener('pagehide',()=>closeMemo('leave'))
}

function previousInkHost(n){
 const host=n.lastInkOwner&&here(n.lastInkOwner)
 return host&&host!==n&&host.type!=='pen'&&visibleItem(host)?host:null
}
function followActions(n,extra){
 if(n.type!=='pen')return ''
 if(n.inkOwner)return item('detachInk','unbox','取消跟随卡片',extra)
 return (previousInkHost(n)?item('followAgain','undo','跟随原卡片',extra+' title="重新跟随原卡片"'):'')+
   item('chooseHost','link','选择跟随卡片',extra)
}
function resumeFollow(n,host){
 if(!n||!host||here(n.id)!==n||n.type!=='pen'||host.type==='pen'||!visibleItem(host))return
 remember()
 // Rebinding measures a new offset so an edited or moved mark never jumps.
 transferInk(n,host)
 attachInk(n,host)
 changeMode('select');renderCards();pickCard(n);save();toast('已跟随卡片')
}
function startFollow(n){
 if(n?.type!=='pen')return
 if(!b.items.some(t=>t.type!=='pen'&&visibleItem(t))){toast('当前没有可跟随的卡片');return}
 changeMode('follow');source=n.id;highlight()
}
function pickFollowTarget(p){
 const mark=here(source),host=hitCard(p,source)
 pauseClick()
 if(!host||!mark){changeMode('select');return}
 resumeFollow(mark,host)
}

function cardEditActions(n,extra){
 if(n.type==='group')return item('groupBoard','board','转为 Board',extra)+item('inline','edit','编辑名称',extra)
 if(n.type==='board')return item('openBoard','board','进入子画布',extra)+item('renameChild','edit','重命名 Board',extra)+deleteBoardItem(n,true)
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
function cardMenu(n,x,y,align='point',target=null){
 if(!n||!visibleItem(n))return
 const cell=n.type==='table'&&align==='point'&&tableCellAt(n,target||document.elementFromPoint?.(x,y))
 stopOrbit();endTyping();secondTap=null
 const multi=!cell&&selected.size>1&&selected.has(n.id)
 if(!multi)pickCard(n)
 const title=multi?'已选 '+selected.size+' 项':surfaceTitle(n)
 const header=`<div class="menuTitle">${ic(multi?'group':n.type,17)}<span class="ellipsis">${esc(title)}</span>${btn('dismiss','close','关闭菜单')}</div>`
 if(multi){
   menu.innerHTML=header+upItem()+item('selectAll','selectAll','全选')+item('arrange','arr','一键整理','data-scope="selection" title="只整理所选卡片"')+item('group','group','分组')+item('duplicate','copy','复制所选')+item('delete','trash','删除所选','','danger')
 }else{
   const extra=`data-id="${n.id}"`
   const actions=(cell?cellCommands(n,cell):cardEditActions(n,extra))+(n.memo?'':item('memo','memo','添加备注',extra))+
     item('styleMenu','tune','样式与层级',extra)+item('annotate','pen','自由批注',extra)+
     upItem()+followActions(n,extra)+
     convertMenu(n)+conditionMenu(n)+chartMenu(n)+boxActions(n)+
     item('selectAll','selectAll','全选')+item('arrange','arr','一键整理','title="整理整张画布"')
   const footer=item('duplicate','copy','复制','aria-label="复制卡片"')+
     item('centerCard','fit','定位',extra+' aria-label="定位卡片"')+
     (n.type==='board'?item('delete','more','删除选项','aria-label="Board 删除选项"'):item('delete','trash','删除','aria-label="删除卡片"','danger'))
   const depthBar=b.view.three?'<div class="styleForm quickLayer">'+layerControl(n)+'</div>':''
   menu.innerHTML=header+depthBar+memoPreview(n,extra)+`<div class="cardActions">${actions}</div><div class="cardFooter">${footer}</div>`
   if(depthBar)wireLayerControl(n)
 }
 contextOrigin={id:n.id,x,y,align}
 menuCard=n.id;clickedMenu='';menu.className='float context cardPopup'+(cell?' forCell':'');menu.hidden=false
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
 const room=editRoom()
 if(!b.items.some(other=>other!==n&&cornersInside(positions.get(other.id)?.corners,room))){
   fitAfterEdit();layout();save()
 }
}
function connect(a,c,dragged=false){
 if(!a||!c||a===c)return
 let t=relations().find(t=>t.a===a&&t.b===c||t.b===a&&t.a===c)
 if(!t){
   remember();const edge={a,b:c,line:{direction:'forward'}}
   b.edges.push(edge);save();t={a,b:c,obj:edge,ref:false}
   if(dragged){layout();toast('已连接，点击线条可编辑');return}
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
 <section class="linePaint"><h3>颜色</h3><div class="line">
 <label class="lineSwatch" title="自定义关系线颜色"><input type="color" id="lineColor" aria-label="关系线颜色" value="${l.color}"></label>
 <label class="colorCode">#<input type="text" id="lineHex" aria-label="十六进制线色" spellcheck="false" autocapitalize="off" maxlength="7" value="${l.color.slice(1)}"></label>
 <button class="textbtn" data-a="autoLineColor" title="颜色跟随深浅模式">跟随主题</button>
 </div></section>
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
 $('#lineColor').value=l.color
 if(document.activeElement!==$('#lineHex'))$('#lineHex').value=l.color.slice(1)
 $('[data-a=autoLineColor]').setAttribute('aria-pressed',String(!t.obj.line?.color))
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
 const {size,space}=strokeMetrics(l)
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
function wirePoints(out,kind,a,x1,y1,x2,y2,z){
 out[0]=a.x;out[1]=a.y;out[2]=x1;out[3]=y1;out[4]=x2;out[5]=y2;out[6]=z.x;out[7]=z.y;out[8]=kind
 return out
}
function edgePath(p,q,l,out=null){
 const dx=q.x-p.x,dy=q.y-p.y
 const hor=Math.abs(dx)>Math.abs(dy)
 const straight=l.route==='straight'
 const rx=straight||hor?dx:0,ry=straight||!hor?dy:0
 const gap=4*(l.scale||1),a=rimPoint(p,rx,ry,gap),z=rimPoint(q,-rx,-ry,gap)
 const x=(a.x+z.x)/2,y=(a.y+z.y)/2
 if(!straight&&((hor?(z.x-a.x)*Math.sign(dx):(z.y-a.y)*Math.sign(dy))<12*(l.scale||1))){
   if(Math.abs(dy)>Math.abs(dx)*.3&&Math.abs(dx)>Math.abs(dy)*.3)return edgePath(p,q,{...l,route:'straight'},out)
   const start=rimPoint(p,hor?0:1,hor?-1:0,gap),end=rimPoint(q,hor?0:1,hor?-1:0,gap)
   const bend=hor?Math.min(start.y,end.y)-55*(l.scale||1):Math.max(start.x,end.x)+55*(l.scale||1)
   if(out)return hor?wirePoints(out,1,start,start.x,bend,end.x,bend,end):wirePoints(out,1,start,bend,start.y,bend,end.y,end)
   return hor?`M${start.x} ${start.y} V${bend} H${end.x} V${end.y}`:`M${start.x} ${start.y} H${bend} V${end.y} H${end.x}`
 }
 if(out){
   if(straight)return wirePoints(out,0,a,a.x,a.y,z.x,z.y,z)
   const kind=l.route==='elbow'?1:2
   return hor?wirePoints(out,kind,a,x,a.y,x,z.y,z):wirePoints(out,kind,a,a.x,y,z.x,y,z)
 }
 const m=`M${a.x} ${a.y} `,end=`${z.x} ${z.y}`
 if(straight)return m+'L'+end
 if(l.route==='elbow')return m+(hor?`H${x} V${z.y} H${z.x}`:`V${y} H${z.x} V${z.y}`)
 return m+(hor?`C${x} ${a.y} ${x} ${z.y} `:`C${a.x} ${y} ${z.x} ${y} `)+end
}
function wirePosition(id){
 const node=here(id)
 const owner=here(node?.conditionOf)||node
 const pos=positions.get(owner?.box||owner?.id)
 return pos?.inkAway?null:pos
}
function previewWire(){
 const p=positions.get(source)
 if(!p||!wirePoint){$('#stroke').innerHTML='';return}
 const a=rimPoint(p,wirePoint.x-p.x,wirePoint.y-p.y,4*p.s)
 $('#stroke').innerHTML=paintStroke(`M${a.x} ${a.y} L${wirePoint.x} ${wirePoint.y}`,{width:Math.max(.45,2*p.s),color:themeInk(),scale:p.s,direction:'forward',pattern:'dash'},'draft')
}


function updateSpinButton(){
 const button=$('#orbitHud button'),playing=!!rotationFrame
 if(button._playing===playing)return
 button._playing=playing
 const label=playing?'暂停自动环绕':'自动环绕'
 button.title=label;button.setAttribute('aria-label',label)
 button.setAttribute('aria-pressed',String(playing))
 button.classList.toggle('active',playing)
 button.innerHTML=ic(playing?'pause':'play',19)
}
function refreshOrbit(){
 const pod=$('#orbitPod')
 setUiHidden(pod,!customLayout&&(!b.view.three||!!panel||mode==='pen'||mode==='connect'||mode==='follow'||selected.size>1))
 if(pod.hidden)return
 updateSpinButton()
 if(!preparingFlight||customLayout)drawSphere(customLayout)
}
function startOrbit(){
 if(rotationFrame){stopOrbit();return}
 if(!b.view.three)return
 // Do not force a new scale when starting playback. Wait until the
 // projected scene actually reaches an edge, then fit the orbit once.
 let watchEdges=true
 lastAngleTime=performance.now()
 function advance(t){
   if(!b.view.three||document.hidden||panel){stopOrbit();return}
   b.view.yaw=wrap(b.view.yaw+clamp(t-lastAngleTime,0,100)*prefs().speed*Math.PI/180000)
   lastAngleTime=t;layout()
   if(watchEdges&&positions.size&&!insideRoom(editRoom())){watchEdges=false;fit(true)}
   rotationFrame=requestAnimationFrame(advance)
 }
 rotationFrame=requestAnimationFrame(advance);refreshOrbit()
}
function stopOrbit(){
 if(!rotationFrame)return
 cancelAnimationFrame(rotationFrame);rotationFrame=0;refreshOrbit()
 if(!pauseProjection())requestLayout()
 deferSave()
}
function translateView(v,original,from,to){
 v.x=bound(original.x+from.x-to.x);v.y=bound(original.y+from.y-to.y)
 if(v.three)v.cz=bound((original.cz||0)+from.z-to.z)
}
// Intersect a screen displacement with the card's existing layer. Close
// to edge-on, that intersection can escape to infinity. In that case use
// the bounded camera-plane delta while leaving the layer itself intact.
function dropOnPlane(cam,x,y,z,fallback){
 const pos=cam.unproject(x,y,z)
 if(Math.abs(pos.z-z)<1e-5&&Number.isFinite(pos.x)&&Number.isFinite(pos.y))return pos
 return fallback
}
function dragItems(g,p){
 const v=b.view,from=g.cam.atDepth(g.start.x,g.start.y,g.d),to=g.cam.atDepth(p.x,p.y,g.d)
 const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z
 // A grouped child stays on its group's surface. Unbound cards, groups
 // and independent annotations travel through XYZ as in 1.8.1.
 const anchor=g.node
 let plane=null
 if(v.three&&anchor?.parent&&!g.moving.some(t=>t.n.id===anchor.parent)){
   const z=depth(anchor)-(positions.get(anchor.id)?.inset||0)
   const start=g.moving.find(t=>t.n===anchor)
   if(start){
     const o=g.cam.project(start.x,start.y,z)
     const q=dropOnPlane(g.cam,o.x+p.x-g.start.x,o.y+p.y-g.start.y,z,null)
     if(q)plane={dx:q.x-start.x,dy:q.y-start.y}
   }
 }
 for(const item of g.moving){
   const n=item.n
   if(item.inkPlane){
     const a=item.inkPlane.local(g.start),z=item.inkPlane.local(p)
     n.x=bound(item.x+z.x-a.x);n.y=bound(item.y+z.y-a.y)
     continue
   }
   const local=plane&&n.parent===anchor.parent
   n.x=bound(item.x+(local?plane.dx:dx));n.y=bound(item.y+(local?plane.dy:dy))
   if(v.three&&v.gap>0&&!n.parent&&!n.inkOwner)n.shift=clamp(item.shift+dz/v.gap,-50,50)
 }
}
function projectDrag(g,p){
 if(g.type==='move'){
   dragItems(g,p)
   for(const {n} of g.moving)if(n.inkOwner&&!g.moving.some(t=>t.n.id===n.inkOwner))adjustInk(n)
 }
 else translateView(b.view,g.view,g.cam.atDepth(g.start.x,g.start.y),g.cam.atDepth(p.x,p.y))
 requestLayout()
}
function handleAction(act,d,el){
 if(conditionAction(act,d,el)||convertAction(act,d,el))return true
 if(handleControls(act,d,el)||specialAction(act,d,el))return true
 switch(act){
 case 'preferences':if(panel==='preferences'){closePanel();toolsState()}else openPanel('preferences');break
 case 'flip':switchView();break
 case 'deleteBoardDirect':confirmBoardDeletion(d.id,d.child);break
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
   if(n?.type==='image')openDetail(n,()=>showModal('图片',`<img class="fullimage" src="${esc(n.data)}" alt="${esc(titleOf(n))}">`,null,'关闭'))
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
 case 'shapes':showShapes(el);break
 case 'followAgain':{
   const mark=here(d.id)
   if(mark)resumeFollow(mark,previousInkHost(mark))
   break
 }
 case 'chooseHost':startFollow(here(d.id));break
 case 'detachInk':{
   const n=here(d.id)
   if(n?.inkOwner){remember();n.lastInkOwner=n.inkOwner;transferInk(n,null);attachInk(n,null);renderCards();save();toast('批注已独立')}
   break
 }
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
 case 'autoLineColor':setLine('color','');break
 case 'lineDefault':{
   const line=selectedLine()?.obj
   if(line)confirmReset('恢复关系线默认样式？','将重置这条关系线的颜色、粗细、方向和线型。',()=>{
     if(selectedLine()?.obj===line)setLine()
   })
   break
 }
 case 'removeLine':removeLine();break
 case 'startEdge':beginLine(here(d.id)||current());break
 case 'spin':startOrbit();break
 case 'dismiss':break
 default:return false
 }
 return true
}


// Anchor in screen space. Only the visible disc follows the projected corner scale.
const portNodes=new Map()
let resizeOwner=null
function renderPorts(){
 const enabled=!(gesture?.type==='box'&&gesture.moved)&&selected.size===1&&mode==='select'&&!panel&&!customLayout&&!editor&&!heldSpace&&!!cameraNow
 const target=enabled?elements.get(selected.values().next().value):null
 if(resizeOwner!==target){
   resizeOwner?.removeAttribute('data-resizable')
   if(resizeOwner?._lite)resizeOwner.replaceChildren()
   if(target?._lite)target.innerHTML=grip
   target?.setAttribute('data-resizable','')
   resizeOwner=target
 }
 for(const [id,el] of portNodes){
   if(!enabled||!selected.has(id)||!positions.has(id)){el.remove();portNodes.delete(id)}
 }
 if(!enabled)return
 for(const id of selected){
   const n=here(id),pos=positions.get(id),card=elements.get(id)
   if(!n||!card||!pos||!visibleItem(n))continue
   let dot=portNodes.get(id)
   if(!dot){
     dot=document.createElement('span')
     dot.className='portGrip';dot.dataset.port=id;dot.tabIndex=0
     dot.setAttribute('role','button')
     dot.title='拖到另一张卡片建立关系线，点按管理连线'
     dot.setAttribute('aria-label','建立或管理关系线')
     stage.append(dot);portNodes.set(id,dot)
   }
   if(pos.edge||card.style.visibility==='hidden'){setUiHidden(dot,true);continue}
   const point=pos.port||boundsFor(n,pos.back||pos.inkBack?cameraNow.opposite():cameraNow,pos.surface||pos,card.offsetWidth,card.offsetHeight)[1]
   setUiHidden(dot,point.x<0||point.y<0||point.x>cameraNow.cx*2||point.y>cameraNow.cy*2)
   const size=clamp(point.s||(pos.surface||pos).s,.16,1.4)
   const hit=Math.round((finePointer()?36:40)*clamp(Math.sqrt(size),.42,1))
   if(dot._portSize!==size){
     dot._portSize=size
     dot.style.setProperty('--portZoom',String(size))
     dot.style.setProperty('--hit',hit+'px')
   }
   if(!dot.hidden&&(dot._x!==point.x||dot._y!==point.y)){
     dot._x=point.x;dot._y=point.y
     dot.style.transform=`translate3d(${point.x}px,${point.y}px,0) translate(-50%,-50%)`
   }
 }
}
let portTarget=null
function clearPort(){
 portTarget?.classList.remove('wireTarget');portTarget=null
 stage.classList.remove('wiring')
 $('#stroke').innerHTML=''
}
function updatePort(g,p){
 const n=hitCard(p,g.node.id,true)
 const card=n&&elements.get(n.id)
 if(card!==portTarget){
   portTarget?.classList.remove('wireTarget');portTarget=card
   card?.classList.add('wireTarget')
 }
 const a=g.corner
 const c=n?'var(--accent)':themeInk()
 $('#stroke').innerHTML=paintStroke(`M${a.x} ${a.y} L${p.x} ${p.y}`,{width:2.25,color:c,scale:1,direction:'forward',pattern:n?'solid':'dash'},'draft')
}
function portMenu(n){
 if(!n)return
 if(relationsFor(n).length)manageLines(n)
 else beginLine(n)
}
function finishPort(g,p){
 const target=g.moved&&hitCard(p,g.node.id,true)
 clearPort();pauseClick()
 if(!g.moved){portMenu(g.node);return}
 if(!target||!here(g.node.id))return
 connect(g.node.id,target.id,true)
}
function abortPort(){
 if(gesture?.type!=='port')return
 pointers.clear();gesture=null;clearPort()
}
window.addEventListener('blur',()=>{if(stage.classList.contains('wiring'))clearPort()})


// The orbit ball captures its drag. Some mobile WebViews then omit the
// next compatibility click, so consume a deliberate playback tap once.
function bindSpinTap(hud){
 const button=hud.querySelector('button')
 let press=null,handled=false
 button.addEventListener('pointerdown',e=>{
   handled=false
   press=e.pointerType==='touch'&&e.isPrimary?{id:e.pointerId,x:e.clientX,y:e.clientY}:null
 })
 button.addEventListener('pointercancel',()=>{press=null})
 button.addEventListener('pointerup',e=>{
   const t=press;press=null
   if(!t||e.pointerId!==t.id)return
   handled=true
   if(Math.hypot(e.clientX-t.x,e.clientY-t.y)<=12&&button.contains(document.elementFromPoint(e.clientX,e.clientY)))button.click()
 })
 button.addEventListener('click',e=>{
   if(e.isTrusted&&e.detail&&handled){handled=false;e.preventDefault();e.stopPropagation()}
 })
}

// Keep the selected-card toolbar stable between projections. Only the
// visibility of this control changes; neighbouring buttons retain focus.
function depthButton(n){
 if(n.parent||n.inkOwner)return ''
 const label='左右滑动调整 Z 轴，向右增加，向左减小'
 return '<button type="button" data-a="depthDrag" role="slider" aria-orientation="horizontal" aria-label="'+label+'" title="'+label+'" aria-valuemin="'+(n.z-50)+'" aria-valuemax="'+(n.z+50)+'" aria-valuenow="'+(n.z+(n.shift||0))+'">'+ic('depthDrag',20)+'</button>'
}
function syncDepthValue(el,n){
 const z=+(n.z+(n.shift||0)).toFixed(2)
 el.setAttribute('aria-valuemin',n.z-50);el.setAttribute('aria-valuemax',n.z+50)
 el.setAttribute('aria-valuenow',z)
 el.dataset.depth=z
}
function bindDepthDrag(bar){
 let t=null
 const active=()=>!customLayout&&b.view.three&&selected.size===1&&here(selected.values().next().value)
 const key='[data-a=depthDrag]'
 bar.addEventListener('pointerdown',e=>{
   const el=e.target.closest(key),n=active()
   if(!el||!n||e.button!==0||!e.isPrimary||t)return
   e.preventDefault();stopFly();stopOrbit()
   t={id:e.pointerId,el,n,shift:n.shift||0,x:e.clientX,y:e.clientY,unit:clamp(b.view.gap*b.view.s,42,135)}
   el.setPointerCapture(t.id)
   syncDepthValue(el,n);el.classList.add('depthActive')
 })
 function move(e){
   if(!t||t.id!==e.pointerId||active()!==t.n)return
   const d=e.clientX-t.x
   if(!t.moved&&(Math.abs(d)<4||Math.abs(d)<Math.abs(e.clientY-t.y)))return
   if(!t.moved){remember();t.moved=true}
   t.n.shift=clamp(t.shift+d/t.unit,-50,50)
   syncDepthValue(t.el,t.n);requestLayout()
 }
 function finish(e){
   if(!t||e.pointerId!==t.id)return
   if(e.type==='pointerup')move(e)
   const done=t;t=null
   done.el.classList.remove('depthActive')
   if(done.moved&&here(done.n.id)===done.n){layout();save()}
 }
 bar.addEventListener('pointermove',move)
 for(const event of ['pointerup','pointercancel','lostpointercapture'])bar.addEventListener(event,finish)
 bar.addEventListener('keydown',e=>{
   const el=e.target.closest(key),n=active()
   if(!el||!n||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
   e.preventDefault();e.stopPropagation()
   if(!e.repeat)remember()
   n.shift=clamp((n.shift||0)+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?.01:.1),-50,50)
   syncDepthValue(el,n);requestLayout();deferSave()
 })
}

