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
    duration:145,easing:"ease-in",fill:"forwards"
  });
  veilAnimation.finished.then(()=>{
    if(version!==sceneVersion) return;
    veilAnimation.cancel();
    commit();
    veilAnimation=veil.animate([{opacity:1},{opacity:0}],{
      duration:310,easing:"cubic-bezier(.2,.75,.3,1)"
    });
    veilAnimation.finished.then(finish,finish);
  },finish);
}


function installPageMotion() {
  const intro=".study-intro,.study-figure,.study-data-heading,.study-row";
  const story=".story-heading,.story-plate,.story-notes article,.collection-heading,.collection-lede,.atlas-card";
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
      const stagger=target.matches(".atlas-card,.study-row,.analysis-grid article")
        ? Array.prototype.indexOf.call(siblings,target)*65 : 0;
      const start={opacity:.24};
      const end={opacity:1};
      if(!stable) {start.translate="0 22px";end.translate="0 0";}
      const animation=target.animate([start,end],{
        delay:stagger,duration:620,easing:"cubic-bezier(.2,.72,.24,1)",fill:"backwards"
      });
      active.set(target,animation);
      animation.onfinish=()=>active.delete(target);
    }
  },{threshold:.055});
  function observeTargets() {
    for(const el of document.querySelectorAll([intro,story,bench].join(","))) {
      if(!played.has(el)) observer.observe(el);
    }
  }
  observeTargets();
  document.querySelector("main").addEventListener("pointermove",event=>{
    if(event.pointerType!=="mouse" || reducedMotion.matches) return;
    const tile=event.target.closest(".atlas-card,.study-row,.analysis-grid article");
    if(!tile) return;
    const box=tile.getBoundingClientRect();
    const x=(event.clientX-box.left)/box.width,y=(event.clientY-box.top)/box.height;
    tile.style.setProperty("--spot-x",x*100+"%");
    tile.style.setProperty("--spot-y",y*100+"%");
    tile.style.setProperty("--tilt-x",(0.5-y)*6+"deg");
    tile.style.setProperty("--tilt-y",(x-0.5)*6+"deg");
  },{passive:true});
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

  let tick=0;
  function syncProgress() {
    tick=0;
    const remaining=document.documentElement.scrollHeight-innerHeight;
    progress.style.transform="scaleX("+(remaining>0 ? Math.max(0,Math.min(1,scrollY/remaining)) : 0)+")";
  }
  function schedule(){if(!tick) tick=requestAnimationFrame(syncProgress);}
  addEventListener("scroll",schedule,{passive:true});
  addEventListener("resize",schedule);
  new ResizeObserver(schedule).observe(document.querySelector("main"));
  syncProgress();
}
