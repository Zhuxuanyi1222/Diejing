"""Offline input, reading, camera and isolation checks for the spatial viewer."""
from boards import start, wait, sync_playwright


def exercise(pw, mobile):
    w, h = (390, 844) if mobile else (1220, 795)
    p = start(pw, mobile, w, h)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    ev = p.evaluate
    cdp = p.context.new_cdp_session(p)
    android = mobile and ev("typeof appBack==='function'")

    def click(sel):
        target = p.locator(sel).first
        if mobile:
            target.tap()
        else:
            target.click()
        p.wait_for_timeout(50)

    def back():
        if android:
            assert ev('appBack()')
        else:
            p.keyboard.press('Escape')
        p.wait_for_timeout(50)

    def touch(kind, points):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touch'+kind, 'touchPoints':
                 [dict(x=x, y=y, id=i+1) for i, (x, y) in enumerate(points)]})

    def drag(x, y, dx, dy):
        if mobile:
            touch('Start', [(x, y)])
            for i in range(1, 6):
                touch('Move', [(x+dx*i/5, y+dy*i/5)])
            touch('End', [])
        else:
            p.mouse.move(x, y)
            p.mouse.down()
            p.mouse.move(x+dx, y+dy, steps=6)
            p.mouse.up()
        p.wait_for_timeout(430 if mobile else 75)

    def read_card(mode):
        sel = '.sp-unit[data-index="0"] .sf-face.sf-full'
        assert ev("""()=>!$('.sp-reader') && !$('[data-sp=read]') &&
                     !$('.sp-view [data-sp=dismiss]')""")
        face = p.locator(sel).first
        assert face.evaluate("""el=>{
            const n=b.items[0]
            return el.querySelector('.sf-story').textContent===n.text &&
                   el.querySelector('.sf-annotation').textContent===n.memo &&
                   el.scrollHeight>el.clientHeight
        }""")
        face.evaluate("el=>el.scrollTop=0")
        rect = face.bounding_box()
        x, y = rect['x'] + rect['width'] / 2, rect['y'] + rect['height'] / 2
        scale = ev("$('[data-sp=scale]').textContent")
        pose = ev(transform)
        if mobile:
            drag(x, y, 0, -min(95, rect['height']*.31))
        else:
            p.mouse.move(x,y)
            p.mouse.wheel(0,170)
            p.wait_for_timeout(180)
        assert face.evaluate("el=>el.scrollTop>0"), (mode,"vertical scroll")
        assert ev("$('.sp-view').dataset.mode") == mode
        assert ev("$('[data-sp=scale]').textContent") == scale
        assert ev(transform) == pose
        assert face.evaluate("""el=>{
             el.scrollTop=el.scrollHeight
             const end=el.querySelector('.sf-annotation')
             return el.scrollTop>0 && el.scrollTop+el.clientHeight>=el.scrollHeight-2 &&
                    end.getBoundingClientRect().bottom<=el.getBoundingClientRect().bottom+2
        }""")
        face.evaluate("el=>el.scrollTop=0")

    ev("Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false});applyPrefs();render()")
    click('#flip')
    assert ev("SpatialView.active && !!$('.sp-empty') && !b.items.length")
    assert not p.locator('.sp-orb').is_visible()
    assert p.locator('[data-sp=leave]').count() == 1
    click('.sp-blank [data-sp=leave]')
    assert ev("!SpatialView.active && !$('main').inert && !b.items.length")
    ev("""()=>{
        const first=Object.assign(make('note',-150,0),{text:'行文'.repeat(7000)+'终',memo:'末尾备注',size:{w:230,h:170}})
        const other=Object.assign(make('plain',150,0),{text:'二',size:{w:230,h:170}})
        b.items.push(first,other)
        b.edges.push({a:first.id,b:other.id})
        render();pickCard(first)
        window.capture2D=()=>JSON.stringify([b.view,b.items,b.edges,[...selected],undoStack.length,redoStack.length])
    }""")
    p.wait_for_timeout(450)
    ev("window.initial2D=capture2D()")
    click('#flip')
    assert ev("SpatialView.active && !b.view.three && $('main').inert && $$('.sp-unit').length===2")
    transform = """$('.sp-unit[data-index="0"]').style.transform"""
    initial = ev(transform)
    drag(60, 160, 90, 50)
    assert ev(transform) != initial
    click('[data-sp=pan]')
    assert ev("document.querySelector('[data-sp=pan]').ariaPressed==='true'")
    turned = ev(transform)
    drag(65, 160, 25, 30)
    assert ev(transform) != turned
    click('[data-sp=lift]')
    assert ev("document.querySelector('[data-sp=lift]').ariaPressed==='true'")
    click('[data-sp=reset]')
    assert ev(transform) == initial
    if mobile:
        touch('Start', [(110, 300), (230, 300)])
        touch('Move', [(90, 300), (260, 300)])
        touch('End', [])
    else:
        p.mouse.move(140, 190)
        p.mouse.wheel(0, -180)
    wait(p, "parseInt($('[data-sp=scale]').textContent)>105")
    click('[data-sp=scale]')
    assert ev(transform) == initial
    p.keyboard.press('Delete')
    p.keyboard.press('Control+z')
    assert ev("capture2D()===initial2D && !gesture")
    read_card('map')
    click('.sp-unit[data-index="0"]')
    assert ev("$('.sp-view').dataset.mode==='deck' && $('.sp-decktools output').textContent==='1 / 2'")
    drag(w//2, h//2, -int(w*.36), 0)
    assert ev("$('.sp-decktools output').textContent==='2 / 2'")
    click('[data-sp=prev]')
    wait(p, "$('.sp-decktools output').textContent==='1 / 2'")
    click('.sp-unit[data-index="0"]')
    read_card('deck')
    assert ev("$('.sp-decktools output').textContent==='1 / 2'")
    back()
    assert ev("$('.sp-view').dataset.mode==='map'")
    back()
    assert ev("!SpatialView.active && !$('.sp-view') && !$('main').inert && capture2D()===initial2D")
    click('#flip')
    click('[data-sp=deck]')
    click('[data-sp=next]')
    click('.sp-decktools [data-sp=find]')
    assert ev("!SpatialView.active && selected.size===1 && selected.has(b.items[1].id) && !b.view.three")
    assert not errors, errors
    p.context.browser.close()
    print('PASS spatial', 'touch' if mobile else 'mouse', 'appBack' if android else 'Escape', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        for handset in (False, True):
            exercise(pw, handset)
