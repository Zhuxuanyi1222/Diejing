"""Refresh resources in the project's own unsigned 1.1.0 Windows desktop shell.

No SDK download required. build.py remains the normal build from C++ sources.
This packaging path is pinned to the release shell, including its asset order.
"""
import hashlib,struct,sys
from pathlib import Path
from build import NAME,OUT,ROOT,WEB
SHA='e49c4514a5f65ff9a887d3afce7f89ff3e3e60aa9da91c3205a5d6b669bca5ea'
def u32(data,p):return struct.unpack_from('<I',data,p)[0]
def put(data,p,n):struct.pack_into('<I',data,p,n)
def wide(s):return s.encode('utf-16le')
def align(n,step):return (n+step-1)//step*step
def resources(d):
    # Return leaf positions, type and resource ids, for the verified shell layout.
    def visit(offset,path):
        count=sum(struct.unpack_from('<HH',d,offset+12))
        for i in range(count):
            key,dst=struct.unpack_from('<II',d,offset+16+i*8)
            if dst>>31:yield from visit(dst&0x7fffffff,(*path,key))
            else:yield (*path,key),dst
    return dict(visit(0,()))
def parts(exe):
    nt=u32(exe,60)
    assert exe[nt:nt+4]==b'PE\0\0'
    opt=nt+24
    assert struct.unpack_from('<HH',exe,nt+4)==(0x8664,7)
    table=opt+struct.unpack_from('<H',exe,nt+20)[0]
    assert exe[table+200:table+205]==b'.rsrc'
    assert exe[table+240:table+246]==b'.reloc'
    return opt,table+200,table+240

def pack(base):
    raw=base.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=SHA:
        raise ValueError('需要原版 Diejing 1.1.0 Windows x64 程序')
    opt,rs,rel=parts(raw)
    assert u32(raw,opt+144)==0
    rva,start,end=u32(raw,rs+12),u32(raw,rs+20),u32(raw,rel+20)
    hdr=bytearray(raw[:start])
    old=raw[start:end]
    leaves=resources(old)
    table_end=min(u32(old,p)-rva for p in leaves.values())
    assets=bytearray(old[:table_end])
    expected={}
    for key,entry in sorted(leaves.items()):
        t,i,language=key
        pos,length=struct.unpack_from('<II',old,entry)
        datum=old[pos-rva:pos-rva+length]
        if t==10 and i>=202:
            datum=(ROOT/'web'/WEB[i-202]).read_bytes()
        if t==24:
            datum=datum.replace(b'1.1.0.0',b'1.1.2.0')
        if t==16:
            datum=bytearray(datum.replace(wide('1.1.0'),wide('1.1.2')))
            sig=datum.index(bytes.fromhex('bd04effe'))
            # VS_FIXEDFILEINFO stores both versions in two WORD pairs.
            for f in (8,16):
                assert struct.unpack_from('<II',datum,sig+f)==((1<<16)|1,0)
                struct.pack_into('<II',datum,sig+f,(1<<16)|1,2<<16)
        assets.extend(bytes(-len(assets)%8))
        struct.pack_into('<II',assets,entry,rva+len(assets),len(datum))
        assets.extend(datum)
        expected[t,i]=datum
    assert len([k for k in expected if k[0]==10])==len(WEB)+2
    ident=hashlib.sha256()
    for i,n in enumerate(['WebView2Loader.dll','Licenses.txt']+list(WEB),200):
        ident.update(n.encode());ident.update(hashlib.sha256(expected[10,i]).digest())
    # Keep Diejing's window class, single-instance mutex, WebView profile and host.
    for a,b,count in [('1.1.0','1.1.2',1),('App-0d716a28f43a100e','App-'+ident.hexdigest()[:16],1)]:
        assert len(a)==len(b) and hdr.count(wide(a))==count
        hdr=hdr.replace(wide(a),wide(b))
    # The release has only a relocation table after its resource payload.
    # Code and program data keep their original virtual and file addresses.
    section_align,file_align=struct.unpack_from('<II',raw,opt+32)
    size=len(assets);assets.extend(bytes(-size%file_align))
    new_rel_rva=align(rva+size,section_align)
    put(hdr,rs+8,size);put(hdr,rs+16,len(assets));put(hdr,opt+112+2*8+4,size)
    put(hdr,opt+8,u32(raw,opt+8)+len(assets)-(end-start))
    put(hdr,rel+20,start+len(assets));put(hdr,rel+12,new_rel_rva)
    put(hdr,opt+112+5*8,new_rel_rva)
    put(hdr,opt+56,align(new_rel_rva+u32(raw,rel+8),section_align))
    put(hdr,opt+64,0)
    final=bytes(hdr+assets+raw[end:])
    assert final[0x400:0x3000]==raw[0x400:0x3000]
    assert final[u32(final,rel+20):]==raw[end:]
    d=final[start:u32(final,rel+20)]
    for (t,i,_),p in resources(d).items():
        addr,n=struct.unpack_from('<II',d,p)
        assert d[addr-rva:addr-rva+n]==expected[t,i]
    OUT.mkdir(exist_ok=True)
    (OUT/NAME).write_bytes(final)
    (OUT/(NAME+'.sha256')).write_text(hashlib.sha256(final).hexdigest()+'  '+NAME+'\n')
    print('Verified',len(expected),'resources in',NAME)
if __name__=='__main__':pack(Path(sys.argv[1]))
