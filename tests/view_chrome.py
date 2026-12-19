"""Offline geometry and input checks for the 2D and 3D control surfaces."""
from boards import start, sync_playwright, wait


def exercise(pw, mobile, width, height, theme, contrast):
    p = start(pw, mobile, width, height)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    ev = p.evaluate
    label = (width, height, theme, contrast)
    leave = "#spaceViewer [data-sp=leave]"

    def click(selector):
        el = p.locator(selector)
        el.tap() if mobile else el.click()

    def box(selector):
        el = p.locator(selector)
        el.wait_for(state="visible")
        return el.bounding_box()

    def same(selector, expected, dimensions=("x", "y", "width", "height")):
        actual = box(selector)
        assert all(abs(actual[k] - expected[k]) <= 1 for k in dimensions), (
            label, selector, actual, expected)

    def check_controls(scene):
        # Use hit testing, since an overlaid or clipped control can have a
        # perfectly normal layout rectangle yet be unusable.
        problems = ev("""()=>{
          const issues=[]
          for(const el of document.querySelectorAll('#spaceViewer button[data-sp]')){
            const r=el.getBoundingClientRect()
            if(!r.width||!r.height||getComputedStyle(el).visibility==='hidden')continue
            if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)
              issues.push([el.dataset.sp,'clipped',r.toJSON()])
            const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
            if(!el.disabled&&!el.contains(hit))issues.push([el.dataset.sp,'blocked',hit?.className])
          }
          return issues
        }""")
        assert not problems, (label, scene, problems)
        button = p.locator(leave)
        assert button.count() == 1, (label, scene, "return button count")
        assert button.inner_text().strip() == "2D", (label, scene, button.inner_text())
        assert "返回画布" in (button.get_attribute("aria-label") or ""), (label, scene)
        same(leave, flip)
        same(".sp-top .documentPill", pill, ("height",))
        if scene == "map":
            same(".sp-zoom", zoom)
        if scene == "deck":
            assert not p.locator(".sp-zoom").is_visible(), (label, scene)

    try:
        ev("""([theme,contrast])=>{
          Object.assign(data.prefs,{theme,contrast,motion:false,autoFile:false,dockGuard:false})
          applyPrefs();render()
        }""", [theme, contrast])
        assert ev("[document.documentElement.dataset.theme,document.documentElement.dataset.contrast]") == [
            theme, str(contrast).lower()]
        ev("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
        flip = box("#flip")
        zoom = box("#zoomtools")
        pill = box("body>header .documentPill")
        assert width - flip["x"] - flip["width"] <= 32, (label, flip)
        for scene in ("empty", "map", "deck"):
            if scene == "map":
                ev("""()=>{
                  b.items.push(make('note',-170,0),make('plain',170,0))
                  render()
                }""")
            click("#flip")
            wait(p, "SpatialView.active")
            if scene == "empty":
                assert p.locator(".sp-empty").is_visible()
            if scene == "deck":
                click("[data-sp=deck]")
                wait(p, "$('#spaceViewer').dataset.mode==='deck'")
            check_controls(scene)
            click(leave)
            wait(p, "!SpatialView.active&&!$('#spaceViewer')&&!$('main').inert")
            same("#flip", flip)
            same("#zoomtools", zoom)
            assert ev("b.items.length") == (0 if scene == "empty" else 2)
        assert not errors, (label, errors)
        print("PASS", label, "return, header, zoom and control hit testing", flush=True)
    finally:
        p.context.browser.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for args in [(False, 1250, 790, "light", False),
                     (True, 390, 844, "dark", False),
                     (True, 780, 359, "light", True),
                     (True, 320, 586, "dark", True)]:
            exercise(pw, *args)
