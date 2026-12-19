"""Build a Windows x64 application on Windows, Linux or macOS with Zig 0.13."""
import hashlib
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / 'build'
OUT = ROOT / 'out'
SDK = '1.0.2903.40'
URL = f'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{SDK}/microsoft.web.webview2.{SDK}.nupkg'
SHA = 'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74'
NAME = 'Diejing-1.1.0-windows-x64.exe'
# Explicit allowlist. Development files and user content never enter the EXE.
WEB = """index.html app.webmanifest icon192.png icon512.png layers.png
style.css new.css features.css charts.css conditions.css toolbar.css context.css interface.css
icons.js locale.js model.js interaction.js workspace.js studio.js cards.js gestures.js controls.js
space.js features.js conditions.js wires3d.js interface.js dockguard.js vault.js detail.js photo-cache.js tree.js atlas.js grid-plane.js spacing.js directory.css ui.css orbit.png capacity.js branch-restore.js renderer.js app.js""".split()


def prepare():
    BUILD.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    path = BUILD / 'webview2.nupkg'
    if not path.exists():
        print(f'Fetching WebView2 SDK {SDK}')
        with urllib.request.urlopen(URL, timeout=120) as res:
            buf = res.read()
        if hashlib.sha256(buf).hexdigest() != SHA:
            sys.exit('Unexpected WebView2 package hash')
        path.write_bytes(buf)
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA:
        sys.exit('Unexpected SDK checksum. Remove build/webview2.nupkg and retry.')
    with zipfile.ZipFile(path) as z:
        header = z.read('build/native/include/WebView2.h')
        # Match the case used by the MinGW SDK on all host filesystems.
        (BUILD/'WebView2.h').write_bytes(header.replace(b'"EventToken.h"', b'<eventtoken.h>'))
        (BUILD/'WebView2Loader.dll').write_bytes(z.read('build/native/x64/WebView2Loader.dll'))
        notices = [z.read(n) for n in ['LICENSE.txt','NOTICE.txt']]
    (BUILD/'Licenses.txt').write_bytes(b'\xef\xbb\xbf' + b'\r\n\r\n'.join(
        [(ROOT / 'LICENSE').read_bytes(), b'Microsoft WebView2 SDK', *notices]))
    png = (ROOT/'web/icon192.png').read_bytes()
    assert struct.unpack('>II', png[16:24]) == (192,192)
    ico = struct.pack('<HHHBBBBHHII', 0, 1, 1, 192, 192, 0, 0, 1, 32, len(png), 22) + png
    (BUILD/'app.ico').write_bytes(ico)
    files = [(BUILD/'WebView2Loader.dll',False), (BUILD/'Licenses.txt',False)]
    files.extend((ROOT/'web'/n,True) for n in WEB)
    rc = ['#pragma code_page(65001)', '1 24 "../windows/app.manifest"',
          '101 ICON "app.ico"',(ROOT/'windows/version.rc').read_text(encoding='utf8')]
    header = ['struct Asset {int id; const wchar_t* name; bool web;};',
              'static const Asset assets[] = {']
    h = hashlib.sha256()
    for i, (asset, web) in enumerate(files, 200):
        h.update(asset.name.encode())
        h.update(hashlib.sha256(asset.read_bytes()).digest())
        header.append(f'    {{{i}, L"{asset.name}", {str(web).lower()}}},')
        target = '../web/'+asset.name if web else asset.name
        rc.append(f'{i} RCDATA "{target}"')
    header.extend(['};', f'static const wchar_t bundle[] = L"App-{h.hexdigest()[:16]}";'])
    (BUILD/'assets.h').write_text('\n'.join(header)+'\n', encoding='ascii')
    (BUILD/'resources.rc').write_text('\n'.join(rc)+'\n', encoding='utf8')


def build():
    zig = os.environ.get('ZIG') or shutil.which('zig')
    if not zig:
        try:
            import ziglang
        except ImportError:
            sys.exit('Install Zig 0.13.0 or run python -m pip install ziglang==0.13.0')
        zig = Path(ziglang.__file__).parent / ('zig.exe' if os.name == 'nt' else 'zig')
    zig = str(Path(zig).resolve())
    def run(*args):
        subprocess.run([zig, *args], cwd=BUILD, check=True)
    prepare()
    run('rc', '/c65001', '/fo', 'resources.res', 'resources.rc')
    base = ['-target','x86_64-windows-gnu','-Os','-fno-ident']
    run('c++', *base, '-std=c++17','-fno-exceptions','-fno-rtti','-I.',
        '-c','../windows/app.cpp','-o','app.o')
    exe = OUT / NAME
    run('cc', *base, '-s','-municode','-Wl,--subsystem,windows','app.o','resources.res',
        '-luser32','-lgdi32','-lshell32','-lole32','-o',str(exe))
    digest = hashlib.sha256(exe.read_bytes()).hexdigest()
    (OUT/(NAME+'.sha256')).write_text(digest+'  '+NAME+'\n',encoding='ascii')
    print(exe, digest)


if __name__ == '__main__':
    build()

