"""Passive camera movement on edits vs intentional zoom and navigation."""
from boards import start, sync_playwright

def exercise(pw,touch):
    p=start(pw,touch,390 if touch else 1260,844 if touch else 800)
    ev=p.evaluate
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    ev("""()=>{
      window.resetView=(three,s=1,yaw=0)=>{
        stopOrbit();stopFly();endTyping();closePanel();changeMode('select')
        b.items=[];b.edges=[];selected.clear();undoStack=[];redoStack=[]
        Object.assign(b.view,{three,x:0,y:0,s,yaw,pitch:0,cz:0,front:false,backs:true})
        Object.assign(data.prefs,{motion:false,stepResize:false,snap:false,autoFile:false})
        applyPrefs();render()
      }
      window.resizeTest=(n,deltas)=>{
        render();pickCard(n)
        const cam=cameraForView(),p=positions.get(n.id),start={x:p.x,y:p.y}
        const g={type:'resize',node:n,cam,view:{...b.view},start,moved:true}
        initResize(g);beginEdgeCheck(g)
        const result={before:canvasFrame(),enabled:!!g.room,steps:[]}
        for(const d of deltas){
          growCard(g,{x:start.x+d,y:start.y});followEdge(g)
          result.steps.push({frame:canvasFrame(),undo:!!g.entry?.frame,w:g.w})
        }
        endResize(g);result.end=canvasFrame()
        return result
      }
    }""")
    for three in [False,True]:
        result=ev("""three=>{
          resetView(three)
          const h=stage.clientHeight,r={top:16,bottom:h-16}
          const n=Object.assign(make('note',0,0),{size:{w:160,h:120}})
          b.items.push(n,Object.assign(make('group',0,r.top-h/2+46),{w:190,h:82}),
            Object.assign(make('plain',0,r.bottom-h/2-50),{size:{w:160,h:90}}))
          return resizeTest(n,[4])
        }""",three)
        assert result['enabled'] and result['steps'][0]['w']==164,result
        assert result['before']==result['steps'][0]['frame']==result['end'] and not result['steps'][0]['undo'],result
        result=ev("""three=>{
          resetView(three)
          const w=stage.clientWidth
          const n=Object.assign(make('note',w/2-130,0),{size:{w:160,h:100}})
          b.items.push(n,Object.assign(make('plain',-w/2+96,0),{size:{w:160,h:100}}))
          return resizeTest(n,[26,33,36,38,33])
        }""",three)
        saved=result['before']
        a,b,c,d,e=result['steps']
        assert result['enabled'] and saved==a['frame']==b['frame']==e['frame']==result['end'],result
        assert d['frame']['s']<c['frame']['s']<1 and c['undo'] and d['undo'] and not e['undo'],result
        result=ev("""async three=>{
          resetView(three,.25,three?.32:0)
          Object.assign(b.view,{x:85,y:-39})
          render()
          const before=canvasFrame()
          const cv=document.createElement('canvas');cv.width=cv.height=32
          const blob=await new Promise(r=>cv.toBlob(r))
          const files=[0,1].map(i=>new File([blob],i+'.png',{type:'image/png'}))
          await addFiles(files,{x:stage.clientWidth/2-39,y:stage.clientHeight/2})
          return {before,after:canvasFrame(),count:b.items.length,visible:insideRoom(editRoom())}
        }""",three)
        assert result['count']==2 and result['visible'] and result['before']==result['after'],result
        result=ev("""three=>{
          resetView(three,.25)
          const n=Object.assign(make('note',0,(56-stage.clientHeight/2)*4),{size:{w:180,h:120}})
          b.items.push(n);render()
          const before=canvasFrame()
          revealNew(n)
          return {before,after:canvasFrame()}
        }""",three)
        assert result['before']==result['after'],result
    for yaw in (.41, 2.9):
        result=ev("""yaw=>{
          resetView(true,.28,yaw)
          const n=Object.assign(make('note',12,16),{size:{w:176,h:110}})
          b.items.push(n)
          return resizeTest(n,[8])
        }""",yaw)
        assert result['enabled'] and result['steps'][0]['w']!=176 and result['before']==result['end'],result
    result=ev("""async()=>{
      resetView(true,.24,.23)
      b.items.push(make('note',24,-19));render()
      const before=canvasFrame()
      startOrbit()
      // A throttled browser can deliver an initial frame timestamp from
      // before startOrbit. Check the first real movement rather than a fixed tick.
      for(let i=0;i<12&&b.view.yaw<=.23;i++)await new Promise(r=>requestAnimationFrame(r))
      stopOrbit()
      return {before,after:canvasFrame(),yaw:b.view.yaw}
    }""")
    assert result['before']==result['after'] and result['yaw']>.23,result
    assert not errors,errors
    p.context.browser.close()
    print('PASS 2D/3D camera at 17px, 14px, reversal, group labels, image batch and single card', 'touch' if touch else 'mouse',flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        for touch in [False,True]:
            exercise(pw,touch)
