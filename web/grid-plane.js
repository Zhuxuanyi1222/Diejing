'use strict'
// The worker sees only a camera snapshot and a colour. The editable sheet,
// card faces and full-resolution photos never cross this boundary.
// One immutable XY lattice, at world Z = 0. Project the same points from
// either side of the sheet. No switching between camera-facing axis planes.
function paintDepthGrid(ctx,job){
 const {v,width,height,light,ink,d,focal}=job
 const step=job.step,s=v.s,f=focal
 const a=Math.cos(v.yaw),b=Math.sin(v.yaw),c=Math.cos(v.pitch),t=Math.sin(v.pitch)
 const z=-(v.cz||0)*s,dx=(Math.round(v.x/step)*step-v.x)*s,dy=(Math.round(v.y/step)*step-v.y)*s
 const cx=width*.5,cy=height*.5,space=step*s
 const reach=Math.min(light?56:88,Math.ceil(Math.hypot(cx,cy)*1.9/space)+2)
 const parallel=Math.abs(a*c-z/f)
 ctx.save();ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle=ink
 ctx.globalAlpha=parallel<.02?.24:.19
 ctx.beginPath()
 for(let i=-reach;i<=reach;i++){
   const x=dx+i*space,rx=a*x+b*z,rz=-b*x+a*z
   for(let j=-reach;j<=reach;j++){
     const y=dy+j*space,depth=t*y+c*rz
     if(depth>=f*.78)continue
     const k=f/(f-depth),px=cx+rx*k,py=cy+(c*y-t*rz)*k
     if(px< -2||px>width+2||py< -2||py>height+2)continue
     const r=Math.max(.55,Math.min(1.65,1.02*k))
     if(light)ctx.rect(px-r,py-r,r*2,r*2)
     else{ctx.moveTo(px+r,py);ctx.arc(px,py,r,0,Math.PI*2)}
   }
 }
 ctx.fill();ctx.restore()
}

if(typeof document==='undefined'){
 importScripts('model.js')
 let surface=null
 self.onmessage=({data:job})=>{
   const {w,h}=job
   if(!surface)surface=new OffscreenCanvas(w,h)
   if(surface.width!==w)surface.width=w
   if(surface.height!==h)surface.height=h
   // transferToImageBitmap starts a fresh transparent backing store.
   paintDepthGrid(surface.getContext('2d'),job)
   const frame=surface.transferToImageBitmap()
   self.postMessage(frame,[frame])
 }
}

// Bound memory and latency to one active frame and one replaceable target.
// A reset abandons in-flight work without waiting or starting another worker.
const gridPlane={worker:null,busy:null,next:null,timer:0,fallback:false}
function resetDepthGrid(){
 gridPlane.next=null
 if(gridPlane.busy)gridPlane.busy.discard=true
}
function commitDepthGrid(job,frame){
 const {w,h}=job
 if(grid.width!==w)grid.width=w
 if(grid.height!==h)grid.height=h
 // Transfer ownership directly to the compositor, without a full-size
 // bitmap copy through the UI thread. If an engine has no bitmaprenderer
 // use the normal canvas path for all frames on this surface.
 const q=gridPlane
 if(frame&&!q.attempted){
   q.attempted=true
   try{q.output=grid.getContext('bitmaprenderer')}catch{}
 }
 if(q.output){
   if(frame)q.output.transferFromImageBitmap(frame)
   else{
     const fallback=new OffscreenCanvas(w,h)
     paintDepthGrid(fallback.getContext('2d'),job)
     const bitmap=fallback.transferToImageBitmap()
     try{q.output.transferFromImageBitmap(bitmap)}finally{bitmap.close()}
   }
 }else{
   const ctx=grid.getContext('2d')
   ctx.setTransform(1,0,0,1,0,0)
   if(frame){
     ctx.save()
     try{ctx.globalCompositeOperation='copy';ctx.drawImage(frame,0,0)}
     finally{ctx.restore()}
   }else{
     ctx.clearRect(0,0,w,h)
     paintDepthGrid(ctx,job)
   }
 }
 if(grid.style.backgroundImage)grid.style.backgroundImage=''
}
function fallbackDepthGrid(){
 const q=gridPlane
 clearTimeout(q.timer)
 q.worker?.terminate();q.worker=null;q.fallback=true
 const job=q.next||q.busy
 q.next=q.busy=null
 if(job&&!job.discard)commitDepthGrid(job,null)
}
function dispatchDepthGrid(){
 const q=gridPlane
 if(q.busy||!q.next)return
 if(q.fallback){fallbackDepthGrid();return}
 try{
   if(!q.worker){
     if(typeof Worker!=='function'||typeof OffscreenCanvas!=='function'){fallbackDepthGrid();return}
     const worker=q.worker=new Worker('grid-plane.js')
     worker.onerror=worker.onmessageerror=e=>{
       e.preventDefault()
       if(q.worker===worker)fallbackDepthGrid()
     }
     worker.onmessage=({data:frame})=>{
       try{
         if(q.worker!==worker)return
         clearTimeout(q.timer)
         const job=q.busy
         if(job&&!job.discard)commitDepthGrid(job,frame)
         q.busy=null
       }catch{fallbackDepthGrid()}
       finally{frame.close()}
       dispatchDepthGrid()
     }
   }
   q.busy=q.next;q.next=null
   q.worker.postMessage(q.busy)
   q.timer=setTimeout(fallbackDepthGrid,3000)
 }catch{fallbackDepthGrid()}
}
function queueDepthGrid(cam,width,height,step,d,light){
 const w=Math.round(width*d),h=Math.round(height*d)
 if(!w||!h){resetDepthGrid();return}
 const {x,y,cz,s,yaw,pitch}=viewNow(),ink=darkMode()?'#eeeeee':'#2a2a2a'
 const q=gridPlane,a=q.busy
 if(a&&(a.ink!==ink||a.width!==width||a.height!==height||a.d!==d))a.discard=true
 q.next={w,h,width,height,v:{three:true,x,y,cz,s,yaw,pitch},ink,step,d,light,focal:cam.focal}
 dispatchDepthGrid()
}
