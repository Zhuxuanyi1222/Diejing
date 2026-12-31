
'use strict'
let pendingBox=null
function cellLabel(n,i,j){
 if(uiLocale==='en')return n.type==='table'?`Row ${i+1}, column ${j+1}`:`Item ${i+1} ${j?'value':'name'}`
 return n.type==='table'?`${uiText('第')} ${i+1} ${uiText('行第')} ${j+1} ${uiText('列')}`:`${uiText('第')} ${i+1} ${uiText('项')}${j?uiText('数值'):uiText('名称')}`
}
function insertItems(atPointer=false){
 // Board follows the dock's overflow policy. At the pointer it also
 // provides a location-specific action, independent of the dock.
 const entries=new Set(insertOverflow())
 if(atPointer)entries.add('board')
 for(const key of ['table','progress','module'])entries.add(key)
 return [...entries].map(t=>t==='board'&&atPointer?item('fromHere',t,names[t],'data-type="board"'):item(t,t,names[t])).join('')+
   divider+item('link','link',uiText('链接'))+item('group','group',uiText('分组'))+item('file','file',uiText('添加文件'))
}
function isPlot(n){return n?.type==='bars'||n?.type==='pie'}
function chartSource(n,i){
 const id=n.chartLinks?.[i]
 if(!id||!isPlot(n))return null
 const source=here(id)
 return source?.type==='progress'?source:null
}
function chartValue(source){return clamp(+source.progress||0,0,100)}
function chartRows(n){
 if(!n.chartLinks?.length)return n.cells
 return n.cells.map((row,i)=>{
   const s=chartSource(n,i)
   return s?[row[0].trim()||titleOf(s),String(chartValue(s))]:row
 })
}
function chartMenu(n){
 if(n.type==='progress'&&b.items.some(isPlot))return item('chartsForMeter','bars',uiText('关联图表'),`data-id="${n.id}"`)
 if(isPlot(n))return item('chooseChartRow','progress',uiText('关联进度条'),`data-id="${n.id}"`)
 return ''
}
function showChartList(anchor,title,html){
 const rect=elements.get(anchor.id)?.getBoundingClientRect()
 if(!rect)return
 endTyping();stopOrbit()
 menuCard=anchor.id;clickedMenu='';menu.className='float context chartChooser'
 menu.innerHTML=`<div class="menuTitle">${ic(anchor.type,17)}<span class="ellipsis">${esc(title)}</span>${btn('dismiss','close',uiText('关闭菜单'))}</div>${html}`
 menu.hidden=false;menu.scrollTop=0
 positionMenu(rect.left+16,rect.top+28)
}
function chartsForMeter(source){
 const choices=b.items.filter(isPlot)
 const id=`data-source="${source.id}"`
 const list=choices.map(n=>{
   const linked=n.chartLinks?.includes(source.id)
   return item('chooseChartRow',n.type,`<span class="ellipsis">${esc(titleOf(n))}</span>${linked?`<small>${uiText('已关联')}</small>`:''}`,`data-id="${n.id}" ${id}`)
 }).join('')
 showChartList(source,uiText('关联图表'),list)
}
function chooseChartRow(n,source){
 const rows=chartRows(n)
 const options=rows.map((row,i)=>{
   const linked=chartSource(n,i),title=row[0]||(uiLocale==='en'?'Item '+(i+1):`${uiText('第')} `+(i+1)+` ${uiText('项')}`),value=linked?ratioStr(chartValue(linked)/100):row[1]
   const same=source&&linked===source
   const act=!source?'rowSources':same?'disconnectMeter':'attachMeter'
   const detail=same?uiText('解除关联'):linked&&source?uiText('替换关联'):value
   return item(act,linked?'link':'list',`<span class="ellipsis">${esc(title)}</span><small class="ellipsis">${esc(detail)}</small>`,`data-index="${i}" data-id="${n.id}" data-source="${source?.id||''}"`)
 }).join('')
 const append=item(source?'attachMeter':'rowSources','plus',uiText('新增一项'),`data-id="${n.id}" data-index="${rows.length}" data-source="${source?.id||''}"`)
 showChartList(source||n,source?uiText('选择关联项'):uiText('选择图表数据'),options+divider+append)
}
function rowSources(n,i){
 const active=chartSource(n,i),choices=b.items.filter(s=>s.type==='progress'&&!s.conditionOf)
 const attrs=`data-id="${n.id}" data-index="${i}"`
 const list=choices.map(s=>item('attachMeter',s===active?'check':'progress',`<span class="ellipsis">${esc(titleOf(s))}</span><small>${ratioStr(chartValue(s)/100)}</small>`,`${attrs} data-source="${s.id}"`)).join('')
 const disconnect=active?item('disconnectMeter','close',uiText('解除关联'),attrs)+divider:''
 const create=item('newRowMeter','plus',uiText('新建进度条'),attrs)
 showChartList(n,uiText('关联进度条'),disconnect+create+(list?divider+list:''))
}
function setChartSource(n,i,source){
 if(!n||!isPlot(n)||!Number.isInteger(i)||i<0||i>n.cells.length)return false
 if(i===n.cells.length&&!changeCells(n,i+1,2))return false
 const former=chartSource(n,i),s=source||former
 if(s)n.cells[i][1]=String(chartValue(s))
 if(!source&&former&&!n.cells[i][0].trim())n.cells[i][0]=titleOf(former)
 n.chartLinks=n.cells.map((_,j)=>j===i?source?.id||'':n.chartLinks?.[j]||'')
 return true
}
function chartLinkAction(act,d,n){
 const source=d.source?here(d.source):null,i=Number(d.index)
 switch(act){
 case 'chartsForMeter':chartsForMeter(n);return true
 case 'chooseChartRow':chooseChartRow(n,source);return true
 case 'rowSources':rowSources(n,i);return true
 case 'attachMeter':case 'disconnectMeter':{
   if(act==='attachMeter'&&source?.type!=='progress')return true
   endTyping();remember()
   if(!setChartSource(n,i,act==='disconnectMeter'?null:source))return true
   renderCards();save();toast(act==='disconnectMeter'?uiText('已解除关联，保留当前数值'):uiText('图表将随进度更新'))
   return true
 }
 case 'newRowMeter':{
   if(act==='newRowMeter'&&i>=5000){toast(uiText('超出表格容量'));return true}
   endTyping();remember()
   let created
   {
     const row=chartRows(n)[i]||['','']
     created=spawn('progress',null,{title:row[0],progress:clamp(+row[1]||0,0,100)})
     setChartSource(n,i,created)
   }
   changeMode('select');renderCards();if(snapCard(created))layout();revealNew(created);pickCard(created);save();animateEntry(created)
   return true
 }
 }
 return false
}
function cellHtml(n,i,j){
 const val=n.cells[i][j],table=n.type==='table',source=chartSource(n,i)
 if(j===1&&source)return `<button class="boundValue" data-a="rowSources" data-id="${n.id}" data-index="${i}" title="${esc(surfaceTitle(source))}" aria-label="${uiText('更改第')} ${i+1} ${uiText('项的进度关联')}">${ratioStr(chartValue(source)/100)}</button>`
 return writable(`cell-${i}-${j}`,val,table?'':j?uiText('数值'):source?surfaceTitle(source):uiText('名称'),'cell')
}
function plot(n){
 const rows=chartRows(n),solo=rows.length===1&&!!chartSource(n,0)
 const pie=n.type==='pie',nums=rows.map(a=>Number(a[1].trim().replace(/[,，]/g,''))),valid=nums.map((v,i)=>isFinite(v)&&Math.abs(v)<=1e14&&rows[i][1].trim()!==''&&(!pie||v>=0))
 const values=nums.map((v,i)=>valid[i]?v:0),sum=values.reduce((a,x)=>a+x,0)
 const percentages=values.map(v=>sum?ratioStr(v/sum):'—')
 const alerts=valid.some((ok,i)=>!ok&&rows[i][1].trim())?`<small class="chartWarn">${pie?uiText('饼状图只接受非负数'):uiText('请输入有效数值')}${uiText('，无效项已跳过')}</small>`:''
 if(solo&&pie){
   const value=clamp(values[0],0,100),percent=ratioStr(value/100)
   const label=esc(rows[0][0]+' · '+percent)
   const content=`<svg viewBox="0 0 160 160" class="progressPie" role="img" aria-label="${uiText('饼状图，')}${label}"><title>${label}</title><circle cx="80" cy="80" r="54" stroke="var(--track)" stroke-width="30" fill="none"/><circle cx="80" cy="80" r="54" stroke="var(--slice0)" stroke-width="30" fill="none" transform="rotate(-90 80 80)" pathLength="100" stroke-dasharray="${value} 100"/><text x="80" y="86">${percent}</text></svg>`
   return {content,values,sum,percentages:[percent],solo}
 }
 const empty=!valid.includes(true)||pie&&sum<=0
 if(empty)return {content:`<div class="plotEmpty">${ic(n.type,28)}${pie?uiText('输入正数生成饼状图'):uiText('输入数值生成柱状图')}</div>`+alerts,values,sum,percentages,solo}
 if(pie){
   let turn=0,paths=''
   for(const [i,v] of values.entries()){
     if(!v)continue
     const start=turn;turn+=v/sum
     const pt=u=>[80+Math.sin(u*2*Math.PI)*70,80-Math.cos(u*2*Math.PI)*70].join(' ')
     const label=esc((rows[i][0]||String(i+1))+' · '+ratioStr(v/sum))
     const shape=v===sum?'<circle cx="80" cy="80" r="70"':`<path d="M80 80 L${pt(start)} A70 70 0 ${v/sum>.5?1:0} 1 ${pt(turn)}Z"`
     paths+=`${shape} fill="var(--slice${i%8})" stroke="var(--panel)" stroke-width="1.6"><title>${label}</title></${v===sum?'circle':'path'}>`
   }
   return {content:`<svg viewBox="0 0 160 160" role="img" aria-label="${uiText('饼状图')}">${paths}</svg>`+alerts,values,sum,percentages,solo}
 }
 const min=Math.min(0,...values),max=Math.max(rows.some((_,i)=>chartSource(n,i))?100:0,...values),range=max-min||1
 const base=120*max/range+12,W=Math.max(250,values.length*54),step=W/values.length
 let svg=`<path stroke="var(--border)" d="M0 ${base}h${W}"/>`
 values.forEach((v,i)=>{
   if(!valid[i])return
   const y=base-v/range*120,x=step*(i+.5),bw=Math.min(37,step*.6)
   svg+=`<g><title>${esc(rows[i][0])} · ${v}</title><rect x="${x-bw/2}" y="${Math.min(base,y)}" width="${bw}" height="${Math.abs(y-base)}" rx="3" fill="var(--slice${i%8})"/><text x="${x}" y="${v>=0?y-3:y+11}">${chartSource(n,i)?ratioStr(v/100):esc(String(v).length>6?v.toPrecision(2):v)}</text><text x="${x}" y="153">${esc(Array.from(rows[i][0]).slice(0,Math.max(2,Math.floor(step/13))).join('')||String(i+1))}</text></g>`
 })
 return {content:`<svg class="barsPlot" style="min-width:${W}px" viewBox="0 0 ${W} 162" role="img" aria-label="${uiText('柱状图')}">${svg}</svg>`+alerts,values,sum,percentages,solo}
}
function updatePlot(n,el){
 const wrap=el?.querySelector('.plot')
 if(!wrap)return
 const p=plot(n),x=wrap.scrollLeft
 wrap.innerHTML=p.content;wrap.scrollLeft=x
 el.querySelectorAll('.percentCell').forEach((e,i)=>e.textContent=p.percentages[i])
 el.querySelectorAll('.boundValue').forEach(e=>e.textContent=ratioStr(p.values[+e.dataset.index]/100))
}
// Update only linked charts in place. Replacing the source slider while dragging
// loses the active pointer in Android WebView.
function refreshCharts(source){
 if(source?.type!=='progress')return
 for(const n of b.items){
   if(!isPlot(n)||!n.chartLinks?.includes(source.id))continue
   n.chartLinks.forEach((id,i)=>{if(id===source.id&&n.cells[i])n.cells[i][1]=String(chartValue(source))})
   const el=elements.get(n.id)
   if(el){el._last=null;updatePlot(n,el)}
   if(!n.box||!n.openInBox)continue
   const host=elements.get(n.box)
   const preview=host&&[...host.querySelectorAll('[data-preview-chart]')].find(p=>p.dataset.previewChart===n.id)
   if(preview){host._last=null;preview.innerHTML=chartPreview(n)}
 }
}
function chartPreview(n){
 return '<div class="plot">'+plot(n).content+'</div>'+chartRows(n).map(a=>esc(a.join(' · '))).join('<br>')
}
function dataBody(n){
 const table=n.type==='table',id=`data-id="${n.id}"`
 const c=(a,i,t,extra='')=>btn(a,i,t,'iconbtn',id+' '+extra)
 const p=table?null:plot(n)
 let body=table?'':`<div class="plot">${p.content}</div>`
 const lines=n.cells.map((row,i)=>{
   const attrs=`data-index="${i}"`,source=chartSource(n,i),name=source?`${uiText('更改第')} `+(i+1)+` ${uiText('项关联')}`:`${uiText('第')} `+(i+1)+` ${uiText('项关联进度条')}`
   const leading=table?'':`<td><i class="spot" style="background:var(--slice${i%8})"></i></td>`
   const link=table?'':`<td>${btn('rowSources','link',name,'iconbtn linkMeter'+(source?' hasMeter':''),id+' '+attrs)}</td>`
   const percent=n.type==='pie'&&!p.solo?`<td class="percentCell">${p.percentages[i]}</td>`:''
   return `<tr>${leading}${row.map((v,j)=>`<td>${cellHtml(n,i,j)}</td>`).join('')}${percent}${link}${table?'':`<td>${c('minusRow','close',(uiLocale==='en'?'Delete row '+(i+1):`${uiText('删除第')} `+(i+1)+` ${uiText('行')}`),attrs)}</td>`}</tr>`
 }).join('')
 body+=`<div class="dataScroll"><table class="dataSheet"><tbody>${lines}</tbody></table></div>`
 return body+`<div class="miniActions">${action('plusRow','plus',table?uiText('添加行'):uiText('添加数据'),'textbtn',id)}${table?action('plusCol','plus',uiText('添加列'),'textbtn',id):action('swapPlot',n.type==='pie'?'bars':'pie',n.type==='pie'?uiText('柱状图'):uiText('饼状图'),'textbtn',id)}</div>`
}
function changeCells(n,rows,cols){
 if(rows>5000||cols>100||rows*cols>50000){toast(uiText('超出表格容量'));return false}
 for(const row of n.cells)while(row.length<cols)row.push('')
 while(n.cells.length<rows)n.cells.push(Array(cols).fill(''))
 if(n.chartLinks)while(n.chartLinks.length<n.cells.length)n.chartLinks.push('')
 return true
}
function pasteCells(n,i,j,e){
 const text=e.clipboardData.getData('text/plain').replace(/\r/g,'').replace(/\n$/,'')
 if(!text.includes('\n')&&!text.includes('\t'))return false
 e.preventDefault();e.stopPropagation()
 const rows=text.split('\n').map(s=>s.split('\t')),w=rows.reduce((mx,r)=>Math.max(mx,r.length),0)
 if(n.type!=='table'&&w+j>2){toast(uiText('图表只接受名称和数值两列'));return true}
 finishInline();remember()
 if(!changeCells(n,Math.max(n.cells.length,i+rows.length),Math.max(n.cells[0].length,j+w)))return true
 let skipped=false
 rows.forEach((r,y)=>r.forEach((s,x)=>{
   if(j+x===1&&chartSource(n,i+y)){skipped=true;return}
   n.cells[i+y][j+x]=s
 }))
 if(skipped)toast(uiText('已保留来自进度条的关联数值'))
 renderCards();save();return true
}
function advanceCell(n,i,j,e){
 if(e.key==='Enter')i+=e.shiftKey?-1:1
 else{
   j+=e.shiftKey?-1:1
   if(j>=n.cells[0].length){j=0;i++}
   if(j<0){j=n.cells[0].length-1;i--}
 }
 if(j===1&&chartSource(n,i)){
   if(e.key==='Enter')while(i>=0&&i<n.cells.length&&chartSource(n,i))i+=e.shiftKey?-1:1
   else{if(!e.shiftKey)i++;j=0}
 }
 if(i<0)return
 if(i>=n.cells.length){remember();if(!changeCells(n,i+1,n.cells[0].length))return;save()}
 renderCards();editHere(n,`cell-${i}-${j}`)
}
function tableCellAt(n,target){
 const td=target?.closest?.('article.table .dataSheet tbody td')
 if(!td||td.closest('article')?.dataset.id!==n.id)return null
 const row=td.parentElement.sectionRowIndex,col=td.cellIndex
 return n.cells?.[row]?.[col]===undefined?null:{row,col,td}
}
function cellCommands(n,cell){
 const {row,col,td}=cell,id=`data-id="${n.id}"`
 document.querySelector('.cellFocus')?.classList.remove('cellFocus')
 td.classList.add('cellFocus')
 return item('editCell','edit',uiText('编辑单元格'),id+` data-row="${row}" data-col="${col}"`)+
   item('minusRow','trash',n.cells.length===1?uiText('清空最后一行'):(uiLocale==='en'?'Delete row '+(row+1):`${uiText('删除第')} `+(row+1)+` ${uiText('行')}`),id+` data-index="${row}"`)+
   item('minusCol','trash',n.cells[0].length===1?uiText('清空最后一列'):(uiLocale==='en'?'Delete column '+(col+1):`${uiText('删除第')} `+(col+1)+` ${uiText('列')}`),id+` data-index="${col}"`)
}
function adjustData(n,act,i){
 if(!n?.cells)return
 if((act==='minusRow'||act==='minusCol')&&(!Number.isInteger(i)||i<0||i>=(act==='minusRow'?n.cells.length:n.cells[0].length)))return
 endTyping();remember()
 const rows=n.cells.length,cols=n.cells[0].length
 if(act==='plusRow'||act==='plusCol'){
   const r=act==='plusRow'
   if(!changeCells(n,rows+(r?1:0),cols+(r?0:1)))return
   renderCards();save();editHere(n,r?`cell-${rows}-0`:`cell-0-${cols}`);return
 }
 if(act==='minusRow'){
   if(rows>1){n.cells.splice(i,1);n.chartLinks?.splice(i,1)}
   else{n.cells[0].fill('');if(n.chartLinks)n.chartLinks=['']}
 }
 if(act==='minusCol')for(const row of n.cells){if(cols>1)row.splice(i,1);else row[0]=''}
 if(act==='swapPlot')n.type=n.type==='bars'?'pie':'bars'
 renderCards();toolsState();save()
}
function previewInBox(c){
 if(c.type==='image'&&imageHeld(c))return pausedPicture(c,'boxPic')
 if(c.type==='image')return `<img class="boxPic" data-box-photo="${esc(c.id)}" alt="${esc(surfaceTitle(c))}" decoding="async" draggable="false">`
 if(c._lazy)return ''
 const t=c.type,h=['plain','note','pen'].includes(t)?esc(c.text||''):''

 if(t==='table')return '<table>'+c.cells.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</table>'
 if(c.cells)return `<div data-preview-chart="${c.id}">${chartPreview(c)}</div>`
 if(t==='list'||t==='goal'){
   const m=metrics(b,c)
   return (t==='goal'?donut(m):progress(m))+m.parts.filter(p=>!hiddenMeterRow(p)).map(p=>`<div>${p.complete?'✓':'○'} ${esc(p.ref?surfaceTitle(p.ref):p.label)} · ${esc(gapLabel(p))}</div>`).join('')
 }
 if(t==='progress')return progress({value:chartValue(c)/100})+ratioStr(chartValue(c)/100)
 if(t==='pen'&&c.kind!=='text')return '<div class="miniInk">'+penBody(c).split('<i class="moveInk"')[0]+'</div>'
 return h||esc(c.url||c.filename||uiText('暂无正文'))
}
function boxBody(n){
 const children=typeof childrenByBox!=='undefined'?childrenByBox.get(n.id)||[]:b.items.filter(c=>c.box===n.id)
 const id=`data-id="${n.id}"`
 const list=n.folded?'':children.map(c=>{
   const cid=`data-id="${c.id}"`,open=!!c.openInBox,image=c.type==='image',label=surfaceTitle(c)
   const thumb=image&&!open&&imageHeld(c)?pausedPicture(c,'boxThumb'):image&&!open?`<img class="boxThumb" data-box-photo="${esc(c.id)}" alt="" decoding="async" draggable="false">`:ic(c.type,17)
   const name=image&&!prefs().imageNames?uiText('图片'):label
   const penColor=open&&c.type==='pen'&&!prefs().contrast&&safeColor(c.textColor)
   const preview=open?`<div class="boxPreview${image?' photoPreview':''}"${penColor?` style="--cb:${penColor}"`:''}>${previewInBox(c)}</div>`:''
   return `<div class="boxItem"><div class="stowed"><button class="boxToggle" data-a="peekBox" ${cid} aria-expanded="${open}" aria-label="${open?uiText('收起'):uiText('展开')} ${esc(name)}">${ic(open?'down':'right',15)}${thumb}<span class="ellipsis">${esc(name)}</span></button>${btn('takeOut','unbox',`${uiText('取出')} `+name,'iconbtn',cid)}</div>${preview}</div>`
 }).join('')
 const allOpen=!n.folded&&children.every(c=>c.openInBox)
 const toggleAll=children.length?action('peekAll',allOpen?'fold':'down',allOpen?uiText('收起全部'):uiText('展开全部'),'textbtn',id):''
 return `<div class="boxHead"><span>${children.length} ${uiText('项')}</span>${toggleAll}${action('foldBox',n.folded?'down':'fold',n.folded?uiText('展开模块'):uiText('折叠模块'),'textbtn',id)}</div>${n.folded?'':`<div class="boxList">${list||uiText('拖入卡片或图片')}</div>`}`
}
const packable=n=>n&&!n.box&&!n.conditionOf&&!['module','group','board'].includes(n.type)
function boxActions(n){
 if(n?.type==='module'){
   const id=`data-id="${n.id}"`
   return item('chooseIn','plus',uiText('收纳卡片'),id)+item('importIn','image',uiText('导入图片'),id)
 }
 if(!packable(n)||!b.items.some(t=>t.type==='module'))return ''
 return item('moveIn','module',uiText('移入收纳模块'),`data-id="${n.id}"`)
}
function chooseBox(n,el){
 const picking=n.type==='module'
 const opts=b.items.filter(c=>picking?packable(c):c.type==='module')
 if(!opts.length){toast(uiText('还没有可收纳的卡片'));return}
 menuCard=n.id;menu.className='float context';menu.hidden=false
 menu.innerHTML=`<div class="menuTitle">${picking?uiText('选择卡片'):uiText('选择收纳模块')}${btn('dismiss','close',uiText('关闭菜单'))}</div>`+opts.map(c=>item('stow',c.type,`<span class="ellipsis">${esc(titleOf(c))}</span>`,`data-id="${picking?c.id:n.id}" data-box="${picking?n.id:c.id}"`)).join('')
 const r=elements.get(n.id).getBoundingClientRect();positionMenu(r.x+18,r.y+30)
}
function boxAt(g,p){
 if(!g.moving.length||!g.moving.every(a=>packable(a.n)))return null
 const rect=stage.getBoundingClientRect()
 if(!document.elementsFromPoint||!b.items.some(n=>n.type==='module'))return null
 const target=document.elementsFromPoint(p.x+rect.left,p.y+rect.top).find(el=>el.matches('article.module'))
 return target?here(target.dataset.id):null
}
function clearHover(){document.querySelector('.dropReady')?.classList.remove('dropReady')}
function hoverBox(g,p){
 const target=boxAt(g,p)
 clearHover();if(target)elements.get(target.id).classList.add('dropReady')
}
function rememberBox(list,n){
 endTyping();for(const c of list){if(c.inkOwner)attachInk(c,null);c.box=n.id;c.parent=null}
 n.folded=false;changeMode('select');renderCards();pickCard(n);save();toast(`${uiText('已收纳')} `+list.length+` ${uiText('项')}`)
}
function dropInBox(g,p){
 const target=boxAt(g,p)
 if(!target)return false
 rememberBox(g.moving.map(t=>t.n),target);return true
}
function takeOut(n){
 const host=here(n.box)
 if(!host||!positions.has(host.id))return
 remember()
 const cam=cameraForView(),a=positions.get(host.id)
 const x=a.x+Math.min(355*b.view.s,cam.cx*1.2),y=a.y+20
 const target=cam.atDepth(x,y,a.d)
 const center=b.view.three&&n.type!=='pen'?dropOnPlane(cam,x,y,depth(n),target):target
 n.box=null;n.x=center.x;n.y=center.y
 if(n.title)nameNewCard(n,titlePool(b,n.id))
 if(b.view.three&&n.type==='pen')n.shift=clamp(center.z/b.view.gap-n.z,-50,50)
 if(n.type==='pen')b.hideMarks=false
 changeMode('select');renderCards()
 const snapped=snapCard(n)
 if(separateCards([n])||snapped)layout()
 pickCard(n);revealNew(n);save();animateEntry(n)
}
function specialAction(act,d,el){
 const n=here(d.id)
 if(chartLinkAction(act,d,n))return true
 switch(act){
 case 'insert':{
   menuAt(el,insertItems());const rect=el.getBoundingClientRect()
   menu.style.left=clamp(rect.x-menu.offsetWidth/2+rect.width/2,10,innerWidth-menu.offsetWidth-10)+'px'
   menu.style.top=clamp(rect.top>menu.offsetHeight+18?rect.top-menu.offsetHeight-14:rect.bottom+12,8,Math.max(8,innerHeight-menu.offsetHeight-8))+'px';menuCard='insert';return true
 }
 case 'editCell':if(n?.type==='table'&&n.cells[+d.row]?.[+d.col]!==undefined)editHere(n,'cell-'+d.row+'-'+d.col);return true
 case 'plusRow':case 'plusCol':case 'minusRow':case 'minusCol':case 'swapPlot':adjustData(n,act,+d.index);return true
 case 'chooseIn':case 'moveIn':chooseBox(n,el);return true
 case 'stow':if(packable(n)&&here(d.box)?.type==='module'){remember();rememberBox([n],here(d.box))}return true
 case 'peekBox':n.openInBox=!n.openInBox;renderCards();save();return true
 case 'peekAll':{const children=b.items.filter(c=>c.box===n.id),open=n.folded||!children.every(c=>c.openInBox);remember();n.folded=false;for(const c of children)c.openInBox=open;renderCards();save();return true}
 case 'takeOut':takeOut(n);return true
 case 'foldBox':remember();n.folded=!n.folded;renderCards();save();return true
 case 'importIn':pendingBox=n.id;add('image');return true
 }
 return false
}
