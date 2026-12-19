"""Exercise touch on the stage and the orientation sphere using real browser events."""
from boards import start, sync_playwright, wait
from math import pi


def run(pw, width, height):
    p = start(pw, True, width, height)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    ev = p.evaluate
    client = p.context.new_cdp_session(p)

    def touch(kind, *points):
        client.send('Input.dispatchTouchEvent', {
            'type': 'touch' + kind,
            'touchPoints': [dict(x=x, y=y, id=i+1) for i, (x, y) in enumerate(points)]
        })

    def release():
        touch('End')
        wait(p, '!gesture && !pointers.size && !sphereMoving && !pendingLayout && !settling')

    def reset(yaw=-.57, pitch=.31):
        ev("""([yaw,pitch])=>{
            selected.clear()
            Object.assign(b.view,{three:true,s:.8,x:0,y:0,cz:0,yaw,pitch,front:false,backs:true})
            render()
        }""", [yaw, pitch])
        wait(p, '!!positions.get(b.items[0].id) && !pendingLayout')

    assert ev('prefs().performanceGlobal && fast2D() && fast3D()')
    ev("""()=>{
        Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false,snap:false})
        applyPrefs()
        b.items=[Object.assign(make('note',0,0),{size:{w:160,h:100},title:'平移',z:0,shift:0})]
        b.edges=[]
        window.where=()=>{
            const pos=positions.get(b.items[0].id)
            return [pos.x,pos.y]
        }
        window.angle=()=>[b.view.yaw,b.view.pitch,b.view.s]
        window.center=()=>[b.view.x,b.view.y,b.view.cz]
    }""")
    for yaw, pitch in ((-.57,.31), (pi/2,0), (0,pi/2), (pi,0)):
        reset(yaw, pitch)
        x0, y0 = ev('where()')
        start_angle = ev('angle()')
        touch('Start', (50,208))
        touch('Move', (82,225))
        touch('Move', (119,251))
        assert ev("gesture?.type==='pan' && gesture.moved"), ev('gesture?.type')
        release()
        x, y = ev('where()')
        assert abs(x-x0-69)<1 and abs(y-y0-43)<1, (x0, y0, x, y)
        assert ev('angle()') == start_angle
        assert ev('b.items[0].x===0 && b.items[0].y===0 && !selected.size')
    print('PASS 3D pan at oblique, side, top and rear views', width, height)
    reset()
    start_angle = ev('angle()')
    touch('Start', (54,212))
    touch('Move', (84,225))
    touch('Start', (84,225), (232,225))
    touch('Move', (60,226), (278,226))
    assert ev("gesture?.type==='pinch'")
    release()
    assert ev('angle()')[:2] == start_angle[:2] and ev('b.view.s') > 1
    reset()
    x, y = ev("""()=>{
        const a=elements.get(b.items[0].id).getBoundingClientRect()
        return [a.x+a.width/2,a.y+a.height/2]
    }""")
    touch('Start', (x,y))
    touch('Move', (x+31,y+22))
    assert ev("gesture?.type==='move' && gesture.moved")
    release()
    assert ev('angle()') == start_angle and ev('center()') == [0,0,0]
    assert ev('b.items[0].x!==0 || b.items[0].y!==0')
    touch('Start', (50,208))
    wait(p, "gesture?.boxHold && gesture.type==='box'")
    touch('Move', (x+115,y+92))
    release()
    assert ev('selected.has(b.items[0].id) && !modal.open')
    assert ev('angle()') == start_angle and ev('center()') == [0,0,0]
    print('PASS pan-to-pinch, moving a card, hold and marquee',width,height)

    reset()
    ball = p.locator('#sphere')
    r = ball.bounding_box()
    x, y = r['x'] + r['width']/2, r['y'] + r['height']/2
    initial = ev('center()')
    touch('Start', (x,y))
    touch('Move', (x-16,y+12))
    touch('Move', (x-58,y+35))
    assert ev('sphereMoving && !gesture && !pointers.size')
    release()
    yaw, pitch, scale = ev('angle()')
    assert abs(yaw-start_angle[0]+58*pi/125)<.04 and abs(pitch-start_angle[1]+35*pi/125)<.04
    assert scale == start_angle[2] and ev('center()') == initial
    reset()
    dot = ev('axisDots.find(t=>t.i===2&&t.sign===1)')
    p.touchscreen.tap(r['x'] + r['width']*dot['x']/100, r['y'] + r['height']*dot['y']/100)
    wait(p, 'b.view.yaw===0 && b.view.pitch===0')
    spin = p.locator('#orbitHud [data-a=spin]')
    spin.tap()
    wait(p, '!!rotationFrame && b.view.yaw!==0')
    spin.tap()
    wait(p, '!rotationFrame')
    print('PASS sphere drag past its rim, Z axis and automatic orbit',width,height)

    reset()
    p.mouse.move(50,208)
    p.mouse.down(button='right')
    p.mouse.move(92,235,steps=4)
    assert ev("gesture?.type==='rotate'")
    p.mouse.up(button='right')
    assert ev('angle()')[:2] != start_angle[:2] and ev('center()') == initial
    assert not errors,errors
    print('PASS mouse right drag',width,height)
    p.context.browser.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        for size in [(412,844), (1080,740)]:
            run(pw,*size)
