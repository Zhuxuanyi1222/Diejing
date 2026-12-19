
'use strict'
// A saved note has a quiet one-line preview. No controls on cards with no note.
function memoBadge(n){
 if(!n.memo?.trim())return ''
 const line=n.memo.trim().replace(/\s+/g,' ').slice(0,170)
 return `<button class="memoBadge" data-a="memo" data-id="${esc(n.id)}" aria-label="${uiText('查看备注，')}${esc(line)}" title="${esc(n.memo.slice(0,512))}">${ic('memo',16)}<span class="ellipsis">${esc(line)}</span></button>`
}
// Both menus use the same control, so a whole slider drag is one undo step.
function layerControl(n){
 const layer=rootLayer(inkHost(n)||n)
 const z=Number((layer.z+(layer.shift||0)).toFixed(2)),limit=Math.max(5,Math.ceil(Math.abs(z)))
 const title=layer.type==='group'?uiText('分组层级'):layer!==n?uiText('所属卡片层级'):uiText('3D 层级')
 return `<div class="styleDepth"><label for="layerSlide">${title}</label><input type="range" id="layerSlide" min="-${limit}" max="${limit}" step="0.1" value="${z}"><output for="layerSlide">${z}</output></div>`
}
function wireLayerControl(n){
 const input=menu.querySelector('#layerSlide')
 if(!input)return
 const layer=rootLayer(inkHost(n)||n)
 const update=e=>{
   e.stopPropagation()
   if(here(layer.id)!==layer)return
   const z=clamp(Math.round(input.valueAsNumber*10)/10,-55,55)
   if(!input._modified&&layer.z+(layer.shift||0)===z)return
   if(!input._modified){remember();input._modified=true}
   layer.z=clamp(z,-5,5);layer.manualLayer=true;layer.shift=z-layer.z
   input.nextElementSibling.textContent=z
   if(e.type==='change'){
     input._modified=false
     if(b.view.three)separateCards([layer])
     layout();save()
   }else{requestLayout();deferSave()}
 }
 input.addEventListener('input',update)
 input.addEventListener('change',update)
}
function openStyleMenu(n){
 if(!n)return
 const t=n.type,group=here(n.parent)
 const attrs=`data-id="${esc(n.id)}"`
 const text=t!=='image'||prefs().imageNames
 const title=text&&!['pen','plain'].includes(t)
 const body=text&&!['image','group','file'].includes(t)
 const font=text&&(t!=='pen'||n.kind==='text')
 const color=(key,label)=>{
   const value=safeColor(n[key])||safeColor(prefs()[key])||themeInk()
   return `<label class="pigment"><span>${label}</span><input type="color" value="${value}" data-pigment="${key}" aria-label="${label}"></label>`
 }
 const layerBar=layerControl(n)
 menu.hidden=false;menuCard=n.id;clickedMenu='';menu.className='float context styleMenu'
 menu.innerHTML=`<div class="menuTitle"><span>${uiText('样式与层级')}</span>${btn('dismiss','close',uiText('关闭菜单'))}</div>`+
   `<div class="styleForm">${layerBar}${font?typeSelect(n,true):''}`+
   (title||body?`<div class="cardPigments">${title?color('titleColor',uiText('标题颜色')):''}${body?color('textColor',t==='pen'&&n.kind!=='text'?uiText('笔迹颜色'):uiText('正文颜色')):''}</div>`:'')+
   `</div>`+ (text?item('clearStyle','reset',uiText('跟随全局样式'),attrs):'')+
   (n.size?item('autoSize','fit',uiText('恢复自适应尺寸'),attrs):'')+
   (group?item('freeGroup','unbox',uiText('移出分组'),attrs):'')
 wireLayerControl(n)
 const form=menu.querySelector('.styleForm')
 form.addEventListener('click',e=>e.stopPropagation())
 const apply=e=>{
   e.stopPropagation()
   if(here(n.id)!==n)return
   const input=e.target,d=input.dataset
   const tone=d.pigment
   if(!tone&&!d.typeface)return
   if(!input._modified){remember();input._modified=true}
   if(tone)n[tone]=safeColor(input.value)
   else n.face=input.value
   if(e.type==='change')input._modified=false
   styleCard(n,elements.get(n.id));layout();save()
 }
 form.addEventListener('input',apply)
 form.addEventListener('change',apply)
 const rect=elements.get(n.id).getBoundingClientRect()
 positionMenu(rect.left+20,rect.top+20)
}
function confirmReset(title,body,go,all=false){
 const extra=all?`<label class="resetAck"><input type="checkbox" required>${uiText('我确认要重置所有设置')}</label>`:''
 showModal(title,'<p>'+body+'</p>'+extra,()=>{
   if(all&&!modal.querySelector('.resetAck input')?.checked)return false
   go()
 },all?uiText('重置所有设置'):uiText('确认重置'),true)
 if(all){
   const ack=modal.querySelector('.resetAck input'),submit=modal.querySelector('[type=submit]')
   submit.disabled=true
   ack.onchange=()=>{submit.disabled=!ack.checked}
 }
 modal.querySelector('.actions [data-a=cancel]').focus()
}
function resetPreferences(){
 endFit();manualFitFloor=null
 stopOrbit();stopFly();endTyping()
 resetPhotoBatch()
 data.prefs={language:'zh-CN'}
 for(const board of data.boards){
   const view=board.view
   if(view.cz&&view.gap)view.cz*=165/view.gap
   Object.assign(view,{grid:true,backs:true,front:false,gap:165})
   board.hideMarks=false
 }
 brush='pen';settingPage='look'
 applyPrefs()
 render();placeFloat();save()
 toast(uiText('所有设置已重置，画布内容已保留'))
}
function appearanceAction(act,d){
 if(handleProtection(act,d))return true
 if(act==='resetAll'){
   confirmReset(uiText('重置所有设置？'),uiText('将恢复外观、字体、任务栏、操作偏好和所有画布的显示设置。保留卡片、备注、关系线、自定义卡片样式和导入的字体。'),resetPreferences,true)
   return true
 }
 if(act==='finishText'){finishInline();return true}
 if(!['autoSize','freeGroup','clearStyle'].includes(act))return false
 const n=here(d.id)
 if(!n)return true
 const apply=()=>{
   if(here(n.id)!==n)return
   remember()
   if(act==='autoSize')delete n.size
   else if(act==='freeGroup')n.parent=null
   else{delete n.face;delete n.titleColor;delete n.textColor}
   renderCards();save()
 }
 if(act==='clearStyle')confirmReset(uiText('恢复全局样式？'),uiText('将清除这张卡片自定义的字体和文字颜色。'),apply)
 else apply()
 return true
}
function focusResult(id){
 const n=here(id)
 if(!n)return
 const owner=here(n.conditionOf)||n,box=here(owner.box)
 if(!box&&['goal','list'].includes(n.type)){openPanel('edit',n.id);return}
 const dest=box||owner
 if(box){box.folded=false;owner.openInBox=true}
 if(dest.type==='pen')b.hideMarks=false
 changeMode('select');renderCards();pickCard(dest);focusOn(dest,1)
}
function initInputTools(){
 const button=$('#finishText')
 button.innerHTML=ic('check',17)+uiText('完成')
 button.addEventListener('pointerdown',e=>{
   e.preventDefault();e.stopPropagation()
 })
 // Android WebView may resize the stage or only shrink the visual viewport.
 const adjust=()=>{
   if(!editor)return
   const view=window.visualViewport,limit=view?view.offsetTop+view.height:innerHeight
   button.style.bottom=Math.max(0,innerHeight-limit)+10+'px'
   const el=editor.el,s=Math.max(.06,b.view.s)
   let r=el.getBoundingClientRect()
   const selection=window.getSelection()
   if(selection?.isCollapsed&&selection.rangeCount&&el.contains(selection.anchorNode)){
     const caret=selection.getRangeAt(0).getBoundingClientRect()
     if(caret.height>0)r=caret
   }
   const scroller=el.closest('.cardContent')
   if(scroller&&scroller.scrollHeight>scroller.clientHeight+1){
     const viewport=scroller.getBoundingClientRect()
     // Never move the whole canvas to chase a clipped multi-page text box.
     if(!r.height||r.height>viewport.height||r.bottom<viewport.top-viewport.height||r.top>viewport.bottom+viewport.height)return
     const dy=r.bottom>viewport.bottom?r.bottom-viewport.bottom:r.top<viewport.top?r.top-viewport.top:0
     if(Math.abs(dy)>1){
       scroller.scrollTop+=dy/Math.max(.06,positions.get(editor.n.id)?.s||s)
       return
     }
   }
   const top=document.querySelector('header').getBoundingClientRect().bottom+6
   const high=Math.max(top+42,limit-60)
   if(r.top<top||r.bottom>high){
     const dy=(r.height>high-top?r.top-top:r.bottom>high?r.bottom-high:r.top-top)
     if(!Number.isFinite(dy)||Math.abs(dy)<2||Math.abs(dy)>Math.max(innerHeight,limit))return
     const v=b.view,c=cameraForView()
     const d=positions.get(editor.n.id)?.d||0
     if(!v.three)v.y+=dy/s
     else translateView(v,v,c.atDepth(c.cx,c.cy+dy,d),c.atDepth(c.cx,c.cy,d))
     layout()
   }
 }
 let raf=0
 const afterLayout=()=>{if(editor&&!raf)raf=requestAnimationFrame(()=>{raf=0;adjust()})}
 document.addEventListener('input',afterLayout)
 window.addEventListener('resize',afterLayout)
 window.visualViewport?.addEventListener('resize',afterLayout)
 document.addEventListener('focusin',e=>{if(e.target.isContentEditable)afterLayout()})
}

// Floating panels retain their layout while closing. A second open cancels
// the previous transition before its completion callback can hide the new UI.
let panelMotion=null
function panelBounds(){
 if(drawer.hidden||drawer.inert)return null
 return {kind:drawer.dataset.kind,page:drawer.dataset.page,
   width:drawer.offsetWidth,height:drawer.offsetHeight,left:drawer.offsetLeft,top:drawer.offsetTop}
}
function busyCanvas(){
 return !!b&&(b.items.length>=48||b.edges.length>=96||!!photoGuard?.batch||motionActive())
}
function panelMotionEnabled(){
 return !busyCanvas()&&motionAllowed()&&typeof drawer.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches
}
function stopPanelMotion(){
 if(panelMotion){
   panelMotion.onfinish=null
   panelMotion.cancel()
   panelMotion=null
 }
 drawer.inert=false
 drawer.style.removeProperty('pointer-events')
}
function animatePanelWindow(before){
 drawer.dataset.kind=panel
 drawer.dataset.page=panel==='preferences'?settingPage:''
 const corner=headerPanel()
 drawer.style.transformOrigin=corner?'right top':'center'
 if(!panelMotionEnabled())return
 const ease='cubic-bezier(.19,.88,.25,1)'
 if(!before){
   panelMotion=drawer.animate([
     {opacity:0,transform:corner?'translate(8px,-14px) scale(.91)':'translateY(12px) scale(.95)'},
     {opacity:1,transform:'none'}
   ],{duration:motionTime(310),easing:ease})
   return
 }
 const after=panelBounds()
 const from={},to={}
 for(const k of ['width','height','top','left']){
   if(before[k]===after[k])continue
   from[k]=before[k]+'px';to[k]=after[k]+'px'
 }
 if(Object.keys(from).length)panelMotion=drawer.animate([from,to],{duration:motionTime(270),easing:ease})
 if(before.kind!==panel||before.page!==after.page){
   const pages=['look','type','layout','canvas','files']
   const dx=pages.indexOf(before.page)>pages.indexOf(after.page)?-12:12
   drawer.querySelector('#panelBody')?.animate([
     {opacity:.2,transform:`translateX(${dx}px)`},{opacity:1,transform:'none'}
   ],{duration:motionTime(235),easing:ease})
 }
}
function hidePanelWindow(){
 if(drawer.inert)return
 stopPanelMotion()
 const finish=()=>{
   if(panel)return
   drawer.hidden=true;drawer.innerHTML=''
   stopPanelMotion();resetFloat();endSheet()
   document.body.classList.remove('panel')
 }
 if(drawer.hidden||!panelMotionEnabled()){finish();return}
 drawer.inert=true
 drawer.style.pointerEvents='none'
 const corner=drawer.style.transformOrigin==='right top'&&!drawer.dataset.moved
 panelMotion=drawer.animate([
   {opacity:1,transform:'none'},
   {opacity:0,transform:corner?'translate(6px,-10px) scale(.94)':'translateY(9px) scale(.96)'}
 ],{duration:motionTime(165),easing:'cubic-bezier(.37,0,.75,.37)',fill:'forwards'})
 panelMotion.onfinish=finish
}

// One-way camera readout. Don't recreate a button or walk the dock in a
// wheel/animation loop. A control interaction takes priority over cold reads.
let zoomText=null,uiPriorityUntil=0
function publishZoom(scale){
 if(fitted&&!sameFit())endFit()
 if(!zoomText?.isConnected)zoomText=$('#percent').firstChild
 const rounded=Math.round(scale*100)+'%'
 const text=scale<.01?'<1%':scale<CARD_CONTENT_ZOOM&&rounded===CARD_CONTENT_LABEL?'<'+rounded:rounded
 if(zoomText&&zoomText.nodeValue!==text)zoomText.nodeValue=text
}
function interfaceInput(e){
 return e.target?.closest?.('header,#uiPlane,#drawer,#menu,#modal,#layoutInfo,#finishText,.memoStrip')
}
// Always reserve an actual paint for control input. An elapsed timer alone
// can expire before the next frame on a busy WebView.
let panelPaint=0
function prioritizePanel(){
 if(!busyCanvas())return
 uiPriorityUntil=performance.now()+120
 if(panelPaint)cancelAnimationFrame(panelPaint)
 panelPaint=requestAnimationFrame(()=>{
   panelPaint=requestAnimationFrame(()=>{panelPaint=0})
 })
}
function panelPriority(){return !!panelPaint||performance.now()<uiPriorityUntil}
function prioritizeControls(e){
 const el=interfaceInput(e)
 if(!el)return
 if(el.matches('header,#drawer,#menu,#modal,#layoutInfo')&&busyCanvas())prioritizePanel()
 else uiPriorityUntil=performance.now()+96
}
for(const type of ['pointerdown','keydown','wheel','input','click'])document.addEventListener(type,prioritizeControls,{capture:true,passive:true})
function controlsBusy(){
 return panelPriority()||navigator.scheduling?.isInputPending?.()
}

// Bound the first paint of large search and overview lists. Scroll to
// append in place, with a button for keyboard and screen reader users.
let panelPage=null
function panelEntries(items,size,render){
 panelPage=items.length>size?{items,size,render,offset:size}:null
 return items.slice(0,size).map(render).join('')+
   (panelPage?`<button type="button" class="textbtn full" data-a="moreEntries">${uiText('显示更多')}</button>`:'')
}
function appendEntries(button){
 const page=panelPage
 if(!page||!button||!drawer.contains(button))return
 const {items,offset,size,render}=page
 button.insertAdjacentHTML('beforebegin',items.slice(offset,offset+size).map(render).join(''))
 page.offset+=size
 if(page.offset>=items.length){panelPage=null;button.remove()}
}
document.addEventListener('scroll',e=>{
 const body=e.target
 if(panelPage&&body.id==='panelBody'&&body.scrollTop+body.clientHeight>=body.scrollHeight-120)
   appendEntries(body.querySelector('[data-a=moreEntries]'))
},true)
function switchSettingsPage(page){
 if(panel!=='preferences'||page===settingPage)return
 const before=panelBounds()
 stopPanelMotion()
 settingPage=page
 for(const el of drawer.querySelectorAll('section[data-page]'))el.hidden=el.dataset.page!==page
 for(const el of drawer.querySelectorAll('[data-a=prefTab]'))el.setAttribute('aria-pressed',String(el.dataset.page===page))
 drawer.querySelector('#panelBody').scrollTop=0
 placeFloat();animatePanelWindow(before)
}
