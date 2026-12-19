"""Read complete persisted notes, wide tables and long goal lists inside cards."""
from boards import start, wait, sync_playwright


def exercise(pw, mobile):
    p = start(pw, mobile, 390 if mobile else 1260, 844 if mobile else 795)
    ev = p.evaluate
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))

    def click(selector):
        button = p.locator(selector)
        button.tap() if mobile else button.click()
        p.wait_for_timeout(80)

    def check_table():
        assert ev("""()=>{
            const face=$('.sp-unit[data-kind=table] .sf-full')
            const scroller=face.querySelector('.sf-data'), grid=scroller.querySelector('table')
            if(grid.rows.length!==28||grid.rows[27].cells.length!==14||
               grid.rows[27].cells[13].textContent!==b.items[1].cells[27][13])return false
            scroller.scrollLeft=scroller.scrollWidth
            face.scrollTop=face.scrollHeight
            return scroller.scrollLeft>0 && face.scrollTop>0 &&
                scroller.scrollWidth<=scroller.scrollLeft+scroller.clientWidth+2 &&
                face.scrollHeight<=face.scrollTop+face.clientHeight+2
        }"""), 'table tail unreachable'

    def check_goal():
        assert ev("""()=>{
            const face=$('.sp-unit[data-kind=goal] .sf-full')
            const labels=face.querySelectorAll('.sf-label')
            face.scrollTop=face.scrollHeight
            return labels.length===36 && labels[35].textContent===b.items[2].rows[35].label &&
                   face.scrollTop>0 && face.scrollHeight<=face.scrollTop+face.clientHeight+2
        }"""), 'missing goal condition'

    try:
        ev("""async()=>{
            Object.assign(data.prefs,{motion:false,dockGuard:false,autoFile:false})
            applyPrefs()
            window.originalText='长文内容'.repeat(4200)+'末尾'
            const size={w:238,h:198}
            const note=Object.assign(make('note',-270,0),{text:originalText,size})
            const {ref,blob}=splitPart(note)
            await putBatch([[bodyKey(b.id,ref.key),blob]])
            note.text='';note._lazy=ref
            const table=Object.assign(make('table',0,0),{size,cells:Array.from({length:28},
                (_,r)=>Array.from({length:14},(_,c)=>r+' / '+c))})
            table.cells[27][13]='最后一格'.repeat(33)
            const goal=Object.assign(make('goal',270,0),{size,rows:Array.from({length:36},
                (_,i)=>row('check',i===35?'完整条件'.repeat(40):String(i)))})
            b.items=[note,table,goal]
            render()
            SpatialView.open()
        }""")
        complete = """$('.sp-unit[data-kind=note] .sf-story')?.textContent===originalText"""
        wait(p, complete)
        check_table()
        check_goal()
        click('[data-sp=deck]')
        wait(p, complete)
        click('[data-sp=next]')
        check_table()
        click('[data-sp=next]')
        check_goal()
        assert ev("!$('.sp-reader')&&!$('[data-sp=read]')&&!!b.items[0]._lazy&&!b.items[0].text")
        click('[data-sp=leave]')
        assert ev('!SpatialView.active && b.items.length===3')
        assert not errors, errors
        print('PASS', 'touch' if mobile else 'mouse', 'stored text, wide table and all goal rows')
    finally:
        p.context.browser.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        for mobile in (False, True):
            exercise(pw, mobile)
