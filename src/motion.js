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
