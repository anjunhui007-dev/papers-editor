'use strict';
// Print-only pagination. The original document is never modified.
const PrintPages=(()=>{
 const px=96/25.4;
 function element(tag,cls){const e=document.createElement(tag);if(cls)e.className=cls;return e}
 function normalizedTable(table){
  const g=TableTools.grid(table);if(table.dataset.pdfNormalized==='1')return g;table.dataset.pdfNormalized='1';const weights=Array(g.width).fill(0);
  // Prefer explicit column sizes from the first complete row. Preserve relative proportions.
  let best=[];
  for(const row of g.rows){
   const cells=Array.from(row.cells),entries=cells.map(c=>({e:g.map.get(c),width:parseFloat(c.style.width||c.getAttribute('width')||'')}));
   if(entries.filter(x=>x.width>0).length>best.filter(x=>x.width>0).length)best=entries;
  }
  for(const {e,width} of best)if(width>0)for(let k=e.c;k<e.c+e.w;k++)weights[k]=width/e.w;
  const known=weights.filter(x=>x>0),mean=known.length?known.reduce((a,b)=>a+b,0)/known.length:1;
  for(let i=0;i<weights.length;i++)if(!weights[i])weights[i]=mean;
  const total=weights.reduce((a,b)=>a+b,0)||1;
  for(const group of Array.from(table.children).filter(x=>x.tagName==='COLGROUP'))group.remove();
  const cols=element('colgroup');
  for(const w of weights){const col=element('col');col.style.width=(100*w/total)+'%';cols.append(col)}
  table.insertBefore(cols,Array.from(table.children).find(x=>x.tagName!=='CAPTION')||null);
  table.style.setProperty('width','100%','important');table.style.setProperty('max-width','100%','important');table.style.tableLayout='fixed';
  for(const c of g.map.keys()){
   c.style.removeProperty('width');c.removeAttribute('width');c.style.setProperty('min-width','0','important');
   c.style.setProperty('overflow-wrap','anywhere','important');c.style.setProperty('word-break','normal','important');
  }
  return g;
 }
 function piecesForTable(el){
  const table=el.querySelector('.editable > table');
  if(!table||el.querySelectorAll('table').length!==1)return null;
  const g=normalizedTable(table),rows=g.rows;
  if(!rows.length)return null;
  const groups=[];let r=0;
  while(r<rows.length){
   let end=r+1;
   for(let y=r;y<end;y++)for(const e of g.slots[y]||[])if(e&&e.r+e.h>end)end=e.r+e.h;
   groups.push([r,Math.min(end,rows.length)]);r=end;
  }
  let headerEnd=0;
  for(const row of rows){
   if(row.parentElement.tagName==='THEAD'||(row.cells.length&&Array.from(row.cells).every(c=>c.tagName==='TH')))headerEnd++;
   else break;
  }
  if(headerEnd>=rows.length||!groups.some(x=>x[1]===headerEnd))headerEnd=0;
  const bodyGroups=groups.filter(x=>x[0]>=headerEnd);
  if(!bodyGroups.length)return null;
  function make(start,end,repeat){
   const wrap=el.cloneNode(false),ed=el.querySelector('.editable').cloneNode(false),t=table.cloneNode(false);
   for(const child of table.children)if(child.tagName==='COLGROUP'||(start===0&&child.tagName==='CAPTION'))t.append(child.cloneNode(true));
   let lastParent=null,parent=null;
   function rowsTo(a,b){for(let i=a;i<b;i++){
    const row=rows[i],old=row.parentElement;
    if(old!==lastParent){parent=old.tagName==='TABLE'?t:old.cloneNode(false);if(parent!==t)t.append(parent);lastParent=old}
    parent.append(row.cloneNode(true));
   }}
   if(headerEnd&&(start===0||repeat))rowsTo(0,headerEnd);
   rowsTo(bodyGroups[start][0],bodyGroups[end-1][1]);ed.append(t);wrap.append(ed);return wrap;
  }
  return {count:bodyGroups.length,make};
 }
 function textSplitter(el){
  const root=el.querySelector('.editable');
  if(!root||!root.textContent.trim()||root.querySelector('table,img,hr')||el.classList.contains('checklist'))return null;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];let n,offset=0;
  while(n=walker.nextNode()){nodes.push({n,start:offset,end:offset+n.length});offset+=n.length}
  if(offset<100)return null;
  const str=root.textContent,ends=[0];
  for(let i=1;i<=str.length;i++)if(i===str.length||/\s/.test(str[i-1])&&!/\s/.test(str[i]))ends.push(i);
  if(ends.length<3)for(let i=1;i<str.length;i++)if(!/[\uDC00-\uDFFF]/.test(str[i]))ends.push(i);
  const positions=[...new Set(ends)].sort((a,b)=>a-b);
  function point(pos,end){
   if(pos===0)return [root,0];if(pos===offset)return [root,root.childNodes.length];
   const p=nodes.find(x=>pos>=x.start&&pos<x.end)||nodes[nodes.length-1];return [p.n,Math.max(0,pos-p.start)];
  }
  return {count:positions.length-1,make(a,b){const range=document.createRange();range.setStart(...point(positions[a]));range.setEnd(...point(positions[b]));const clone=el.cloneNode(false),ed=root.cloneNode(false);let contents=range.cloneContents(),ancestor=range.commonAncestorContainer;if(ancestor.nodeType===Node.TEXT_NODE)ancestor=ancestor.parentElement;while(ancestor&&ancestor!==root){const wrap=ancestor.cloneNode(false);wrap.append(contents);contents=wrap;ancestor=ancestor.parentElement}ed.append(contents);clone.append(ed);return clone}};
 }
 function paginate(target,sections,settings,makeBlock){
  const [w,h]=settings.sizeMM,margin=settings.margin;
  // A small safety allowance avoids rounding differences and print-engine margin quirks.
  const width=Math.max(25,w-margin*2-1.5)*px,limit=Math.max(25,h-margin*2-6)*px;
  target.replaceChildren();target.classList.add('pdf-layout','pdf-measuring');
  target.style.setProperty('--pdf-measure-width',width+'px');
  target.style.setProperty('--pdf-limit',limit+'px');
  const count=settings.columns===2?2:1;
  let page,column,index,cols,physical=0;
  function startPage(group){
   page=element('section','print-section pdf-page');page.dataset.section=String(group);page.dataset.page=String(++physical);
   const row=element('div','pdf-columns');row.style.gridTemplateColumns='repeat('+count+',minmax(0,1fr))';
   cols=Array.from({length:count},()=>element('div','pdf-column'));
   row.append(...cols);page.append(row);target.append(page);index=0;column=cols[0];
  }
  function next(group){if(index+1<count){column=cols[++index]}else startPage(group)}
  function height(){return column.getBoundingClientRect().height}
  function fits(node){column.append(node);const ok=height()<=limit+.5&&column.scrollWidth<=column.clientWidth+2;if(!ok)node.remove();return ok}
  function normalize(el){
   for(const table of el.querySelectorAll('table'))normalizedTable(table);
   for(const img of el.querySelectorAll('img')){img.style.setProperty('max-width','100%','important');img.style.setProperty('max-height',Math.max(20,limit-28)+'px','important');img.style.setProperty('object-fit','contain','important');img.style.setProperty('height','auto','important')}
   return el;
  }
  function shrink(el,group){
   if(column.children.length)next(group);
   column.append(el);
   // A single enormous merged row or indivisible object must not be clipped.
   const actual=height(),wide=Math.max(column.scrollWidth,el.scrollWidth),available=column.clientWidth;
   const factor=Math.min(1,(limit-3)/Math.max(1,actual),(available-2)/Math.max(1,wide));
   if(factor<1){el.style.zoom=String(Math.max(.01,factor));el.dataset.scaled='1';}
   if(height()>limit+.5){
    // Re-evaluate after the first fit (CSS zoom can reflow content).
    const prev=parseFloat(el.style.zoom)||1;el.style.zoom=String(prev*(limit-3)/height());
   }
  }
  function fragments(f,group,table=false){
   let a=0;
   while(a<f.count){
    let lo=a+1,hi=f.count,best=a;
    while(lo<=hi){const m=(lo+hi)>>1,trial=f.make(a,m,true);if(fits(trial)){trial.remove();best=m;lo=m+1}else hi=m-1;}
    if(best===a){if(column.children.length){next(group);continue}shrink(f.make(a,a+1,true),group);a++;if(a<f.count)next(group);continue}
    const node=f.make(a,best,true);column.append(node);a=best;if(a<f.count)next(group);
   }
  }
  try{
   sections.forEach((blocks,group)=>{
    startPage(group);
    if(!blocks.length){column.append(element('div','empty-print-section'));return}
    for(const b of blocks){
     const el=normalize(makeBlock(b));
     if(!el.textContent.trim()&&!el.querySelector('img,table,.print-check')&&!['line','equation'].includes(b.type))continue;
     if(['h1','h2'].includes(b.type)&&column.children.length&&height()>limit-75)next(group);
     if(fits(el))continue;
     const table=piecesForTable(el);
     if(table){fragments(table,group,true);continue}
     if(column.children.length){next(group);if(fits(el))continue}
     const text=textSplitter(el);
     if(text){fragments(text,group);continue}
     shrink(el,group);
    }
   });
   target.dataset.pageCount=String(physical);
   return physical;
  }finally{target.classList.remove('pdf-measuring')}
 }
 return {paginate};
})();
