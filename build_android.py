"""Build 1.1.0 using the pinned Diejing 1.0.5 shell or the legacy 1.0.1 build path.
Run python build_android.py path/to/Diejing-1.0.5.apk and sign the output
with Android SDK apksigner. No signing material is included in the tree.
"""
from pathlib import Path
import hashlib, struct, sys, zipfile

ROOT = Path(__file__).resolve().parent
ORIGINAL = '246fcaf7d3051252fa75a7477208843bd199ec092e499ba7f37c0f355957c2c5'
RELEASE_105 = '01133486d171cd250cd8aaa17361a63b0a529130a4ba19a85e784ad806b61941'
# Standalone builds can coexist with 1.0.5 when its signing key is unavailable.
PACKAGE = 'studio.diejing.tryout'
VERSION = '1.1.0'
VERSION_CODE = 57

def replace_package(data,release):
    old = ('studio.diejing.tryout' if release else 'studio.diejing.boards').encode('utf-16le')
    new = PACKAGE.encode('utf-16le')
    assert len(new)==len(old) and data.count(old)==1
    return data.replace(old,new)

def release_manifest(data,release):
    buf=bytearray(replace_package(data,release))
    # Offsets and lengths apply only to the verified release shell.
    old=('1.0.5' if release else '1.0.1').encode('utf-16le')
    new=VERSION.encode('utf-16le')
    assert len(new)==len(old) and buf.count(old)==1
    buf=buf.replace(old,new)
    assert struct.unpack_from('<I',buf,1656)[0]==(52 if release else 11)
    struct.pack_into('<I',buf,1656,VERSION_CODE)
    return bytes(buf)

def pack(base):
    digest=hashlib.sha256(base.read_bytes()).hexdigest()
    release=digest==RELEASE_105
    if not release and digest!=ORIGINAL:
        raise ValueError('需要原版 Diejing 1.0.5 或 1.0.1 APK')
    out=ROOT/'out'/f'Diejing-{VERSION}-unsigned.apk'
    out.parent.mkdir(exist_ok=True)
    if not release:
        from native.build_native import compile_dex
        dex=ROOT/'out'/f'classes-{VERSION}.dex'
        compile_dex(base,ROOT.parent/'nativekit',dex)
    with zipfile.ZipFile(base) as signed,zipfile.ZipFile(out,'w') as z:
        for item in signed.infolist():
            name=item.filename
            if name.startswith('META-INF/') or name in ('assets/mark.svg','assets/layers.svg'):continue
            data=signed.read(item)
            if not release and name=='classes.dex':data=dex.read_bytes()
            if name=='AndroidManifest.xml':data=release_manifest(data,release)
            if name=='resources.arsc':data=replace_package(data,release)
            if name.startswith('assets/'):
                file=ROOT/'android-web'/Path(name).name
                if not file.is_file():file=ROOT/'web'/Path(name).name
                data=file.read_bytes()
            part=zipfile.ZipInfo(name,item.date_time)
            part.compress_type=item.compress_type
            if not part.compress_type:
                pad=(-(z.fp.tell()+30+len(name.encode())))%4
                if pad:part.extra=struct.pack('<HH',0xcafe,pad)+b'\0'*pad
            z.writestr(part,data,compresslevel=9)
        for filename in ('locale.js','vault.js','detail.js','photo-cache.js','tree.js','atlas.js','renderer.js','grid-plane.js','spacing.js','directory.css','ui.css','orbit.png','layers.png','icon192.png','capacity.js','branch-restore.js'):
            if 'assets/'+filename in z.NameToInfo:continue
            z.writestr('assets/'+filename,(ROOT/'web'/filename).read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    print(out)
if __name__=='__main__':
    if len(sys.argv)==3 and sys.argv[2]=='--standalone':
        PACKAGE='studio.diejing.canvas'
    elif len(sys.argv)!=2:
        raise SystemExit('Usage: python build_android.py base.apk [--standalone]')
    pack(Path(sys.argv[1]))
