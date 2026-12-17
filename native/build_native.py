"""Build the display preference with the public Android SDK. Attach it to
the pinned preview Activity, preserving the app's storage and file bridge."""
from pathlib import Path
import hashlib,subprocess,tempfile,zipfile,sys

ROOT=Path(__file__).resolve().parent
def compile_dex(base,tools,out):
    tools=Path(tools).resolve()
    android=tools/'tools/android.jar'
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp)
        def run(*args):
            subprocess.run(['java',*map(str,args)],cwd=work,check=True)
        def unpack(src,folder):
            run('-cp',tools/'*','org.jf.baksmali.Main','d','--api','26',src,'-o',folder)
        (work/'helper').mkdir()
        run('-jar',tools/'tools/ecj.jar','-proc:none','-1.8','-bootclasspath',android,'-d','classes',ROOT/'DisplayPacing.java')
        run('-cp',tools/'tools/r8.jar','com.android.tools.r8.D8','--lib',android,'--min-api','26','--release','--output','helper',*sorted((work/'classes').rglob('*.class')))
        with zipfile.ZipFile(base) as z:
            (work/'activity.dex').write_bytes(z.read('classes.dex'))
        unpack('activity.dex','smali')
        unpack('helper/classes.dex','extra')
        pkg=Path('studio/diejing/canvas')
        for f in (work/'extra'/pkg).glob('DisplayPacing*.smali'):
            f.rename(work/'smali'/pkg/f.name)
        file=work/'smali'/pkg/'CanvasActivity.smali'
        s=file.read_text()
        def replace(token,subst):
            nonlocal s
            assert s.count(token)==1,token
            s=s.replace(token,subst)
        owner='Lstudio/diejing/canvas/CanvasActivity;'
        pace='Lstudio/diejing/canvas/DisplayPacing;'
        field=owner+'->pacing:'+pace
        replace('# instance fields','# instance fields\n.field private pacing:'+pace+'\n')
        original='    invoke-super {p0}, Landroid/app/Activity;->onResume()V'
        replace(original,original+f'''
    iget-object v0, p0, {owner}->web:Landroid/webkit/WebView;
    invoke-static {{p0, v0}}, {pace}->begin(Landroid/app/Activity;Landroid/view/View;){pace}
    move-result-object v0
    iput-object v0, p0, {field}
''')
        original='    invoke-super {p0}, Landroid/app/Activity;->onPause()V'
        replace(original,f'''    iget-object v0, p0, {field}
    invoke-static {{v0}}, {pace}->end({pace})V
    const/4 v0, 0x0
    iput-object v0, p0, {field}
'''+original)
        # Also handle the shell's WebView recovery path while resumed.
        original='    invoke-virtual {v0, v1, v2}, Landroid/widget/FrameLayout;->addView(Landroid/view/View;Landroid/view/ViewGroup$LayoutParams;)V'
        replace(original,original+f'''
    iget-object v0, p0, {field}
    invoke-static {{v0, v1}}, {pace}->bind({pace}Landroid/view/View;)V
''')
        file.write_text(s)
        run('-cp',tools/'*','org.jf.smali.Main','a','--api','26','smali','-o','classes.dex')
        unpack('classes.dex','after')
        for f in (work/'smali').rglob('*.smali'):
            actual=work/'after'/f.relative_to(work/'smali')
            if f!=file: assert actual.read_bytes()==f.read_bytes(),f
        out.parent.mkdir(parents=True,exist_ok=True)
        out.write_bytes((work/'classes.dex').read_bytes())
    print('Android native classes',hashlib.sha256(out.read_bytes()).hexdigest())
