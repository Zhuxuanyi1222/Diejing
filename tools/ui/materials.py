"""Rasterize static UI backgrounds in Chromium during the build."""
import base64
def emit(page,web,css):
 page.set_content('<style>body{margin:0}#asset{display:block}</style><div id="asset"></div>')
 el=page.locator('#asset')
 def bitmap(w,h,paint):
  el.evaluate('(el,[w,h,bg])=>{el.style.cssText="width:"+w+"px;height:"+h+"px;background:"+bg}',[w,h,paint])
  png=el.screenshot(omit_background=True)
  return 'url(data:image/png;base64,'+base64.b64encode(png).decode()+')'
 grid=bitmap(2,256,'linear-gradient(transparent,#000 14%,#000 83%,transparent)')
 css.append('#area #grid{-webkit-mask:'+grid+' 0 0 / 100% 100% no-repeat}')
 welcome=bitmap(128,128,'radial-gradient(ellipse,#000 23%,transparent 71%)')
 css.append('#area #welcome:before{background:var(--surface);-webkit-mask:'+welcome+' 0 0 / 100% 100% no-repeat}')
 for dark in (False,True):
  glint,shade=('#ffffff24','#00000026') if dark else ('#ffffffeb','#0000000d')
  art={
   'backArt':bitmap(144,96,f'linear-gradient(140deg,{glint} -100%,transparent 38%,{shade} 135%)'),
   'frostArt':bitmap(144,96,'linear-gradient(150deg,#ffffff17,transparent 41%,#00000018)' if dark else 'linear-gradient(143deg,#ffffff66 -24%,transparent 45%,#0000000b 132%)'),
   'clearArt':bitmap(144,96,'linear-gradient(135deg,#ffffff13,transparent 24%,transparent 74%,#ffffff0a)' if dark else 'linear-gradient(135deg,#ffffff4d,transparent 22%,transparent 74%,#ffffff2b)'),
   'frostUI':bitmap(176,64,f'linear-gradient(148deg,{glint} -48%,transparent 45%,{shade} 138%)'),
   'clearUI':bitmap(176,64,f'linear-gradient(143deg,{glint} -38%,transparent 46%,{shade} 130%),radial-gradient(ellipse 58% 110% at 12% 0%,{glint},transparent)'),
  }
  sel='html[data-theme=dark]' if dark else 'html'
  css.append(sel+'{'+''.join('--'+key+':'+src+';' for key,src in art.items())+'}')
 css.append('html{--uiHighlight:var(--frostUI);--cardSheen:var(--frostArt)}html[data-material=clear]{--uiHighlight:var(--clearUI);--cardSheen:var(--clearArt)}')
 uri='data:image/svg+xml;base64,'+base64.b64encode((web/'layers.svg').read_bytes()).decode()
 page.set_content('<style>body{margin:0}img{display:block;filter:grayscale(1)}</style><img height="528" width="732" src="'+uri+'">')
 page.locator('img').screenshot(path=str(web/'layers.png'),omit_background=True)
