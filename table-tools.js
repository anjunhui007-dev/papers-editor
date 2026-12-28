'use strict';
// Logical cells, not DOM cellIndex: merged cells occupy multiple grid slots.
const TableTools=(()=>{
 function grid(table){
  const rows=Array.from(table.rows), slots=rows.map(()=>[]), map=new Map();let width=0;
  const groupEnd=rows.map((r,i)=>{let j=i+1;while(j<rows.length&&rows[j].parentElement===r.parentElement)j++;return j});
  rows.forEach((row,r)=>{
   let c=0;
   for(const cell of Array.from(row.cells)){
    const w=Math.max(1,cell.colSpan),h=Math.min(groupEnd[r]-r,cell.rowSpan===0?groupEnd[r]-r:Math.max(1,cell.rowSpan));
    while(Array.from({length:w},(_,i)=>slots[r][c+i]).some(Boolean))c++;
    const entry={cell,r,c,w,h};map.set(cell,entry);
    for(let y=r;y<r+h;y++)for(let x=c;x<c+w;x++)slots[y][x]=entry;
    c+=w;width=Math.max(width,c);
   }
  });
  return {rows,slots,map,width,groupEnd};
 }
 function makeCell(row,ref,tag){
  const x=document.createElement(tag||ref?.tagName||'TD');x.innerHTML='<br>';
  if(ref?.hasAttribute('style'))x.setAttribute('style',ref.getAttribute('style'));
  return x;
 }
 function insertAt(row,g,c,x){
  const next=Array.from(row.cells).find(y=>(g.map.get(y)?.c??Infinity)>=c);
  row.insertBefore(x,next||null);
 }
 function selectAt(table,r,c){const g=grid(table);r=Math.max(0,Math.min(r,g.rows.length-1));c=Math.max(0,Math.min(c,g.width-1));return g.slots[r]?.[c]?.cell||g.rows[r]?.cells[0]||table.querySelector('td,th')}
 function run(table,target,action){
  let g=grid(table),t=g.map.get(target);if(!t)return {error:'먼저 표의 셀을 선택하세요.'};
  const {rows,slots,map,width}=g;
  let r=t.r,c=t.c;
  if(action==='row'||action==='row-above'){
   const above=action==='row-above',at=above?t.r:t.r+t.h;
   const section=rows[t.r].parentElement;
   const newRow=document.createElement('tr');
   const next=rows[at];section.insertBefore(newRow,next?.parentElement===section?next:null);
   const crossing=new Set();
   for(const entry of map.values())if(entry.r<at&&entry.r+entry.h>at&&rows[entry.r].parentElement===section){crossing.add(entry);if(entry.cell.rowSpan!==0)entry.cell.rowSpan=entry.h+1}
   // A rowSpan=0 cell extends to the end of its own section, including an appended row.
   for(const entry of map.values())if(entry.cell.rowSpan===0&&entry.r<at&&entry.r+entry.h===at&&rows[entry.r].parentElement===section)crossing.add(entry);
   for(let x=0;x<width;x++){
    if([...crossing].some(e=>x>=e.c&&x<e.c+e.w))continue;
    const ref=slots[Math.min(rows.length-1,above?t.r:at)]?.[x]?.cell||slots[t.r]?.[x]?.cell;
    const tag=section.tagName==='THEAD'||(above&&rows[t.r].cells.length&&Array.from(rows[t.r].cells).every(el=>el.tagName==='TH'))?'TH':'TD';
    newRow.append(makeCell(newRow,ref,tag));
   }
   r=at;
  }else if(action==='col'||action==='col-left'){
   const at=action==='col-left'?t.c:t.c+t.w;
   const crossed=new Set();
   rows.forEach((row,y)=>{
    const left=at>0?slots[y]?.[at-1]:null,right=slots[y]?.[at];
    if(left&&left===right){if(!crossed.has(left)){left.cell.colSpan=left.w+1;crossed.add(left)}return}
    // New column is an independent cell where no horizontal span crosses it.
    const ref=(action==='col-left'?right:left)?.cell||right?.cell||left?.cell;
    insertAt(row,g,at,makeCell(row,ref,ref?.tagName||'TD'));
   });c=at;
  }else if(action==='delrow'){
   if(rows.length<=1)return {error:'최소 한 행이 필요합니다.'};
   const row=rows[r],next=rows[r+1];
   for(const e of map.values()){
    if(e.r<r&&e.r+e.h>r){if(e.cell.rowSpan!==0)e.cell.rowSpan=e.h-1}
    else if(e.r===r&&e.h>1&&next?.parentElement===row.parentElement){
     if(e.cell.rowSpan!==0)e.cell.rowSpan=e.h-1;
     insertAt(next,g,e.c,e.cell);
    }
   }
   row.remove();
  }else if(action==='delcol'){
   if(width<=1)return {error:'최소 한 열이 필요합니다.'};
   const seen=new Set();
   for(let y=0;y<rows.length;y++){const e=slots[y]?.[c];if(!e||seen.has(e))continue;seen.add(e);if(e.w>1)e.cell.colSpan=e.w-1;else e.cell.remove()}
  }else if(action==='merge'){
   const next=slots[r]?.[c+t.w];
   if(!next||next.r!==r||next.h!==t.h||next.cell.parentElement!==target.parentElement)return {error:'오른쪽에 높이가 같은 셀이 있어야 병합할 수 있어요.'};
   target.colSpan=t.w+next.w;if(next.cell.textContent.trim()||next.cell.querySelector('img'))target.innerHTML+=(target.textContent.trim()?'<br>':'')+next.cell.innerHTML;next.cell.remove();
  }else if(action==='split'){
   if(t.w===1&&t.h===1)return {error:'병합된 셀을 선택하세요.'};
   target.colSpan=1;target.rowSpan=1;
   for(let y=r;y<r+t.h;y++)for(let x=c;x<c+t.w;x++)if(y!==r||x!==c){
    const row=rows[y],next=Array.from(row.cells).find(el=>{const p=g.map.get(el);return p&&p.c>=c+t.w});
    row.insertBefore(makeCell(row,target,target.tagName),next||null);
   }
  }else return {error:'지원하지 않는 작업이에요.'};
  return {cell:selectAt(table,r,c),grid:grid(table)};
 }
 return {grid,run};
})();
