'use strict';
// User-owned cloud workspace. No service-role key or password storage.
const cloudSessionKey='papers-clean-supabase-session-v1',cloudMetaKey='papers-clean-cloud-meta-v1';
let cloudSession=null,cloudMeta={},cloudBusy=false,cloudRefresh=null;
try{cloudSession=JSON.parse(localStorage.getItem(cloudSessionKey)||'null');cloudMeta=JSON.parse(localStorage.getItem(cloudMetaKey)||'{}')||{}}catch{}
const CLOUD_INTERVAL=300000;
const cloudConfigured=!!(PAPERS_SUPABASE.url&&PAPERS_SUPABASE.key);
if(!cloudConfigured)cloudSession=null;
function putCloudMeta(){try{localStorage.setItem(cloudMetaKey,JSON.stringify(cloudMeta))}catch{}}
function saveSession(value){cloudSession=value;try{if(value)localStorage.setItem(cloudSessionKey,JSON.stringify(value));else localStorage.removeItem(cloudSessionKey)}catch{}renderCloudStatus()}
function cloudLabel(msg){$('cloudStatus').textContent=msg}
function renderCloudStatus(){
 if(!cloudConfigured){$('cloudAccount').disabled=true;$('cloudAccount').textContent='클라우드 미설정';$('cloudLogout').hidden=true;$('cloudSave').textContent='기기 저장';$('cloudSave').disabled=false;cloudLabel('로컬 저장 모드');return}

 const signed=!!cloudSession?.user?.id;
 $('cloudAccount').textContent=signed?'계정 · '+(cloudSession.user.email||'연결됨'):'클라우드 로그인';
 $('cloudAccount').title=cloudSession?.user?.email||'로그인 / 가입';
 $('cloudLogout').hidden=!signed;
 $('cloudSave').disabled=cloudBusy;
 $('cloudSave').textContent=cloudBusy?'동기화 중…':'서버 저장';
 if(!signed)cloudLabel('기기 저장 모드 · 서버 미연결');
 else if(!navigator.onLine)cloudLabel('오프라인 · 기기에 저장');
 else if(cloudMeta.lastSaved)cloudLabel('마지막 동기화 '+new Date(cloudMeta.lastSaved).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}));
 else cloudLabel('서버 연결됨 · 저장 대기');
}
async function cloudRequest(path,opts={}){
 const headers={apikey:PAPERS_SUPABASE.key,'Content-Type':'application/json',...(opts.headers||{})};
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),18000);
 try{
   const response=await fetch(PAPERS_SUPABASE.url+path,{...opts,headers,signal:controller.signal,cache:'no-store'});
   const raw=await response.text();let body;try{body=raw?JSON.parse(raw):null}catch{body=null}
   if(!response.ok){let e=new Error(body?.msg||body?.message||body?.error_description||'서버 응답 '+response.status);e.status=response.status;throw e}
   return body;
 }finally{clearTimeout(timer)}
}
function sessionFromAuth(x){if(!x?.access_token||!x?.refresh_token||!x?.user?.id)throw Error('로그인 정보를 확인하지 못했어요.');return {access_token:x.access_token,refresh_token:x.refresh_token,expires_at:x.expires_at||Math.floor(Date.now()/1000)+Number(x.expires_in||3600),user:{id:x.user.id,email:x.user.email}}}
async function validCloudSession(force=false){
 if(!cloudSession?.refresh_token)throw Error('로그인이 필요해요.');
 if(!force&&cloudSession.expires_at>Date.now()/1000+90)return cloudSession;
 if(cloudRefresh)return cloudRefresh;
 cloudRefresh=(async()=>{try{let x=await cloudRequest('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:cloudSession.refresh_token})});saveSession(sessionFromAuth(x));return cloudSession}catch(e){if([400,401,403].includes(e.status))saveSession(null);throw e}finally{cloudRefresh=null}})();
 return cloudRefresh;
}
async function api(path,opts={}){
 let session=await validCloudSession();
 try{return await cloudRequest('/rest/v1/'+path,{...opts,headers:{Authorization:'Bearer '+session.access_token,...opts.headers}})}
 catch(e){if(e.status!==401)throw e;session=await validCloudSession(true);return cloudRequest('/rest/v1/'+path,{...opts,headers:{Authorization:'Bearer '+session.access_token,...opts.headers}})}
}
// Ignore per-device block IDs and edit timestamps when comparing unchanged seed documents.
function docFingerprint(d){
 if(!d)return null;
 const s={...defaults,...(d.settings||{})};
 const str=JSON.stringify([d.title,s.size,s.orientation,Number(s.margin),s.lineHeight,String(s.columns),d.blocks.map(b=>[b.type,sanitize(b.html),!!b.checked,Number(b.spacing)||0])]);
 let a=2166136261,b=0x9e3779b9;for(let i=0;i<str.length;i++){const n=str.charCodeAt(i);a=Math.imul(a^n,16777619);b=Math.imul(b+n,0x85ebca6b)^b>>>13}return str.length+':'+(a>>>0).toString(36)+':'+(b>>>0).toString(36)
}
function docHashes(docs){return Object.fromEntries(docs.map(d=>[d.id,docFingerprint(d)]))}
const pristineHashes=docHashes([starter()]);
function cloudMerge(local,remote,base={},pristine=pristineHashes){
 const l=new Map(local.map(d=>[d.id,d])),r=new Map(remote.map(d=>[d.id,d])),out=[];
 let conflicts=0;
 for(const docId of new Set([...l.keys(),...r.keys()])){
  const ld=l.get(docId),rd=r.get(docId),lh=docFingerprint(ld),rh=docFingerprint(rd),bh=base[docId];
  if(lh===rh){if(ld)out.push(ld);continue}
  if(bh!==undefined){
   if(lh===bh){if(rd)out.push(rd);continue}
   if(rh===bh){if(ld)out.push(ld);continue}
   if(!ld){out.push(rd);conflicts++;continue}
   if(!rd){out.push({...ld,id:id(),title:ld.title+' (복구본)'});conflicts++;continue}
  }else{
   if(!ld){out.push(rd);continue}if(!rd){out.push(ld);continue}
   if(pristine[docId]===lh){out.push(rd);continue}
   if(pristine[docId]===rh){out.push(ld);continue}
  }
  out.push(ld,{...rd,id:id(),title:rd.title+' (서버 충돌본)',blocks:rd.blocks.map(b=>({...b,id:id()}))});conflicts++;
 }
 return {docs:out,conflicts};
}
function validRemoteDocs(docs){
 if(!Array.isArray(docs))throw Error('서버 문서 형식이 올바르지 않아요.');
 const seen=new Set();
 return docs.map(d=>{
  if(!d||typeof d.id!=='string'||seen.has(d.id)||!Array.isArray(d.blocks))throw Error('서버 문서 형식이 올바르지 않아요.');
  seen.add(d.id);const s=d.settings||{};
  return {id:d.id,title:String(d.title||'제목 없는 문서').slice(0,250),updated:Number(d.updated)||Date.now(),settings:{size:['A4','B4','A5','Letter'].includes(s.size)?s.size:'A4',orientation:s.orientation==='landscape'?'landscape':'portrait',margin:Math.min(40,Math.max(5,Number(s.margin)||16)),lineHeight:['1.2','1.5','1.7','2'].includes(String(s.lineHeight))?String(s.lineHeight):'1.5',columns:String(s.columns)==='2'?'2':'1'},blocks:d.blocks.map(b=>({id:typeof b.id==='string'?b.id:id(),type:types.includes(b.type)?b.type:'text',html:sanitize(b.html),spacing:[4,8,16].includes(Number(b.spacing))?Number(b.spacing):0,...(b.type==='checklist'?{checked:!!b.checked}:{})}))}
 });
}
function equalDocs(a,b){let x=docHashes(a),y=docHashes(b);return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>x[k]===y[k])}
function installCloudDocs(docs){
 if(equalDocs(data.docs,docs))return;
 data.docs=docs.length?docs:[newDocument()];
 if(!data.docs.some(d=>d.id===data.current))data.current=data.docs[0].id;
 selected=null;range=null;cell=null;resetHistory();render();flush();
}
function cloudDirty(){return !!cloudSession?.user?.id&&(!cloudMeta.base||Object.keys(cloudMeta.base).length!==data.docs.length||data.docs.some(d=>cloudMeta.base[d.id]!==docFingerprint(d)))}
async function cloudSync(manual=false){
 if(!cloudConfigured){if(manual){flush();toast('이 기기에 저장되었습니다.')}return}

 if(!cloudSession){if(manual)$('cloudDialog').showModal();return}
 if(cloudBusy)return;
 if(!navigator.onLine){if(manual)toast('오프라인이에요. 문서는 기기에 저장돼요.');flush();renderCloudStatus();return}
 let failed=false;cloudBusy=true;renderCloudStatus();cloudLabel('서버와 동기화 중…');
 try{
   let session=await validCloudSession(),uid=session.user.id;
   if(cloudMeta.owner&&cloudMeta.owner!==uid)throw Error('다른 계정의 기기 문서입니다. 기존 계정으로 로그인하세요.');
   let rows=await api('papers_workspaces?user_id=eq.'+encodeURIComponent(uid)+'&select=documents,revision,updated_at');
   const row=rows?.[0];const remote=row?validRemoteDocs(row.documents):[];
   const local=JSON.parse(JSON.stringify(data.docs));
   const base=cloudMeta.owner===uid?cloudMeta.base||{}:{};
   let result=cloudMerge(local,remote,base);
   // Keep a local document even if all cloud docs were deleted.
   if(!result.docs.length)result.docs.push(newDocument());
   let sent=result.docs,receipt=row;
   if(!row){
     const inserted=await api('papers_workspaces?select=revision,updated_at',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({user_id:uid,documents:sent,revision:1})});
     receipt=inserted?.[0];if(!receipt)throw Error('서버 저장을 확인할 수 없어요.');
   }else if(!equalDocs(sent,remote)){
     const updated=await api('papers_workspaces?user_id=eq.'+encodeURIComponent(uid)+'&revision=eq.'+row.revision+'&select=revision,updated_at',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({documents:sent,revision:Number(row.revision)+1,updated_at:new Date().toISOString()})});
     receipt=updated?.[0];if(!receipt)throw Error('다른 기기에서 저장했어요. 다시 서버 저장을 눌러 주세요.');
   }else sent=remote;
   if(cloudSession?.user?.id!==uid)return;
   // Reconcile edits typed while the request was pending rather than overwrite them.
   const concurrent=cloudMerge(data.docs,sent,docHashes(local),{});
   cloudMeta={owner:uid,base:docHashes(sent),revision:receipt.revision,lastSaved:Date.now()};putCloudMeta();
   installCloudDocs(concurrent.docs);flush();
   if(result.conflicts||concurrent.conflicts)toast('동시 수정 문서를 별도 복사본으로 보존했어요.');
   else if(manual)toast('서버 저장 및 동기화 완료');
 }catch(e){
   failed=true;flush();
   if(manual)toast(e.message||'서버 저장에 실패했어요.');
   return;
 }finally{cloudBusy=false;renderCloudStatus();if(failed)cloudLabel('서버 연결 실패 · 기기 저장 유지')}
}
async function authAction(signup){
 const email=$('cloudEmail').value.trim(),password=$('cloudPassword').value;
 if(!email||password.length<6){$('cloudMessage').textContent='이메일과 6자 이상의 비밀번호를 입력해 주세요.';return}
 $('cloudLogin').disabled=$('cloudSignup').disabled=true;$('cloudMessage').textContent=signup?'가입 중…':'로그인 중…';
 try{
  const path=signup?'/auth/v1/signup':'/auth/v1/token?grant_type=password';
  const x=await cloudRequest(path,{method:'POST',body:JSON.stringify({email,password})});
  if(!x?.access_token){$('cloudMessage').textContent='가입 요청 완료. 이메일 인증을 마친 뒤 이 앱에서 로그인해 주세요.';return}
  const next=sessionFromAuth(x);
  if(cloudMeta.owner&&cloudMeta.owner!==next.user.id){$('cloudMessage').textContent='이 기기는 다른 계정과 연동되어 있어요. 기존 계정을 사용하거나 기기 자료를 백업한 뒤 새 계정에서 진행하세요.';return}
  saveSession(next);$('cloudPassword').value='';$('cloudDialog').close();await cloudSync(true);
 }catch(e){$('cloudMessage').textContent=e.message||'로그인 실패'}finally{$('cloudLogin').disabled=$('cloudSignup').disabled=false}
}
$('cloudAccount').onclick=()=>{$('cloudMessage').textContent=cloudSession?'연결 계정: '+(cloudSession.user.email||''):'처음이라면 새 계정을 만든 후 로그인하세요.';$('cloudEmail').value=cloudSession?.user?.email||'';$('cloudPassword').value='';$('cloudDialog').showModal()};
$('cloudLogin').onclick=()=>authAction(false);$('cloudSignup').onclick=()=>authAction(true);
$('cloudLogout').onclick=async()=>{if(cloudBusy)return toast('동기화가 끝난 뒤 로그아웃하세요.');if(!confirm('로그아웃할까요? 이 기기에 저장된 문서는 유지됩니다.'))return;try{if(cloudSession)await cloudRequest('/auth/v1/logout',{method:'POST',headers:{Authorization:'Bearer '+cloudSession.access_token}})}catch{}saveSession(null);$('cloudDialog').close();toast('로그아웃했어요.')};
$('cloudSave').onclick=()=>{flush();cloudSync(true)};
$('cloudForm').addEventListener('submit',e=>{e.preventDefault();authAction(false)});
window.addEventListener('online',()=>{renderCloudStatus();cloudSync()});window.addEventListener('offline',renderCloudStatus);
setInterval(()=>{if(cloudSession)cloudSync()},CLOUD_INTERVAL);
renderCloudStatus();if(cloudSession)cloudSync();
