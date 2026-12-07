// Tune the pace here. Distances are pixels unless the name says otherwise.
const motionSettings=Object.freeze({
  revealMs:620, staggerMs:70, glyphDelayMs:48, revealRise:16, countMs:760,
  backdropTravel:22, modelTravel:48, tiltDegrees:4,
  orbitSeconds:19, coverSweep:0.45, pointerYaw:0.19, dollyDepth:2.2,
  mobileFrameMs:31, fallbackOutMs:145, fallbackInMs:310
});

let sceneAnimating=false;
let sceneVersion=0;
let sceneTransition;
let veilAnimation;

function changeScene(atlas, apply=()=>{}, force=false) {
  const switching=get("lab").hidden!==atlas;
  const version=++sceneVersion;
  sceneTransition?.skipTransition();
  veilAnimation?.cancel();
  const root=document.documentElement;
  const veil=get("scene-veil");
  function commit() {
    if(version!==sceneVersion) return;
    navigate(atlas);
    if(switching) scrollTo({top:0,behavior:"instant"});
    apply();
  }
  function finish() {
    if(version!==sceneVersion) return;
    sceneAnimating=false;
    delete root.dataset.scene;
  }
  if(!config || reducedMotion.matches || document.hidden || (!switching && !force)) {
    finish();
    commit();
    return;
  }
  sceneAnimating=true;
  root.dataset.scene=switching ? (atlas ? "back" : "forward") : "structure";
  if(document.startViewTransition) {
    sceneTransition=document.startViewTransition(commit);
    sceneTransition.ready.catch(()=>{});
    sceneTransition.finished.then(finish,finish);
    return;
  }
  veilAnimation=veil.animate([{opacity:0},{opacity:1}],{
    duration:motionSettings.fallbackOutMs,easing:"ease-in",fill:"forwards"
  });
  veilAnimation.finished.then(()=>{
    if(version!==sceneVersion) return;
    veilAnimation.cancel();
    commit();
    veilAnimation=veil.animate([{opacity:1},{opacity:0}],{
      duration:motionSettings.fallbackInMs,easing:"cubic-bezier(.2,.75,.3,1)"
    });
    veilAnimation.finished.then(finish,finish);
  },finish);
}


function installPageMotion() {
  const intro=".study-meta,.title-line,.hero-summary span,#story-start,#study-workbench,.study-figure,.study-data-heading,.study-row";
  const story=".story-heading .meta,.title-line,.story-plate,.story-notes article,.collection-lede,.atlas-card";
  const bench="#lab .heading,#boundary-compare,.workbench,.action-bar,.layers,.analysis-grid article,footer";
  const progress=get("page-progress");
  const played=new WeakSet();
  const active=new Map();
  function stop(element) {
    active.get(element)?.cancel();
    active.delete(element);
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries) {
      if(!isIntersecting || played.has(target)) continue;
      played.add(target);
      observer.unobserve(target);
      if(reducedMotion.matches || target.contains(document.activeElement)) continue;
      const stable=target.matches(".story-plate,.story-notes article,"+bench);
      const siblings=target.parentElement.children;
      const order=target.matches(".atlas-card,.study-row,.analysis-grid article")
        ? Array.prototype.indexOf.call(siblings,target)
        : [...target.closest(".study")?.querySelectorAll(".study-meta,.title-line,.hero-summary span,#story-start,#study-workbench") ?? []].indexOf(target);
      const stagger=Math.max(0,order)*motionSettings.staggerMs;
      const start={opacity:.24};
      const end={opacity:1};
      if(!stable) {
        start.translate=target.matches(".title-line") ? "0 105%" : "0 "+motionSettings.revealRise+"px";
        end.translate="0 0";
      }
      const animation=target.animate([start,end],{
        delay:stagger,duration:motionSettings.revealMs,easing:"cubic-bezier(.2,.72,.24,1)",fill:"backwards"
      });
      active.set(target,animation);
      animation.onfinish=()=>active.delete(target);
      if(target.matches(".title-digits")) [...target.children].forEach((glyph,i)=>{
        const glyphAnimation=glyph.animate(
          [{opacity:0,translate:"0 .18em"},{opacity:1,translate:"0 0"}],
          {delay:stagger+i*motionSettings.glyphDelayMs,duration:motionSettings.revealMs*.72,
            easing:"ease-out",fill:"backwards"}
        );
        active.set(glyph,glyphAnimation);
        glyphAnimation.onfinish=()=>active.delete(glyph);
      });
    }
  },{threshold:.055});
  function observeTargets() {
    for(const el of document.querySelectorAll([intro,story,bench].join(","))) {
      if(!played.has(el)) observer.observe(el);
    }
  }
  observeTargets();
  let pointerEvent, pendingPointer=0;
  document.querySelector("main").addEventListener("pointermove",event=>{
    if(event.pointerType!=="mouse" || reducedMotion.matches) return;
    pointerEvent=event;
    if(!pendingPointer) pendingPointer=requestAnimationFrame(()=>{
      pendingPointer=0;
      const {target,clientX,clientY}=pointerEvent;
      const tile=target.closest(".atlas-card,.study-row,.analysis-grid article");
      if(!tile?.isConnected || !tile.matches(":hover")) return;
      const box=tile.getBoundingClientRect();
      const x=(clientX-box.left)/box.width,y=(clientY-box.top)/box.height;
      tile.style.setProperty("--spot-x",x*100+"%");
      tile.style.setProperty("--spot-y",y*100+"%");
      tile.style.setProperty("--tilt-x",(0.5-y)*motionSettings.tiltDegrees+"deg");
      tile.style.setProperty("--tilt-y",(x-0.5)*motionSettings.tiltDegrees+"deg");
    });
  },{passive:true});
  const countText=get("collection-total").firstElementChild;
  const counter=new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting) return;
    counter.disconnect();
    if(reducedMotion.matches) return;
    const final=Number(countText.textContent);
    const start=performance.now();
    function count(now) {
      const progress=reducedMotion.matches ? 1 : Math.min(1,(now-start)/motionSettings.countMs);
      countText.textContent=Math.round(final*(1-(1-progress)**3));
      if(progress<1) requestAnimationFrame(count);
    }
    requestAnimationFrame(count);
  },{threshold:.5});
  counter.observe(get("collection-total"));
  const cards=new MutationObserver(records=>{
    for(const record of records) for(const node of record.removedNodes) {
      if(node.nodeType===Node.ELEMENT_NODE){observer.unobserve(node);stop(node);}
    }
    observeTargets();
  });
  for(const id of ["cards","study-rows"]) cards.observe(get(id),{childList:true});
  document.addEventListener("focusin",event=>{
    for(const element of active.keys()) if(element.contains(event.target)) stop(element);
  });
  reducedMotion.addEventListener("change",()=>{
    if(reducedMotion.matches) for(const element of active.keys()) stop(element);
  });

  const cover=document.querySelector(".study");
  const desktop=matchMedia("(min-width: 850px) and (pointer:fine)");
  let tick=0;
  function syncProgress() {
    tick=0;
    const remaining=document.documentElement.scrollHeight-innerHeight;
    if(desktop.matches && !reducedMotion.matches && !get("atlas").hidden) {
      const box=cover.getBoundingClientRect();
      if(box.bottom>0 && box.top<innerHeight) {
        const phase=Math.max(0,Math.min(1,-box.top/box.height));
        cover.style.setProperty("--back-depth",phase*motionSettings.backdropTravel+"px");
        cover.style.setProperty("--front-depth",phase*motionSettings.modelTravel+"px");
      }
    }
    progress.style.transform="scaleX("+(remaining>0 ? Math.max(0,Math.min(1,scrollY/remaining)) : 0)+")";
  }
  function schedule(){if(!tick) tick=requestAnimationFrame(syncProgress);}
  addEventListener("scroll",schedule,{passive:true});
  addEventListener("resize",schedule);
  new ResizeObserver(schedule).observe(document.querySelector("main"));
  syncProgress();
}
