"""Compile original Diejing UI geometry once, outside the WebView."""
import json, base64, os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
web=root.parents[1]/'web'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--no-sandbox'])
 page=browser.new_page()
 paths=json.loads((root/'paths.json').read_text())
 assert len(paths)==81
 atlas=page.evaluate("""async rows=>{
  const s=96,grid=document.createElement('canvas')
  grid.width=grid.height=9*s
  const c=grid.getContext('2d')
  for(const [i,[name,path]] of rows.entries()){
   const stroke=({grid:3,resizeGrip:3,sixDots:3.5,pause:3,emblem:1.13})[name]||1.8
   const src='<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="'+(name==='play'?'black':'none')+'" stroke="black" stroke-width="'+stroke+'" stroke-linecap="round" stroke-linejoin="round">'+(path[0]==='<'?path:'<path d="'+path+'"/>')+'</svg>'
   const img=new Image();img.src='data:image/svg+xml,'+encodeURIComponent(src)
   await img.decode()
   const x=i%9*s,y=Math.floor(i/9)*s
   c.drawImage(img,x,y)
   if(!c.getImageData(x,y,s,s).data.some(Boolean))throw Error(name)
  }
  return grid.toDataURL()
 }""",list(paths.items()))
 # One shared raster mask preserves disabled, active, dark and user colours.
 css=['/* Compiled from tools/ui/paths.json. Masks are inline for offline file origins. */',
 'ui-icon{display:block;flex:none;pointer-events:none;vertical-align:middle;width:var(--glyph-size,20px);height:var(--glyph-size,20px);background-color:currentColor;-webkit-mask-image:url('+atlas+');-webkit-mask-repeat:no-repeat;-webkit-mask-size:900% 900%}']
 for i,name in enumerate(paths):
  css.append(f'ui-icon[data-img="{name}"]{{-webkit-mask-position:{(i%9)*12.5:g}% {(i//9)*12.5:g}%}}')
 for theme in ('light','dark'):
  sample=base64.b64encode((root/('sample-'+theme+'.png')).read_bytes()).decode()
  css.append('.sampleTheme.'+theme+' .themeMini{background:transparent url(data:image/png;base64,'+sample+') center / 100% 100% no-repeat;border:0}')
 for sel,dot,bg in [('','#d4d4d4','#f6f6f6'),('[data-theme=dark]','#383838','#151515'),('[data-contrast=true]','#999999','#eee'),('[data-theme=dark][data-contrast=true]','#747474','#000')]:
  tile,fade=page.evaluate("""([ink,bg])=>{
   const tile=document.createElement('canvas')
   tile.width=tile.height=80
   const c=tile.getContext('2d')
   const grad=c.createRadialGradient(40,40,2.2,40,40,5)
   grad.addColorStop(0,ink);grad.addColorStop(1,ink+'00')
   c.fillStyle=grad;c.fillRect(0,0,80,80)
   const out=tile.toDataURL()
   tile.width=2;tile.height=256
   const edge=c.createLinearGradient(0,0,0,256)
   edge.addColorStop(0,bg);edge.addColorStop(1,bg+(bg.length===4?'0':'00'))
   c.fillStyle=edge;c.fillRect(0,0,2,256)
   return [out,tile.toDataURL()]
  }""",[dot,bg])
  css.append(f'html{sel} #dots>div{{background: url({tile}) repeat 0 0/20px 20px}}')
  css.append(f'html{sel} #dots::before,html{sel} #dots::after{{background:url({fade}) 0 0/100% 100% no-repeat}}')
 from materials import emit
 emit(page,web,css)
 (web/'ui.css').write_text('\n'.join(css)+'\n')
 js="""'use strict'
// Placement and colour use CSS. All instances share one pre-rendered PNG.
const glyphs=new Set(%s)
function ic(k,s=20){
 const key=k==='goal'?'target':glyphs.has(k)?k:'note'
 return '<ui-icon aria-hidden="true" data-img="'+key+'" style="--glyph-size:'+s+'px"></ui-icon>'
}
document.querySelectorAll('[data-i]').forEach(e=>{e.innerHTML=ic(e.dataset.i,e.dataset.i==='down'?16:20);if(e.title)e.setAttribute('aria-label',e.title)})
""" % json.dumps(list(paths),separators=(',',':'))
 (web/'icons.js').write_text(js)
 orb=page.evaluate("""()=>{
  const atlas=document.createElement('canvas')
  atlas.width=800;atlas.height=480
  const c=atlas.getContext('2d')
  for(const dark of [0,1]){
   c.setTransform(4,0,0,4,400*dark,0)
   const grad=c.createRadialGradient(34,28,3,48,50,50)
   grad.addColorStop(0,dark?'#585f70':'#fff');grad.addColorStop(.8,dark?'#282d39':'#e4e9f1');grad.addColorStop(1,dark?'#191b23':'#c8d0de')
   c.beginPath();c.arc(50,50,45,0,Math.PI*2)
   c.fillStyle=grad;c.fill();c.lineWidth=1.1;c.strokeStyle=dark?'#767e91':'#a7b2c4';c.stroke()
  }
  for(let i=0;i<9;i++){
   const color=['#e86e63','#41ac92','#5197ed'][i%3]
   c.setTransform(4,0,0,4,80*i+40,440)
   c.beginPath();c.arc(0,0,i<3?9:5,0,Math.PI*2)
   c.fillStyle=i<3?color:i>=6?'#292d37':'white';c.fill();c.lineWidth=1.2;c.strokeStyle=color;c.stroke()
   if(i<3){c.font='bold 12px sans-serif';c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.fillText('XYZ'[i],0,.4)}
  }
  return atlas.toDataURL()
 }""")
 (web/'orbit.png').write_bytes(base64.b64decode(orb.split(',')[1]))
 print('compiled',len(paths),'glyphs, theme samples, grid tiles, edge fades and sphere strip')
 browser.close()
