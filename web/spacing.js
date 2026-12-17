'use strict'
// Resolve intersections in document coordinates only on committed edits.
// Neither camera motion nor asynchronous image decoding writes placement.
function separateCards(movers=[],{all=false,flat=false}={}){
 const moving=new Set(Array.from(movers,n=>n.id))
 if(!all&&!moving.size)return false
 const index=new Map(),groups=new Map(),roots=[],planes=new Map()
 const spatial=b.view.three&&!flat
 for(const n of b.items){
   index.set(n.id,n)
   if(n.type==='group')groups.set(n.id,{n,children:[],pending:0})
 }
 for(const n of b.items){
   if(n.box||n.conditionOf||n.inkOwner)continue
   const parent=groups.get(n.parent)
   if(parent&&parent.n!==n){
     parent.children.push(n)
     if(n.type==='group')parent.pending++
   }else if(n.type!=='pen')roots.push(n)
 }
 const changedFrames=[],sizes=new Map()
 const pitch=prefs().snap?gridPitch(b.view.s):0
 let changed=false
 function bounds(n){
   const group=n.type==='group',title=group?44:0
   let size=sizes.get(n)
   if(!size){
     const el=elements.get(n.id)
     size=group?shownSize(n):el?measureFace(n,el):frameSize(n,{})
     // Reserve the original image box while its pixels are still loading.
     const photo=n.type==='image'&&!n.size?n._frame?.h:0
     size={w:size.w,h:Math.max(size.h,photo||0)}
     sizes.set(n,size)
   }
   const w=size.w,h=size.h+title,l=n.x-w/2,t=n.y-size.h/2-title
   return {n,w,h,l,t,r:l+w,d:t+h}
 }
 // Move a group as a rigid unit. Attached strokes are resolved from their
 // host only once, after the final coordinates of all ancestors are known.
 function translate(n,dx,dy){
   const list=[n]
   for(let i=0;i<list.length;i++){
     const card=list[i]
     card.x=bound(card.x+dx);card.y=bound(card.y+dy)
     const group=groups.get(card.id)
     if(group)for(const child of group.children)list.push(child)
   }
   changed=true
 }
 function resolve(nodes,owner=null){
   if(nodes.length<2)return
   const every=all||owner&&moving.has(owner.id)
   if(!every&&!nodes.some(n=>moving.has(n.id)))return
   const siblings=nodes.filter(n=>n.type!=='pen')
   if(siblings.length<2)return
   const field=spacingField(),waiting=[]
   const frame=owner?bounds(owner):null
   if(frame)frame.t+=44
   // First reserve every existing free position. A displaced card cannot
   // push a chain of otherwise unrelated cards out of the way.
   if(!every)for(const n of siblings)if(!moving.has(n.id))field.add(bounds(n))
   for(const n of siblings){
     if(!every&&!moving.has(n.id))continue
     const r=bounds(n)
     if(field.hit(r.l,r.t,r.w,r.h))waiting.push(r)
     else field.add(r)
   }
   if(!waiting.length)return
   for(const r of waiting){
     const slot=field.slot(r,frame,pitch)
     if(slot)translate(r.n,slot.x-r.l,slot.y-r.t)
     field.add(bounds(r.n),true)
   }
   if(!owner)return
   // Grow only an exhausted group. Preserve its old footprint and the
   // world positions of existing children, including nested group titles.
   const a=field.extent
   const l=Math.min(frame.l,a.l-16),t=Math.min(frame.t,a.t-16)
   const r=Math.max(frame.r,a.r+16),d=Math.max(frame.d,a.d+16)
   if(l===frame.l&&r===frame.r&&t===frame.t&&d===frame.d)return
   owner.x=bound((l+r)/2);owner.y=bound((t+d)/2)
   owner.w=Math.ceil(r-l);owner.h=Math.ceil(d-t)
   if(Math.max(owner.w,owner.h)>prefs().cardLimit)delete owner.manualSize
   sizes.delete(owner);moving.add(owner.id)
   changedFrames.push(owner);changed=true
 }
 // Process the inner groups first. Parent frames then use the final child
 // dimensions. A malformed imported parent cycle never enters the queue.
 const ready=[]
 for(const g of groups.values())if(!g.pending)ready.push(g)
 for(const g of ready){
   resolve(g.children,g.n)
   const parent=groups.get(g.n.parent)
   if(parent&&!--parent.pending)ready.push(parent)
 }
 if(spatial){
   for(const n of roots){
     const z=depth(n)
     if(!planes.has(z))planes.set(z,[])
     planes.get(z).push(n)
   }
   for(const nodes of planes.values())resolve(nodes)
 }else resolve(roots)
 for(const n of changedFrames){
   const el=elements.get(n.id)
   if(!el)continue
   el.style.width=n.w+'px';el.style.height=n.h+'px';el._geometry=null
 }
 if(changed){
   const prev=layoutIndex;layoutIndex=index
   try{syncInk()}finally{layoutIndex=prev}
   if(sceneState?.owner===b)sceneState.plan=null
 }
 return changed
}

// Short-lived spatial hash per sibling set. Large frames stay in a separate
// list to bound allocation, even at the maximum board size.
function spacingField(){
 const cells=new Map(),wide=[],placed=[]
 const extent={l:Infinity,t:Infinity,r:-Infinity,d:-Infinity}
 const bucket=x=>Math.floor(x/384)
 let last=null
 function add(a,moved=false){
   if(moved)last=a
   placed.push(a)
   extent.l=Math.min(extent.l,a.l);extent.r=Math.max(extent.r,a.r)
   extent.t=Math.min(extent.t,a.t);extent.d=Math.max(extent.d,a.d)
   const l=bucket(a.l),r=bucket(a.r),t=bucket(a.t),d=bucket(a.d)
   if((r-l+1)*(d-t+1)>128){wide.push(a);return}
   for(let y=t;y<=d;y++)for(let x=l;x<=r;x++){
     const key=y*65536+x
     if(!cells.has(key))cells.set(key,[])
     cells.get(key).push(a)
   }
 }
 function hit(x,y,w,h){
   const right=x+w,down=y+h
   const test=a=>a.l<right-.001&&a.r>x+.001&&a.t<down-.001&&a.d>y+.001
   const l=bucket(x),r=bucket(right),t=bucket(y),d=bucket(down)
   if((r-l+1)*(d-t+1)>128)return placed.find(test)
   for(let j=t;j<=d;j++)for(let i=l;i<=r;i++){
     const a=cells.get(j*65536+i)?.find(test)
     if(a)return a
   }
   return wide.find(test)
 }
 function slot(a,frame,step){
   const queue=[],seen=new Set(),gap=16
   const {w,h,l,t}=a
   const title=a.n.type==='group'?44:0
   const aligned=(x,side,offset=0)=>step?(side>0?Math.ceil((x+offset)/step):Math.floor((x+offset)/step))*step-offset:x
   function push(x,y){
     if(Math.abs(a.n.x+x-l)>1e6||Math.abs(a.n.y+y-t)>1e6)return
     const key=x+':'+y
     if(seen.has(key))return
     seen.add(key)
     const spill=frame&&(x<frame.l||y<frame.t||x+w>frame.r||y+h>frame.d)
     queue.push({x,y,cost:(x-l)**2+(y-t)**2+(spill?1e14:0)})
   }
   function around(b,x,y){
     push(aligned(b.r+gap,1),y);push(x,aligned(b.d+gap,1,title))
     push(aligned(b.l-gap-w,-1),y);push(x,aligned(b.t-gap-h,-1,title))
   }
   function take(){
     let best=0
     for(let i=1;i<queue.length;i++)if(queue[i].cost<queue[best].cost)best=i
     const item=queue[best];queue[best]=queue[queue.length-1];queue.pop();return item
   }
   push(l,t)
   // Search obstacle boundaries by increasing displacement. Bound work for
   // an entire imported stack, then use the nearest open perimeter slot.
   for(let count=0;queue.length&&count<28;count++){
     const q=take(),other=hit(q.x,q.y,w,h)
     if(!other)return q
     around(other,q.x,q.y)
   }
   queue.length=0;seen.clear()
   around(extent,l,t)
   if(last)around(last,last.l,last.t)
   while(queue.length){
     const q=take()
     if(!hit(q.x,q.y,w,h))return q
   }
   // At an extreme zoom the next grid point can be beyond the board.
   if(step)return slot(a,frame,0)
 }
 return {add,hit,slot,extent}
}
