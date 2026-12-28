'use strict';
const $=id=>document.getElementById(id), key='papers-clean-docs-v1', id=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const makeBlock=(type='text',html='')=>({id:id(),type,html,...(type==='checklist'?{checked:false}:{})});
const defaults={size:'A4',orientation:'portrait',margin:16,lineHeight:'1.5',columns:'1'};
const types=['text','h1','h2','quote','callout','table','image','equation','line','break','checklist'];
const labels={text:'본문',h1:'큰 제목',h2:'소제목',quote:'인용',callout:'강조 상자',table:'표',image:'이미지',equation:'수식',line:'구분선',break:'페이지 나누기',checklist:'체크박스'};
const safeText=t=>{const x=document.createElement('div');x.textContent=t;return x.innerHTML};
// First launch: a blank, editable document; no bundled study materials.
const starter=()=>({...newDocument(),id:'blank-document'});
let data;try{data=JSON.parse(localStorage.getItem(key));}catch{}
if(!data||!Array.isArray(data.docs)||!data.docs.length){const doc=starter();data={docs:[doc],current:doc.id}}
let current=()=>data.docs.find(x=>x.id===data.current)||data.docs[0];let selected=null,cell=null,range=null,insertAfter=null,preview=false,history=[],future=[],snapshot='',timer,toastTimer,dragId=null,installPrompt=null,studyMode="edit",markerColor="#fff0a6";
function toast(t){$('toast').textContent=t;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2600)}
function flush(){clearTimeout(timer);timer=null;try{localStorage.setItem(key,JSON.stringify(data));$('saveStatus').textContent='이 기기에 저장됨'}catch(e){$('saveStatus').textContent='저장 실패 · 백업 필요';toast('저장 공간이 부족할 수 있어요. 백업을 내보내세요.')}updateStats()}
function persist(){current().updated=Date.now();$('saveStatus').textContent='저장 대기 중…';if(!timer)timer=setTimeout(flush,5000);updateStats()}
function resetHistory(){history=[];future=[];snapshot=JSON.stringify(current());}
function remember(){const next=JSON.stringify(current());if(next!==snapshot){history.push(snapshot);if(history.length>80)history.shift();snapshot=next;future=[]}}
function change(){remember();persist()}
function undo(redo=false){const from=redo?future:history,to=redo?history:future;if(!from.length)return;to.push(JSON.stringify(current()));const restored=JSON.parse(from.pop());data.docs[data.docs.findIndex(x=>x.id===current().id)]=restored;snapshot=JSON.stringify(restored);selected=null;render();persist()}
function renderDocs(){const q=$('search').value.toLowerCase();$('docs').replaceChildren();$('count').textContent=data.docs.length;for(const d of data.docs.filter(x=>x.title.toLowerCase().includes(q))){let el=document.createElement('div');el.className='doc-entry'+(d.id===current().id?' active':'');el.tabIndex=0;el.innerHTML='<span class="doc-icon">▤</span><div class="doc-info"><b>'+safeText(d.title||'제목 없는 문서')+'</b><small>'+new Date(d.updated).toLocaleDateString('ko-KR')+'</small></div><button class="more" title="문서 관리" aria-label="문서 관리">⋯</button>';el.addEventListener('click',()=>switchDoc(d.id));el.addEventListener('keydown',e=>{if(e.key==='Enter')switchDoc(d.id)});el.querySelector('button').onclick=e=>{e.stopPropagation();docActions(d,e.currentTarget)};$('docs').append(el)}}
let managedDoc=null;
function docActions(d,anchor){managedDoc=d.id;const menu=$('docMenu');menu.classList.remove('hidden');const rect=anchor.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(rect.right-menu.offsetWidth,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(rect.bottom+5,innerHeight-menu.offsetHeight-8))+'px'}
$('docMenu').addEventListener('click',async e=>{const action=e.target.closest('[data-doc-action]')?.dataset.docAction;if(!action)return;const d=data.docs.find(x=>x.id===managedDoc);$('docMenu').classList.add('hidden');if(!d)return;
 if(action==='rename'){let name=prompt('문서 이름',d.title);if(name!==null){d.title=name.trim()||'제목 없는 문서';d.updated=Date.now();render();flush();}}
 else if(action==='duplicate'){let copy=JSON.parse(JSON.stringify(d));copy.id=id();copy.title+=' (복사본)';copy.blocks.forEach(b=>b.id=id());copy.updated=Date.now();data.docs.unshift(copy);switchDoc(copy.id)}
 else if(action==='delete'){if(!confirm('이 문서를 삭제할까요? 서버 저장 시 다른 기기에도 반영돼요.'))return;data.docs=data.docs.filter(x=>x.id!==d.id);if(!data.docs.length)data.docs.push(newDocument());if(data.current===d.id)data.current=data.docs[0].id;selected=null;resetHistory();render();flush();}
 else if(action==='pdf'){switchDoc(d.id);requestPrint()}
 else if(action==='share'){let file=new File([JSON.stringify({version:1,docs:[d]},null,2)],d.title.replace(/[\/:*?"<>|]/g,'_')+'.json',{type:'application/json'});try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:d.title})}else download(await file.text(),file.name)}catch(e){if(e.name!=='AbortError')toast('공유하지 못했어요. 백업 내보내기를 사용해 주세요.')}}
});
document.addEventListener('click',e=>{if(!e.target.closest('#docMenu,.more'))$('docMenu').classList.add('hidden')});
function newDocument(){return {id:id(),title:'제목 없는 문서',settings:{...defaults},updated:Date.now(),blocks:[makeBlock('h1',''),makeBlock()]}}
function switchDoc(docId){flush();data.current=docId;selected=null;cell=null;range=null;insertAfter=null;resetHistory();render();flush();$('sidebar').classList.remove('open')}
function dimensions(){let s=current().settings||defaults;let dims={A4:[210,297],B4:[257,364],A5:[148,210],Letter:[216,279]}[s.size]||[210,297];if(s.orientation==='landscape')dims.reverse();return dims}
// Explicit page breaks are real section boundaries, not empty break markers.
// Keep the print tree outside the scrolling editor and outside multicolumn containers.
function splitPrintSections(blocks){
  const sections=[[]];
  for(const b of blocks){if(b.type==='break')sections.push([]);else sections[sections.length-1].push(b)}
  return sections;
}
function pageIndexForBlock(blockId,blocks=current().blocks){
  let page=0;for(const b of blocks){if(b.type==='break')page++;if(b.id===blockId)return page}return -1;
}
function clonePageBlocks(blocks,page){
  const groups=splitPrintSections(blocks);
  if(!Number.isInteger(page)||!groups[page])return null;
  let end=0;for(let i=0;i<=page;i++)end+=groups[i].length+(i===0?0:1);
  const clones=groups[page].map(b=>({...b,id:id()}));
  if(!clones.length)clones.push(makeBlock());
  return {blocks:[...blocks.slice(0,end),makeBlock('break'),...clones,...blocks.slice(end)],firstId:clones[0].id};
}
function duplicatePage(page){
  const result=clonePageBlocks(current().blocks,page);
  if(!result)return toast('복제할 페이지를 선택해 주세요.');
  current().blocks=result.blocks;selected=result.firstId;range=null;cell=null;change();render();
  if(preview)$('previewPages').children[page+1]?.scrollIntoView({block:'start'});
  else element()?.scrollIntoView({block:'start'});
  toast((page+1)+'번째 페이지를 복제했어요.');
}
function makeCheck(b,print=false,interactive=false){
  if(print){const el=document.createElement('span');el.className='print-check'+(b.checked?' checked':'');el.textContent=b.checked?'✓':'';return el;}
  const el=document.createElement('input');el.type='checkbox';el.className='block-check';el.checked=!!b.checked;el.setAttribute('aria-label','체크박스 '+(b.checked?'완료':'미완료'));
  el.addEventListener('click',e=>e.stopPropagation());el.addEventListener('change',()=>{b.checked=el.checked;el.setAttribute('aria-label','체크박스 '+(b.checked?'완료':'미완료'));change();if(interactive)render()});
  return el;
}
const paintPattern=/^#[0-9a-f]{6}$/i;
const wordBoundaryTags=new Set(['BR','DIV','P','LI','TD','TH','TR','UL','OL','H1','H2','H3','TABLE','HR']);
function hydrateAnnotations(root){root.querySelectorAll('span[data-mark],span[data-hide]').forEach(el=>{el.classList.add('study-token');if(paintPattern.test(el.dataset.mark||''))el.style.backgroundColor=el.dataset.mark;else delete el.dataset.mark;if(el.dataset.hide!=='1')delete el.dataset.hide})}
function unwrap(el){el.replaceWith(...el.childNodes)}
function prepareWordTokens(root){
  // Each whitespace-delimited word gets one temporary group even across inline formatting.
  const previous=Array.from(root.querySelectorAll('span.study-token'));
  let openWord=false,group=0;
  function walk(node){
    if(node.nodeType===Node.TEXT_NODE){
      const inherited=node.parentElement?.closest('span.study-token');
      const fragment=document.createDocumentFragment();
      for(const part of node.data.split(/(\s+)/)){
        if(!part)continue;
        if(/^\s+$/.test(part)){fragment.append(document.createTextNode(part));openWord=false;continue}
        if(!openWord)group++;openWord=true;
        const token=document.createElement('span');token.className='study-token';token.dataset.word=String(group);token.textContent=part;
        if(inherited?.dataset.mark&&paintPattern.test(inherited.dataset.mark)){token.dataset.mark=inherited.dataset.mark;token.style.backgroundColor=inherited.dataset.mark}
        if(inherited?.dataset.hide==='1')token.dataset.hide='1';
        fragment.append(token);
      }
      node.replaceWith(fragment);return;
    }
    if(node.nodeType!==Node.ELEMENT_NODE)return;
    const boundary=wordBoundaryTags.has(node.tagName);
    if(boundary)openWord=false;
    for(const child of Array.from(node.childNodes))walk(child);
    if(boundary)openWord=false;
  }
  for(const child of Array.from(root.childNodes))walk(child);
  previous.reverse().forEach(unwrap);
}
function persistStudyHTML(root){
  const clone=root.cloneNode(true);
  for(const token of Array.from(clone.querySelectorAll('.study-token'))){
    delete token.dataset.word;token.classList.remove('revealed');
    if(!token.dataset.mark&&!token.dataset.hide){unwrap(token);continue}
    token.className='study-token';
    if(token.dataset.mark)token.style.backgroundColor=token.dataset.mark;else token.removeAttribute('style');
  }
  return clone.innerHTML;
}
function onStudyTap(e,b,ed){
  if(studyMode==='edit')return false;
  const t=e.target.closest('.study-token[data-word]');
  if(!t||!ed.contains(t))return true;
  e.preventDefault();e.stopPropagation();
  const group=Array.from(ed.querySelectorAll('.study-token[data-word]')).filter(x=>x.dataset.word===t.dataset.word);
  if(studyMode==='marker'){
    const erase=group.every(x=>x.dataset.mark===markerColor);
    group.forEach(x=>{if(erase){delete x.dataset.mark;x.style.removeProperty('background-color')}else{x.dataset.mark=markerColor;x.style.backgroundColor=markerColor}});
  }else if(studyMode==='hide'){
    const erase=group.every(x=>x.dataset.hide==='1');
    group.forEach(x=>{if(erase)delete x.dataset.hide;else x.dataset.hide='1';x.classList.remove('revealed')});
  }else if(studyMode==='recall'){
    if(!group.some(x=>x.dataset.hide==='1'))return true;
    const show=group.some(x=>!x.classList.contains('revealed'));
    group.forEach(x=>x.classList.toggle('revealed',show));return true;
  }
  b.html=persistStudyHTML(ed);change();return true;
}
function setStudyMode(mode){
  if(!['edit','marker','hide','recall'].includes(mode))return;
  if(preview){preview=false;document.body.classList.remove('preview');$('togglePreview').textContent='용지 미리보기'}
  studyMode=mode;document.body.dataset.study=mode;selected=null;range=null;cell=null;
  $('studybar').querySelectorAll('[data-mode]').forEach(btn=>{const active=btn.dataset.mode===mode;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active))});
  const hints={edit:'텍스트를 편집하거나 블록을 추가하세요.',marker:'단어를 터치하면 색칠 · 같은 색 단어를 다시 터치하면 지워져요.',hide:'단어를 터치해 가리고, 다시 터치하면 가리기를 해제해요.',recall:'가려진 단어를 터치하면 잠시 확인할 수 있어요.'};
  $('studyHint').textContent=hints[mode];render();
}
function buildPrintTree(target,forPreview=false){
  const sections=splitPrintSections(current().blocks);
  target.replaceChildren();
  const columns=String(current().settings?.columns)==='2';
  sections.forEach((blocks,i)=>{
    const section=document.createElement('section');
    section.className='print-section'+(forPreview?' preview-sheet':'');
    if(forPreview){
      const label=document.createElement('div');
      label.className='preview-sheet-label';
      label.textContent='페이지 '+(i+1)+' / '+sections.length;const copy=document.createElement('button');copy.className='page-copy-button';copy.textContent='페이지 복제';copy.onclick=()=>duplicatePage(i);label.append(copy);
      section.append(label);
    }
    const body=document.createElement('div');
    body.className='print-content'+(columns?' two-columns':'');
    for(const b of blocks){
      const el=document.createElement('div');
      el.className='print-block '+b.type;
      const ed=document.createElement('div');ed.className='editable';
      ed.innerHTML=b.html;if(b.spacing)ed.style.marginBottom=b.spacing+'px';hydrateAnnotations(ed);if(b.type==='checklist')el.append(makeCheck(b,!forPreview,true));
      el.append(ed);body.append(el);
    }
    if(!blocks.length){const empty=document.createElement('div');empty.className='empty-print-section';empty.textContent='\u00a0';body.append(empty)}
    section.append(body);target.append(section);
  });
}
let printPrepared=false;
function makePDFBlock(b){
 const el=document.createElement('div');el.className='print-block '+b.type;
 const ed=document.createElement('div');ed.className='editable';ed.innerHTML=b.html;
 if(b.spacing)ed.style.marginBottom=b.spacing+'px';
 hydrateAnnotations(ed);if(b.type==='checklist')el.append(makeCheck(b,true));el.append(ed);return el;
}
function preparePrint(){
 flush();applyPaper();
 const target=$('printDocument'),settings={...defaults,...current().settings};
 target.classList.toggle('print-masked',$('printMasked').checked);
 PrintPages.paginate(target,splitPrintSections(current().blocks),{sizeMM:dimensions(),margin:Number(settings.margin)||16,columns:Number(settings.columns)||1},makePDFBlock);
 printPrepared=true;void target.offsetHeight;
}
function requestPrint(){preparePrint();window.print()}
function applyPaper(){let s={...defaults,...current().settings},[w,h]=dimensions();let root=document.documentElement.style;root.setProperty('--paper-w',w+'mm');root.setProperty('--paper-h',h+'mm');root.setProperty('--paper-margin',s.margin+'mm');root.setProperty('--line-height',s.lineHeight);root.setProperty('--columns',s.columns);$('paperMeta').innerHTML='<span>'+safeText(s.size)+' · '+(s.orientation==='landscape'?'가로':'세로')+' · '+s.margin+'mm 여백</span><span>'+(preview?'인쇄 구획 미리보기':'블록 편집')+'</span>';$('paperFooter').textContent=s.size+' · '+w+' × '+h+' mm';$('printStyle').textContent='@page { size: '+w+'mm '+h+'mm; margin: '+s.margin+'mm; }'}
function render(){cell=null;if($('tableCellLabel'))$('tableCellLabel').textContent='셀을 선택하세요';let d=current();$('docTitle').value=d.title;$('blocks').replaceChildren();for(const b of d.blocks){let el=document.createElement('div');el.className='block '+b.type;el.dataset.id=b.id;el.innerHTML='<div class="handle"><button class="add-before" title="아래 블록 추가" aria-label="아래 블록 추가">＋</button><button class="grip" title="드래그하여 이동" aria-label="블록 이동" draggable="true">⠿</button></div><div class="editable" spellcheck="false"></div>';let ed=el.querySelector('.editable');ed.dataset.placeholder=b.type==='h1'?'큰 제목을 입력하세요':b.type==='h2'?'소제목을 입력하세요':'내용을 입력하세요';ed.contentEditable=(!preview&&studyMode==='edit'&&!['image','line','break'].includes(b.type)).toString();ed.innerHTML=b.type==='break'?'페이지 나누기':b.html;if(b.spacing)ed.style.marginBottom=b.spacing+'px';hydrateAnnotations(ed);if(b.type==='checklist'){el.prepend(makeCheck(b));ed.dataset.placeholder='체크 항목을 입력하세요';ed.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&studyMode==='edit'){e.preventDefault();add('checklist','',b.id)}})}if(studyMode!=='edit'&&!['image','line','break'].includes(b.type))prepareWordTokens(ed);el.querySelector('.add-before').onclick=e=>{e.stopPropagation();showMenu(e.currentTarget,b.id)};el.querySelector('.grip').onclick=e=>{e.stopPropagation();selectBlock(b.id)};el.querySelector('.grip').ondragstart=e=>{dragId=b.id;e.dataTransfer.setData('text/plain',b.id);e.dataTransfer.effectAllowed='move';el.classList.add('dragging')};el.querySelector('.grip').ondragend=()=>{dragId=null;document.querySelectorAll('.dragging,.drag-target').forEach(x=>x.classList.remove('dragging','drag-target'))};el.ondragover=e=>{if(dragId&&dragId!==b.id){e.preventDefault();el.classList.add('drag-target')}};el.ondragleave=()=>el.classList.remove('drag-target');el.ondrop=e=>{if(!dragId||dragId===b.id)return;e.preventDefault();let a=d.blocks;let i=a.findIndex(x=>x.id===dragId);let [item]=a.splice(i,1);a.splice(a.findIndex(x=>x.id===b.id),0,item);dragId=null;selected=item.id;change();render()};el.addEventListener('focusin',()=>selectBlock(b.id));el.addEventListener('click',e=>{if(preview||onStudyTap(e,b,ed))return;selectBlock(b.id);setTableCell(e.target.closest('td,th'));if(b.type==='table'&&cell){$('columnWidth').value=Math.round(cell.getBoundingClientRect().width);const cs=getComputedStyle(cell);const hex=x=>{const n=x.match(/\d+/g);return n&&n.length>=3?'#'+n.slice(0,3).map(v=>(+v).toString(16).padStart(2,'0')).join(''):'#ffffff'};$('cellBg').value=hex(cs.backgroundColor);$('cellFg').value=hex(cs.color);$('cellBorder').value=hex(cs.borderTopColor);$('cellAlign').value=['left','center','right'].includes(cs.textAlign)?cs.textAlign:'left';$('cellVAlign').value=['top','middle','bottom'].includes(cs.verticalAlign)?cs.verticalAlign:'top'}});ed.addEventListener('input',()=>{b.html=cleanEditorHTML(ed);change()});ed.addEventListener('paste',e=>{e.preventDefault();const t=e.clipboardData.getData('text/plain');document.execCommand('insertText',false,t)});$('blocks').append(el)}renderDocs();applyPaper();if(preview){buildPrintTree($('previewPages'),true);$('previewPages').classList.toggle('print-masked',$('printMasked').checked)}updateContext();updateStats()}
function selectBlock(bid){if(preview||studyMode!=='edit')return;if(selected!==bid){setTableCell(null);range=null}selected=bid;updateContext()}
function block(){return current().blocks.find(x=>x.id===selected)}function element(){return selected&&Array.from($('blocks').children).find(x=>x.dataset.id===selected)}function editor(){return element()?.querySelector('.editable')}
function updateContext(){for(const el of $('blocks').children)el.classList.toggle('selected',el.dataset.id===selected&&!preview);let b=block();$('contextBar').classList.toggle('hidden',!b||preview||studyMode!=='edit');$('tableControls').classList.toggle('hidden',b?.type!=='table');$('imageControls').classList.toggle('hidden',b?.type!=='image');if(b){$('paragraphSpacing').value=String(b.spacing||0);$('contextLabel').textContent=(labels[b.type]||'블록')+' · 페이지 '+(pageIndexForBlock(b.id)+1);if(['text','h1','h2','quote','callout'].includes(b.type))$('blockType').value=b.type;else $('blockType').value='text';if(b.type==='image')$('imageWidth').value=parseInt(editor()?.querySelector('img')?.style.width)||100}}
function updateStats(){let t=$('blocks').innerText||'';$('stats').textContent=current().blocks.length+'개 블록 · '+t.replace(/\s/g,'').length+'자'}
function syncEd(){let b=block(),ed=editor();if(b&&ed){b.html=cleanEditorHTML(ed);change()}}
function focusBlock(bid){selectBlock(bid);if(editor()?.isContentEditable){editor().focus();let r=document.createRange();r.selectNodeContents(editor());r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);range=r.cloneRange()}element()?.scrollIntoView({block:'nearest'})}
function add(type,html='',after=insertAfter??selected){if(preview||studyMode!=='edit')return;if(type==='table'&&!html){$('tableDialog').showModal();return}if(type==='image'&&!html){$('fileImage').click();return}if(type==='equation'&&!html){$('equationText').value='';$('equationDialog').showModal();return}let b=makeBlock(type,html);let bs=current().blocks,i=bs.findIndex(x=>x.id===after);bs.splice(i<0?bs.length:i+1,0,b);selected=b.id;cell=null;range=null;insertAfter=null;change();render();focusBlock(b.id)}
function showMenu(anchor,after){if(preview)return;insertAfter=after;let menu=$('blockMenu');menu.classList.remove('hidden');let r=anchor.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(r.bottom+4,innerHeight-menu.offsetHeight-8))+'px'}
function handleBlock(action){let b=block();if(!b)return;let a=current().blocks,i=a.indexOf(b);if(action==='up'&&i>0){[a[i-1],a[i]]=[a[i],a[i-1]]}else if(action==='down'&&i<a.length-1){[a[i],a[i+1]]=[a[i+1],a[i]]}else if(action==='duplicate'){let clone={...b,id:id()};a.splice(i+1,0,clone);selected=clone.id}else if(action==='delete'){a.splice(i,1);if(!a.length)a.push(makeBlock());selected=a[Math.min(i,a.length-1)].id}else return;cell=null;range=null;change();render();element()?.scrollIntoView({block:'nearest'})}
document.addEventListener('selectionchange',()=>{const s=getSelection();if(s.rangeCount&&editor()?.contains(s.anchorNode)){range=s.getRangeAt(0).cloneRange();const picked=(s.anchorNode.nodeType===1?s.anchorNode:s.anchorNode.parentElement)?.closest('td,th');if(picked&&picked!==cell)setTableCell(picked)}});
function cmd(c,v){if(preview||studyMode!=='edit')return;if(!editor()?.isContentEditable){toast('편집할 텍스트 블록을 먼저 선택하세요.');return}editor().focus();if(range&&editor().contains(range.commonAncestorContainer)){let s=getSelection();s.removeAllRanges();s.addRange(range)}document.execCommand(c,false,v??null);syncEd()}
$('toolbar').addEventListener('pointerdown',e=>{if(e.target.closest('button'))e.preventDefault()});$('toolbar').addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.cmd)cmd(b.dataset.cmd);if(b.dataset.action)undo(b.dataset.action==='redo')});
$('blockType').onchange=e=>{let b=block();if(!b||!['text','h1','h2','quote','callout'].includes(b.type)){add(e.target.value);return}b.type=e.target.value;change();render();focusBlock(b.id)};
$('fontSize').onchange=e=>{let v=e.target.value;if(!v)return;cmd('fontSize','7');editor()?.querySelectorAll('font[size="7"]').forEach(x=>{x.removeAttribute('size');x.style.fontSize=v+'pt'});syncEd();e.target.value=''};
$('textColor').oninput=e=>{cmd('foreColor',e.target.value);e.target.parentElement.style.borderColor=e.target.value};$('highlightColor').oninput=e=>{markerColor=e.target.value;$('studyColor').value=markerColor;e.target.parentElement.style.borderColor=markerColor;};$('highlightColor').onchange=()=>setStudyMode('marker');$('studyColor').oninput=e=>{markerColor=e.target.value;$('highlightColor').value=markerColor;$('highlightColor').parentElement.style.borderColor=markerColor};$('studybar').onclick=e=>{const m=e.target.closest('[data-mode]');if(m)setStudyMode(m.dataset.mode)};$('studyUndo').onclick=()=>undo();$('printMasked').onchange=()=>{$('previewPages').classList.toggle('print-masked',$('printMasked').checked)};
$('contextBar').addEventListener('pointerdown',e=>{if(e.target.closest('button'))e.preventDefault()});$('contextBar').onclick=e=>{const b=e.target.closest('button');if(b?.dataset.block)handleBlock(b.dataset.block);if(b?.dataset.table)modifyTable(b.dataset.table)};
function tableHTML(r,c){return '<table><tbody>'+Array.from({length:r},(_,i)=>'<tr>'+Array.from({length:c},(_,j)=>i===0?'<th>항목 '+(j+1)+'</th>':'<td><br></td>').join('')+'</tr>').join('')+'</tbody></table>'}
function cleanEditorHTML(ed){return ed.innerHTML.replace(/ data-table-selected="1"/g,'')}
function setTableCell(next){
 if(cell!==next)cell?.removeAttribute('data-table-selected');
 cell=next&&editor()?.contains(next)?next:null;
 const table=cell?.closest('table');
 if(cell&&table){cell.setAttribute('data-table-selected','1');const g=TableTools.grid(table),t=g.map.get(cell);$('tableCellLabel').textContent=t?'선택: '+(t.r+1)+'행 · '+(t.c+1)+'열 / '+g.rows.length+'×'+g.width:'셀 선택';}
 else $('tableCellLabel').textContent='셀을 선택하세요';
}
function modifyTable(action){
 const ed=editor(),table=cell?.closest('table');
 if(!ed||!table||!ed.contains(table)||!cell.isConnected)return toast('먼저 표의 셀을 선택하세요.');
 const result=TableTools.run(table,cell,action);
 if(result.error)return toast(result.error);
 range=null;setTableCell(result.cell);syncEd();
 if(cell){ed.focus({preventScroll:true});const r=document.createRange();r.selectNodeContents(cell);r.collapse(true);const selection=getSelection();selection.removeAllRanges();selection.addRange(r);range=r.cloneRange();cell.scrollIntoView({block:'nearest',inline:'nearest'});}
 const message={'row':'아래에 행 추가','row-above':'위에 행 추가','col':'오른쪽에 열 추가','col-left':'왼쪽에 열 추가','delrow':'행 삭제','delcol':'열 삭제','merge':'셀 병합','split':'셀 나누기'}[action];
 toast(message+' · '+result.grid.rows.length+'행 × '+result.grid.width+'열');
}
function styleCell(property,value){const table=cell?.closest('table');if(!cell||!table||!editor()?.contains(table)){toast('먼저 표의 셀을 선택하세요.');return}cell.style[property]=value;syncEd()}
$('cellBg').oninput=e=>styleCell('backgroundColor',e.target.value);
$('cellFg').oninput=e=>styleCell('color',e.target.value);
$('cellAlign').onchange=e=>styleCell('textAlign',e.target.value);
$('cellVAlign').onchange=e=>styleCell('verticalAlign',e.target.value);
$('cellBorder').oninput=e=>styleCell('borderColor',e.target.value);
$('cellBorderWidth').onchange=e=>styleCell('borderWidth',e.target.value+'px');
$('cellPad').onchange=e=>styleCell('padding',e.target.value+'px');
$('cellHeight').onchange=e=>styleCell('height',e.target.value+'px');
$('fontFamily').onchange=e=>{if(e.target.value)cmd('fontName',e.target.value)};
$('paragraphSpacing').onchange=e=>{const b=block(),ed=editor();if(b&&ed){b.spacing=Number(e.target.value);ed.style.marginBottom=b.spacing+'px';change()}};
$('columnWidth').oninput=e=>{let table=cell?.closest('table');if(!table||!editor()?.contains(table))return;const g=TableTools.grid(table),t=g.map.get(cell);if(!t)return;const seen=new Set();for(const row of g.slots){const entry=row[t.c];if(entry&&!seen.has(entry)){seen.add(entry);entry.cell.style.width=e.target.value+'px'}}syncEd()};
$('imageWidth').oninput=e=>{let img=editor()?.querySelector('img');if(img){img.style.width=e.target.value+'%';syncEd()}};
$('insertTable').onclick=e=>{e.preventDefault();let r=Math.min(30,Math.max(1,Number($('rows').value)||3)),c=Math.min(12,Math.max(1,Number($('cols').value)||3));$('tableDialog').close();add('table',tableHTML(r,c))};
$('addChecklist').onclick=()=>{insertAfter=selected;add('checklist')};$('copyPage').onclick=()=>{const page=pageIndexForBlock(selected);if(page<0){if(splitPrintSections(current().blocks).length===1)duplicatePage(0);else toast('복제할 페이지의 블록을 먼저 선택하거나 용지 미리보기에서 복제하세요.')}else duplicatePage(page)};$('addTable').onclick=()=>{insertAfter=selected;add('table')};$('addImage').onclick=()=>{insertAfter=selected;add('image')};$('addEquation').onclick=()=>{insertAfter=selected;add('equation')};
$('fileImage').onchange=()=>{const f=$('fileImage').files[0];$('fileImage').value='';if(!f)return;if(f.size>8*1024*1024)return toast('8MB 이하 이미지를 선택하세요.');let rd=new FileReader;rd.onload=()=>{let img=new Image;img.onload=()=>{let scale=Math.min(1,1600/Math.max(img.width,img.height));let cv=document.createElement('canvas');cv.width=Math.round(img.width*scale);cv.height=Math.round(img.height*scale);cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);add('image','<img alt="삽입 이미지" style="width:100%" src="'+cv.toDataURL('image/webp',.85)+'">')};img.onerror=()=>toast('이미지를 열 수 없습니다.');img.src=rd.result};rd.readAsDataURL(f)};
for(const sym of ['½','⅓','¼','¾','×','÷','±','√','π','²','³','≤','≥','≠','∞','∠','°','Σ']){let b=document.createElement('button');b.type='button';b.textContent=sym;b.onclick=()=>{let i=$('equationText');let start=i.selectionStart??i.value.length;i.setRangeText(sym,start,i.selectionEnd??start,'end');i.focus()};$('symbols').append(b)}
$('insertEquation').onclick=e=>{e.preventDefault();let t=$('equationText').value.trim();if(!t)return;$('equationDialog').close();add('equation',safeText(t))};
$('addLast').onclick=e=>showMenu(e.currentTarget,current().blocks.at(-1)?.id);$('blockMenu').onclick=e=>{let b=e.target.closest('[data-add]');if(!b)return;$('blockMenu').classList.add('hidden');add(b.dataset.add)};document.addEventListener('click',e=>{if(!e.target.closest('#blockMenu,.add-before,#addLast'))$('blockMenu').classList.add('hidden')});
$('newDoc').onclick=()=>{let d=newDocument();data.docs.unshift(d);switchDoc(d.id);$('docTitle').focus();$('docTitle').select()};$('search').oninput=renderDocs;$('docTitle').oninput=e=>{current().title=e.target.value;change();renderDocs()};$('docTitle').onblur=()=>{if(!current().title.trim()){current().title='제목 없는 문서';$('docTitle').value=current().title;change();renderDocs()}};
$('openSidebar').onclick=()=>{if(matchMedia('(min-width:951px)').matches)$('sidebar').classList.toggle('collapsed');else $('sidebar').classList.toggle('open')};$('closeSidebar').onclick=()=>$('sidebar').classList.remove('open');
$('settingsBtn').onclick=()=>{let s={...defaults,...current().settings};$('paperSize').value=s.size;$('orientation').value=s.orientation;$('margin').value=s.margin;$('lineHeight').value=s.lineHeight;$('columns').value=s.columns;$('settings').showModal()};
$('applySettings').onclick=e=>{e.preventDefault();current().settings={size:$('paperSize').value,orientation:$('orientation').value,margin:Math.min(40,Math.max(5,Number($('margin').value)||16)),lineHeight:$('lineHeight').value,columns:$('columns').value};$('settings').close();change();applyPaper();if(preview)buildPrintTree($('previewPages'),true)};
$('togglePreview').onclick=()=>{if(studyMode!=='edit')setStudyMode('edit');preview=!preview;document.body.classList.toggle('preview',preview);$('togglePreview').textContent=preview?'편집 모드':'용지 미리보기';selected=null;render()};$('print').onclick=()=>{requestPrint()};window.addEventListener('beforeprint',()=>{if(!printPrepared)preparePrint()});window.addEventListener('afterprint',()=>{printPrepared=false;});
function download(data,name){let blob=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('downloadBackup').onclick=()=>{flush();download(JSON.stringify({version:1,...data},null,2),'페이퍼스_백업_'+new Date().toISOString().slice(0,10)+'.json')};
$('importBackup').onclick=()=>$('fileBackup').click();
function sanitize(html){const t=document.createElement('template');t.innerHTML=String(html||'');const allowed=new Set(['DIV','P','BR','B','STRONG','I','EM','U','S','SPAN','FONT','UL','OL','LI','TABLE','TBODY','THEAD','TFOOT','TR','TH','TD','IMG','SUB','SUP','H1','H2','H3','HR','BLOCKQUOTE','PRE','CODE','A']);for(let el of Array.from(t.content.querySelectorAll('*'))){if(!allowed.has(el.tagName)){el.remove();continue}for(let a of Array.from(el.attributes)){if(!['style','colspan','rowspan','align','color','size','alt','src','data-mark','data-hide','class'].includes(a.name))el.removeAttribute(a.name);if(a.name==='class'&&(el.tagName!=='SPAN'||a.value!=='study-token'))el.removeAttribute('class');if(a.name==='data-mark'&&(el.tagName!=='SPAN'||!paintPattern.test(a.value)))el.removeAttribute('data-mark');if(a.name==='data-hide'&&(el.tagName!=='SPAN'||a.value!=='1'))el.removeAttribute('data-hide');if(a.name==='src'&&!(el.tagName==='IMG'&&/^data:image\/(png|jpeg|webp|gif);base64,/i.test(a.value)))el.removeAttribute(a.name);if(a.name==='style'&&/url\s*\(|expression\s*\(|@import/i.test(a.value))el.removeAttribute('style')}}return t.innerHTML}
$('fileBackup').onchange=async()=>{let f=$('fileBackup').files[0];$('fileBackup').value='';if(!f)return;try{let x=JSON.parse(await f.text());if(!Array.isArray(x.docs)||!x.docs.length)throw Error();let docList=x.docs.map(d=>{if(!Array.isArray(d.blocks))throw Error();let s=d.settings||{};return {id:id(),title:String(d.title||'가져온 문서').slice(0,250),updated:Date.now(),settings:{size:['A4','B4','A5','Letter'].includes(s.size)?s.size:'A4',orientation:s.orientation==='landscape'?'landscape':'portrait',margin:Math.min(40,Math.max(5,Number(s.margin)||16)),lineHeight:['1.2','1.5','1.7','2'].includes(String(s.lineHeight))?String(s.lineHeight):'1.5',columns:String(s.columns)==='2'?'2':'1'},blocks:d.blocks.map(b=>({...makeBlock(types.includes(b.type)?b.type:'text',sanitize(b.html)),spacing:[4,8,16].includes(Number(b.spacing))?Number(b.spacing):0,...(b.type==='checklist'?{checked:!!b.checked}:{})}))}});data.docs.unshift(...docList);switchDoc(docList[0].id);toast(docList.length+'개 문서를 가져왔습니다.')}catch{toast('올바른 페이퍼스 백업 파일이 아닙니다.')}};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});$('installApp').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null}else $('installDialog').showModal()};
window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush()});document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!$('docTitle').matches(':focus')){e.preventDefault();undo(e.shiftKey)}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();flush();if(typeof cloudSync==='function')cloudSync(true);else toast('기기에 저장되었습니다.')}});
resetHistory();render();flush();if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
