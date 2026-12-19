'use strict'
// Only real pointer taps are guarded. The browser still performs the final
// click so Android file pickers and keyboard activation keep user activation.
const dockButtons='#history button[data-a],#toolbar button[data-a],#selection button[data-a]:not([data-a=depthDrag]),#multiTools button:is([data-a=delete],[data-a=duplicate])'
const dockButtonAt=target=>target?.closest?.(dockButtons)
const dockTouch=e=>e.pointerType==='touch'||e.pointerType==='pen'||!!e.sourceCapabilities?.firesTouchEvents
const dockDragThreshold=e=>dockTouch(e)?14:8
let dockPress=null,dockRelease=null,dockArmed=null,dockHint=null
function dockState(){
 return JSON.stringify([b?.id,mode,panel,!!b?.view.three,[...selected]])
}
function usableDockButton(button){
 return !!(button?.isConnected&&!button.disabled&&!button.closest('[hidden],.zoneOff')&&!customLayout&&!panel)
}
function disarmDock(){
 if(!dockArmed)return
 clearTimeout(dockArmed.timer)
 dockArmed.button.classList.remove('dockArmed')
 dockHint.hidden=true;dockArmed=null
}
function syncDockGuard(){
 if(dockArmed&&(!usableDockButton(dockArmed.button)||prefs()?.dockGuard===false||dockState()!==dockArmed.state))disarmDock()
}
function armDock(button){
 disarmDock()
 const key=button.dataset.a
 const verb={undo:uiText('撤销'),redo:uiText('重做'),delete:uiText('删除卡片'),duplicate:uiText('复制卡片'),memo:uiText('查看备注'),
   startEdge:uiText('新建关系线'),cardMenu:uiText('打开更多'),stop:uiText('取消选择'),insert:uiText('打开插入菜单'),
   image:uiText('导入图片'),pen:uiText('开始批注')}
 const label=verb[key]||(uiText('添加')+(names[key]||button.textContent.trim()))
 button.classList.add('dockArmed')
 dockHint.textContent=uiText('再点一次')+label
 dockHint.classList.toggle('warn',key==='delete')
 dockHint.hidden=false
 const r=button.getBoundingClientRect(),w=dockHint.offsetWidth,h=dockHint.offsetHeight
 dockHint.style.left=clamp(Math.round((r.left+r.right-w)/2),8,Math.max(8,innerWidth-w-8))+'px'
 dockHint.style.top=Math.round(r.top>h+24?r.top-h-15:Math.min(innerHeight-h-8,r.bottom+15))+'px'
 dockArmed={button,state:dockState(),expires:performance.now()+2200,timer:setTimeout(disarmDock,2200)}
}
function dockDropAllowed(e,button){
 const r=dockRelease
 if(!r||r.button!==button||r.id!==e.pointerId||r.cancelled||!r.moved||!usableDockButton(button))return false
 // Cursor capture retargets pointerup to the button. Test the actual release
 // position, including a small gutter outside the toolbar, before creating.
 const box=toolbar.getBoundingClientRect(),pad=dockTouch(e)?10:5
 const x=e.clientX,y=e.clientY
 if(x>box.left-pad&&x<box.right+pad&&y>box.top-pad&&y<box.bottom+pad)return false
 if(Math.hypot(x-r.x,y-r.y)<dockDragThreshold(e)*1.75)return false
 const target=document.elementFromPoint(x,y)
 return !!target&&stage.contains(target)&&!target.closest('button,input,a,[contenteditable]')
}
function setupDockGuard(){
 if(dockHint)return
 dockHint=document.createElement('div')
 dockHint.id='dockHint';dockHint.setAttribute('role','status');dockHint.hidden=true
 document.body.append(dockHint)
 const pressed=new Set()
 const enabled=()=>prefs()?.dockGuard!==false
 function abort(){
   disarmDock()
   if(dockPress){
     if(ghost&&ghost.id===dockPress.id){ghost.ui?.remove();ghost=null}
     dockPress.cancelled=true
   }
   if(dockRelease)dockRelease.cancelled=true
 }
 function reset(){
   abort();pressed.clear();dockPress=null;dockRelease=null
 }
 function down(e){
   const button=dockButtonAt(e.target)
   dockRelease=null
   if(customLayout||e.button!==0){disarmDock();return}
   pressed.add(e.pointerId)
   if(pressed.size>1||e.isPrimary===false){
     abort()
     if(button)e.stopImmediatePropagation()
     return
   }
   if(button!==dockArmed?.button||!dockTouch(e))disarmDock()
   syncDockGuard()
   if(!usableDockButton(button))return
   dockPress={button,state:dockState(),id:e.pointerId,touch:dockTouch(e),x:e.clientX,y:e.clientY,moved:false,cancelled:false}
 }
 function track(e){
   const p=dockPress
   if(!p||p.id!==e.pointerId||p.moved)return
   if(Math.hypot(e.clientX-p.x,e.clientY-p.y)>dockDragThreshold(e)){
     p.moved=true;disarmDock()
   }
 }
 function release(e){
   pressed.delete(e.pointerId)
   const p=dockPress
   if(!p||p.id!==e.pointerId)return
   track(e);dockPress=null
   const button=p.button
   p.cancelled=p.cancelled||e.type==='pointercancel'||!usableDockButton(button)||p.state!==dockState()
   if(!p.cancelled&&!p.moved){
     const hit=document.elementFromPoint(e.clientX,e.clientY)
     if(dockButtonAt(hit)!==button)p.cancelled=true
   }
   if(p.cancelled||p.moved)disarmDock()
   dockRelease=p
 }
 function click(e){
   const button=dockButtonAt(e.target)
   if(!button||customLayout){disarmDock();return}
   // Keyboard, switch devices and screen readers may invoke a semantic click
   // without a pointer sequence. Keep these activations single-step.
   if(!e.detail&&!e.pointerType){disarmDock();return}
   const stop=()=>{e.preventDefault();e.stopImmediatePropagation()}
   const r=dockRelease
   if(!r||r.used||r.cancelled||r.moved||r.button!==button||r.state!==dockState()||!usableDockButton(button)){
     stop();return
   }
   r.used=true
   if(!enabled()||!r.touch){disarmDock();return}
   if(dockArmed?.button===button&&dockArmed.state===r.state&&performance.now()<=dockArmed.expires){
     disarmDock();return
   }
   stop()
   if(!menu.hidden){menu.hidden=true;menuCard='';clickedMenu=''}
   armDock(button)
 }
 window.addEventListener('pointerdown',down,true)
 window.addEventListener('pointermove',track,true)
 for(const type of ['pointerup','pointercancel'])window.addEventListener(type,release,true)
 window.addEventListener('lostpointercapture',e=>{
   if(dockPress?.id===e.pointerId){abort();pressed.delete(e.pointerId);dockPress=null}
 },true)
 window.addEventListener('click',click,true)
 for(const type of ['keydown','contextmenu','wheel'])window.addEventListener(type,abort,true)
 for(const type of ['resize','blur','pagehide'])window.addEventListener(type,reset)
 document.addEventListener('visibilitychange',reset)
}
