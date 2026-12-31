'use strict'
// Shared PNG sprite with a separate mask for the dialogue glyph.
const glyphs=new Set(["settings","insert","bars","pie","table","module","dialogue","unbox","moon","sun","dragInk","down","right","undo","redo","search","more","plus","minus","close","target","cube","plane","saved","warn","fit","help","select","hand","note","list","image","link","pen","group","connect","check","trash","copy","export","import","grid","eye","reset","orbit","file","boards","palette","arr","fold","plain","tune","marker","text","eraser","hidden","point","upArrow","inkarrow","inkline","inkrect","inkellipse","inktriangle","inkdiamond","inkdoubleArrow","sixDots","progress","panels","board","upBoard","goBoard","selectAll","memo","contextBack","play","pause","edit","conditionUp","miniature","resizeGrip","depthDrag","emblem"])
function ic(k,s=20){
 const key=k==='goal'?'target':glyphs.has(k)?k:'note'
 return '<ui-icon aria-hidden="true" data-img="'+key+'" style="--glyph-size:'+s+'px"></ui-icon>'
}
document.querySelectorAll('[data-i]').forEach(e=>{e.innerHTML=ic(e.dataset.i,e.dataset.i==='down'?16:20);if(e.title)e.setAttribute('aria-label',e.title)})
