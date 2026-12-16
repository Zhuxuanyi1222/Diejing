
'use strict'

// Attach to the projected hull, then lift the two anchors onto their own planes.
// Bézier control points and the raised arc are in world space. Screen radii
// below use each section's projected scale, including along straight cables.
function wireRoute3D(p,q,l,cam,diameter){
 const dx=q.x-p.x,dy=q.y-p.y,hor=Math.abs(dx)>=Math.abs(dy),straight=l.route==='straight'
 const rim=(o,u,v)=>rimPoint(o,u,v,Math.max(1.2,(1.8+diameter*.5)*o.s))
 const rx=straight||hor?dx:0,ry=straight||!hor?dy:0
 let a=rim(p,rx,ry),z=rim(q,-rx,-ry)
 const k=l.scale
 let bend=false
 if((hor?(z.x-a.x)*Math.sign(dx):(z.y-a.y)*Math.sign(dy))<8*k){
   // When projected cards cross, the straight segment between their centres
   // would be inside both cards. Go around the pair until their rims separate.
   a=rim(p,dx,dy);z=rim(q,-dx,-dy)
   if((z.x-a.x)*dx+(z.y-a.y)*dy<=0){
     bend=true;a=rim(p,hor?0:-1,hor?-1:0);z=rim(q,hor?0:-1,hor?-1:0)
   }
 }
 const u=cam.atDepth(a.x,a.y,p.d),v=cam.atDepth(z.x,z.y,q.d)
 const from=cam.project(u.x,u.y,u.z),to=cam.project(v.x,v.y,v.z)
 if(straight&&!bend)return [from,to]
 const x=(a.x+z.x)/2,y=(a.y+z.y)/2
 const extent=Math.max(18,54*k)
 const crossX=bend?Math.min(a.x,z.x)-extent:x,crossY=bend?Math.min(a.y,z.y)-extent:y
 const across=bend?!hor:hor
 const c=cam.atDepth(across?crossX:a.x,across?a.y:crossY,(2*p.d+q.d)/3)
 const e=cam.atDepth(across?crossX:z.x,across?z.y:crossY,(p.d+2*q.d)/3)
 if(l.route==='elbow'||straight)return [from,cam.project(c.x,c.y,c.z),cam.project(e.x,e.y,e.z),to]
 const len=Math.hypot(z.x-a.x,z.y-a.y)
 const rise=bend?0:Math.min(48,len*.22/k)
 c.z+=rise;e.z+=rise
 const points=[from],steps=clamp(Math.ceil(len/24),8,20)
 for(let i=1;i<steps;i++){
   const t=i/steps,r=1-t,h=r*r*r,j=3*r*r*t,m=3*r*t*t,s=t*t*t
   points.push(cam.project(h*u.x+j*c.x+m*e.x+s*v.x,h*u.y+j*c.y+m*e.y+s*v.y,h*u.z+j*c.z+m*e.z+s*v.z))
 }
 points.push(to)
 return points
}

// A swept tube is rendered as nested bands on its visible half. All dashes
// share the same four paths, keeping the number of DOM nodes constant.
function paintWire3D(p,q,l,key,id,cam){
 const diameter=clamp(l.width/l.scale,1,8)*1.46+1
 const route=wireRoute3D(p,q,l,cam,diameter)
 const nodes=[]
 let length=0,maxRadius=0
 for(const pt of route){
   if(!Number.isFinite(pt.x+pt.y+pt.s)||pt.d>=cam.focal*.95)return ''
   const prev=nodes[nodes.length-1]
   if(prev){
     const ds=Math.hypot(pt.x-prev.x,pt.y-prev.y)
     if(ds<.05)continue
     length+=ds/Math.sqrt(pt.s*prev.s)
   }
   pt.arc=length;pt.r=Math.max(.85,pt.s*diameter/2)
   maxRadius=Math.max(maxRadius,pt.r);nodes.push(pt)
 }
 if(nodes.length<2)return ''
 const rnd=x=>Math.round(x*10)/10
 const xy=(p,x=0,y=0)=>rnd(p.x+x)+' '+rnd(p.y+y)
 const spine='M'+nodes.map(p=>xy(p)).join('L')
 const point=s=>{
   if(s<=0)return nodes[0]
   if(s>=length)return nodes[nodes.length-1]
   let i=1
   while(nodes[i].arc<s)i++
   const a=nodes[i-1],z=nodes[i],k=(s-a.arc)/(z.arc-a.arc)
   return {x:a.x+(z.x-a.x)*k,y:a.y+(z.y-a.y)*k,d:a.d+(z.d-a.d)*k,r:a.r+(z.r-a.r)*k}
 }
 const dark=darkMode(),contrast=document.documentElement.dataset.contrast==='true'
 const shades=contrast?[dark?'#fff':'#08090b',dark?'#e9f1ff':'#303641',dark?'#fff':'#60636a',dark?'#fff':'#999']:
   dark?['#596678','#929fb1',l.color,'#f5fbff']:['#2a3444',l.color,'#8190a3','#d5e1f0']
 const bands=['','','','']
 const cut=[[-1,1],[-.9,.67],[-.77,.23],[-.57,-.27]]
 const layers=maxRadius<1.35?2:4
 function tube(lo,hi){
   const span=[point(lo)]
   for(const n of nodes)if(n.arc>lo+.01&&n.arc<hi-.01)span.push(n)
   span.push(point(hi))
   const normals=span.map((n,i)=>{
     const a=span[Math.max(0,i-1)],b=span[Math.min(i+1,span.length-1)]
     const u=Math.hypot(n.x-a.x,n.y-a.y)||1,v=Math.hypot(b.x-n.x,b.y-n.y)||1
     const ux=(n.x-a.x)/u,uy=(n.y-a.y)/u,vx=(b.x-n.x)/v,vy=(b.y-n.y)/v
     // Bisect the corner tangents, independent of the preceding segment length.
     const k=n.r/Math.max(.7,1+ux*vx+uy*vy)
     return [-(uy+vy)*k,(ux+vx)*k]
   })
   for(let j=0;j<layers;j++){
     const [low,high]=cut[j],left=[],right=[]
     for(let i=0;i<span.length;i++){
       const [x,y]=normals[i]
       left.push(xy(span[i],x*low,y*low));right.push(xy(span[i],x*high,y*high))
     }
     const cap=n=>`A${rnd(n.r*(high-low)/2)} ${rnd(n.r*(high-low)/2)} 0 0 1 `
     bands[j]+='M'+left.join('L')+cap(span[span.length-1])+right.reverse().join('L')+cap(span[0])+left[0]+'Z'
   }
 }
 function bead(n){
   for(let j=0;j<layers;j++){
     const r=rnd(n.r*[1,.85,.63,.24][j]),shift=-n.r*j*.11
     bands[j]+=`M${xy(n,shift-r,shift)}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`
   }
 }
 const start=l.direction==='reverse'||l.direction==='both',end=l.direction==='forward'||l.direction==='both'
 const head=Math.min(8+diameter*1.65,length*(start&&end ? .39 : .66))
 const lo=start?head*.91:0,hi=length-(end?head*.91:0),span=hi-lo
 if(l.pattern==='dot'){
   const count=clamp(Math.round(span/(diameter*1.72+3)),1,45)
   for(let i=0;i<=count;i++)bead(point(lo+i*span/count))
 }else if(l.pattern==='dash'&&span>diameter*3+6){
   const count=clamp(Math.round(span/(diameter*4+9)),2,29)
   const stride=span/(count-.48)
   for(let i=0;i<count;i++)tube(lo+i*stride,Math.min(hi,lo+(i+.52)*stride))
 }else tube(lo,hi)
 function cone(reverse){
   const tip=point(reverse?0:length),base=point(reverse?head:length-head)
   const dx=tip.x-base.x,dy=tip.y-base.y,dist=Math.hypot(dx,dy)
   if(dist<.1)return ''
   const r=Math.min(2.65*base.r+1,dist*.55),nx=-dy/dist*r,ny=dx/dist*r
   const side=(k,f=0)=>xy(base,k*nx-f*ny,k*ny+f*nx)
   const round=clamp((tip.d-base.d)/(dist+1),-.5,.5)
   const t=xy(tip),a=side(-1),z=side(1),b=side(.08,-.27),c=side(-.65,-.17)
   return `<path fill="${shades[0]}" d="M${t}L${a}Q${side(0,-.37)} ${z}Z"/>`+
     `<path fill="${shades[2]}" d="M${t}L${a}Q${c} ${b}Z"/>`+
     `<path fill="${shades[3]}" d="M${t}L${side(-.73,-.09)}L${side(-.37,-.15)}Z"/>`+
     `<path fill="${shades[1]}" d="M${t}L${b}Q${side(.66,-.23)} ${z}Z"/>`+
     (round<0?`<path fill="${shades[0]}" d="M${a}Q${side(0,round)} ${z}Q${side(0,-round)} ${a}Z"/>`:'')
 }
 const active=panel==='line'&&lineKey===key
 const halo=active?`<path d="${spine}" fill="none" stroke="${l.color}" stroke-width="${rnd(maxRadius*2+10)}" stroke-linejoin="round" stroke-linecap="round" opacity=".22"/>`:''
 const body=bands.map((d,i)=>d?`<path fill="${shades[i]}" d="${d}"/>`:'').join('')
 const hit=`<path class="wireHit" d="${spine}" fill="none" stroke="transparent" stroke-linejoin="round" stroke-linecap="round" stroke-width="${rnd(Math.max(finePointer()?12:24,maxRadius*2+9))}" data-a="lineEditor" data-wire="${esc(key)}" tabindex="0" role="button" aria-label="编辑关系线"><title>编辑关系线</title></path>`
 return `<g id="${id}" class="wire3D">${halo}${body}${start?cone(true):''}${end?cone(false):''}${hit}</g>`
}

