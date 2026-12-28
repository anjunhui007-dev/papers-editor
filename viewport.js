'use strict';
(() => {
 const view=document.getElementById('workspace'), canvas=document.getElementById('documentCanvas'),
 stage=document.getElementById('canvasStage'),root=document.documentElement;
 const value=document.getElementById('zoomValue'),fitBtn=document.getElementById('zoomFit'),panBtn=document.getElementById('panMode');
 const MIN=.15,MAX=3;
 let scale=1,fit=true,pan=false,gesture=null,drag=null,lastPinch=0,raf=0;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function paperWidth(){const w=getComputedStyle(root).getPropertyValue('--paper-w').trim();return parseFloat(w)*(w.endsWith('mm')?96/25.4:1)||794}
 function gutter(){return view.clientWidth<560?24:56}
 function fitScale(){return clamp((view.clientWidth-gutter())/paperWidth(),MIN,1.5)}
 function point(x,y){const r=view.getBoundingClientRect();return {x:x-r.left,y:y-r.top}}
 function anchorAt(p){const r=canvas.getBoundingClientRect(),v=view.getBoundingClientRect();return {x:(p.x+v.left-r.left)/scale,y:(p.y+v.top-r.top)/scale}}
 function updateLayout(){
  root.style.setProperty('--document-zoom',String(scale));
  stage.style.width=Math.max(view.clientWidth,Math.ceil(paperWidth()*scale+gutter()))+'px';
  value.value=Math.round(scale*100)+'%';value.textContent=value.value;
  fitBtn.setAttribute('aria-pressed',String(fit));
  fitBtn.classList.toggle('active',fit);
 }
 function zoomTo(next,p=null,anchor=null){
  const at=p||{x:view.clientWidth/2,y:view.clientHeight/2};
  const origin=anchor||anchorAt(at);
  scale=clamp(next,MIN,MAX);updateLayout();
  const c=canvas.getBoundingClientRect(),v=view.getBoundingClientRect();
  view.scrollLeft+=c.left-v.left+origin.x*scale-at.x;
  view.scrollTop+=c.top-v.top+origin.y*scale-at.y;
 }
 function setFit(){fit=true;zoomTo(fitScale());view.scrollLeft=0}
 function manual(n,p){fit=false;zoomTo(n,p)}
 const out=document.getElementById('zoomOut'),inn=document.getElementById('zoomIn');
 out.onclick=()=>manual(scale/1.2);inn.onclick=()=>manual(scale*1.2);fitBtn.onclick=setFit;
 // Keep the insertion cursor/selection if a zoom or hand button is pressed.
 for(const b of [out,inn,fitBtn,panBtn])b.addEventListener('mousedown',e=>e.preventDefault());
 panBtn.onclick=()=>{pan=!pan;panBtn.setAttribute('aria-pressed',String(pan));view.classList.toggle('pan-mode',pan);if(pan&&canvas.contains(document.activeElement))document.activeElement.blur();canvas.inert=pan;if(!pan){drag=null;view.classList.remove('panning')}};
 view.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();manual(scale*Math.exp(-e.deltaY*.008),point(e.clientX,e.clientY))}},{passive:false});
 function midpoint(t){return {x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2,d:Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY)}}
 function stopGesture(){if(gesture){gesture=null;lastPinch=Date.now();view.classList.remove('pinching')}}
 view.addEventListener('touchstart',e=>{
  if(e.touches.length>=2){e.preventDefault();drag=null;view.classList.remove('panning');const m=midpoint(e.touches),p=point(m.x,m.y);gesture={distance:m.d||1,scale,anchor:anchorAt(p)};view.classList.add('pinching');lastPinch=Date.now()}
  else if(pan){e.preventDefault();const t=e.touches[0];drag={x:t.clientX,y:t.clientY,left:view.scrollLeft,top:view.scrollTop};view.classList.add('panning')}
 },{passive:false});
 view.addEventListener('touchmove',e=>{
  if(e.touches.length>=2){e.preventDefault();const m=midpoint(e.touches),p=point(m.x,m.y);if(!gesture){gesture={distance:m.d||1,scale,anchor:anchorAt(p)};view.classList.add('pinching')}fit=false;zoomTo(gesture.scale*m.d/gesture.distance,p,gesture.anchor);lastPinch=Date.now()}
  else if(pan&&drag&&e.touches.length===1){e.preventDefault();const t=e.touches[0];view.scrollLeft=drag.left+drag.x-t.clientX;view.scrollTop=drag.top+drag.y-t.clientY}
 },{passive:false});
 function touchEnd(e){if(e.touches.length<2)stopGesture();if(!e.touches.length){drag=null;view.classList.remove('panning')}}
 view.addEventListener('touchend',touchEnd);view.addEventListener('touchcancel',touchEnd);
 view.addEventListener('click',e=>{if(Date.now()-lastPinch<350){e.preventDefault();e.stopImmediatePropagation()}},true);
 view.addEventListener('pointerdown',e=>{if(!pan||e.pointerType==='touch'||e.button!==0)return;e.preventDefault();view.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:view.scrollLeft,top:view.scrollTop};view.classList.add('panning')});
 view.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;view.scrollLeft=drag.left+drag.x-e.clientX;view.scrollTop=drag.top+drag.y-e.clientY});
 function pointerEnd(e){if(drag?.id===e.pointerId){drag=null;view.classList.remove('panning')}}
 view.addEventListener('pointerup',pointerEnd);view.addEventListener('pointercancel',pointerEnd);view.addEventListener('lostpointercapture',pointerEnd);
 // Safari's proprietary gesture events must not zoom the application chrome.
 for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>e.preventDefault(),{passive:false});
 function resized(){cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{if(fit)setFit();else updateLayout()})}
 const ro=new ResizeObserver(resized);ro.observe(view);
 function visualHeight(){const vv=window.visualViewport;if(vv&&Math.abs(vv.scale-1)<.01)root.style.setProperty('--app-height',vv.height+'px')}
 if(window.visualViewport){window.visualViewport.addEventListener('resize',visualHeight);visualHeight()}
 // Recompute fit after page orientation/size changes and when the sidebar opens/closes.
 let lastWidth=paperWidth();
 const settingsObserver=new MutationObserver(()=>{const w=paperWidth();if(w!==lastWidth){lastWidth=w;resized()}});
 settingsObserver.observe(root,{attributes:true,attributeFilter:['style']});
 setFit();view.scrollTop=0;view.scrollLeft=0;
})();
