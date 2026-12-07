// Tune the pace here. Distances are pixels unless the name says otherwise.
const motionSettings=Object.freeze({
  revealMs:620, staggerMs:70, glyphDelayMs:48, revealRise:16, countMs:760,
  backdropTravel:22, modelTravel:48, tiltDegrees:4,
  orbitSeconds:19, coverSweep:0.45, pointerYaw:0.19, dollyDepth:2.2,
  coverArrivalDelayMs:155, coverArrivalMs:950, coverTravel:17,
  mobileFrameMs:31, fallbackOutMs:145, fallbackInMs:310
});

let sceneAnimating=false;
let sceneVersion=0;
let sceneTransition;
let veilAnimation;

function changeScene(atlas, apply=()=>{}, force=false) {
  const switching=get("lab").hidden!==atlas;
  const enteringWorkbench=!atlas && (switching || !config);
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
    if(enteringWorkbench && guideStep<0 && config) {
      showGuide(0,false,true);
      projectAnnotation();
    }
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
    sceneTransition=document.startViewTransition(()=>{
      commit();
      // The live canvas already has its new geometry. Let the browser finish the
      // layout before the native transition captures the incoming snapshot.
      if(version===sceneVersion) void document.querySelector("main").offsetHeight;
    });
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
  const story=".story-heading .meta,.title-line,.story-notes article,.collection-lede,.atlas-card";
  const bench="#lab .heading,#boundary-compare,.workbench,.view-commands,.layers,.analysis-grid article,footer";
  installCardMotion();
  installPointerOptics();
  installTitleBall();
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
      if(reducedMotion.matches || target.contains(document.activeElement) || target.closest(":focus")) continue;
      const stable=target.matches(".story-notes article,"+bench);
      const siblings=target.parentElement.children;
      const order=target.matches(".atlas-card,.study-row")
        ? Array.prototype.indexOf.call(siblings,target)
        : [...target.closest(".study")?.querySelectorAll(".study-meta,.title-line,.hero-summary span,#story-start,#study-workbench") ?? []].indexOf(target);
      const stagger=target.matches(".study-figure") ? motionSettings.coverArrivalDelayMs
        : target.matches(".study-data-heading,.study-row") ? 440+Math.max(0,order)*motionSettings.staggerMs
        : Math.max(0,order)*motionSettings.staggerMs;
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
      const tile=target.closest(".study-row");
      if(!tile?.isConnected || !tile.matches(":hover")) return;
      const box=tile.getBoundingClientRect();
      const x=(clientX-box.left)/box.width,y=(clientY-box.top)/box.height;
      tile.style.setProperty("--spot-x",x*100+"%");
      tile.style.setProperty("--spot-y",y*100+"%");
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
    const pane=get("page-scroll"),paneScrolling=get("guide").parentElement===document.body && !get("guide").hidden;
    const remaining=paneScrolling ? pane.scrollHeight-pane.clientHeight : document.documentElement.scrollHeight-innerHeight;
    const offset=paneScrolling ? pane.scrollTop : scrollY;
    if(desktop.matches && !reducedMotion.matches && !get("atlas").hidden) {
      const box=cover.getBoundingClientRect();
      if(box.bottom>0 && box.top<innerHeight) {
        const phase=Math.max(0,Math.min(1,-box.top/box.height));
        cover.style.setProperty("--back-depth",phase*motionSettings.backdropTravel+"px");
        cover.style.setProperty("--front-depth",phase*motionSettings.modelTravel+"px");
      }
    }
    progress.style.transform="scaleX("+(remaining>0 ? Math.max(0,Math.min(1,offset/remaining)) : 0)+")";
  }
  function schedule(){if(!tick) tick=requestAnimationFrame(syncProgress);}
  addEventListener("scroll",schedule,{passive:true});
  get("page-scroll").addEventListener("scroll",schedule,{passive:true});
  addEventListener("resize",schedule);
  new ResizeObserver(schedule).observe(document.querySelector("main"));
  syncProgress();
}

// Coordinates are in em above the resting ball, so every flight scales with the title.
const titleBallMoves=["vertical","left","right","tight-circle","wide-loop"];

function titleBallFlight(move, first=false, random=Math.random) {
  const between=(min,max)=>min+(max-min)*random();
  const smooth=t=>t*t*(3-2*t);
  const glide=t=>t*t*t*(10+t*(-15+6*t));
  const arc=t=>4*t*(1-t);
  const direction=random()<.5 ? -1 : 1;
  const landing=move==="left" ? -between(.12,.21) : move==="right" ? between(.12,.21) : 0;
  const altitude=between(.215,.282);
  const circle=move==="tight-circle" ? [between(.05,.075),between(.064,.085)]
    : move==="wide-loop" ? [between(.15,.2),between(.127,.144)] : null;
  const flightMs=circle
    ? between(move==="tight-circle" ? 690 : 930,move==="tight-circle" ? 860 : 1140)
    : between(670,880);
  const reboundMs=between(263,327),rebound=between(.064,.104);
  const skip=between(.018,.032);
  const rhythm=between(.87,1.04);

  function stretchAt(t, keys) {
    const i=keys.findIndex(([end])=>t<=end);
    if(i===0) return keys[0][1];
    const [x,a]=keys[i-1],[y,b]=keys[i];
    return a+(b-a)*smooth((t-x)/(y-x));
  }
  const shape=[[0,.8],[.13,-.63],[.48,0],[.86,-.24],[1,1]];
  const frames=[];
  let duration=0;
  function phase(ms,pose,samples=Math.max(2,Math.ceil(ms/12))) {
    for(let n=frames.length ? 1 : 0;n<=samples;n++) {
      const t=n/samples,[x,y,squeeze]=pose(t);
      frames.push({
        offset:duration+ms*t,
        translate:x.toFixed(5)+"em "+y.toFixed(5)+"em",
        scale:(1+.29*squeeze).toFixed(4)+" "+(1-.32*squeeze).toFixed(4)
      });
    }
    duration+=ms;
  }
  phase(first ? between(700,920) : between(315,775),()=>[0,0,0],1);
  phase(110*rhythm,t=>[0,0,.8*smooth(t)]);
  phase(flightMs,t=>{
    const squeeze=stretchAt(t,shape);
    if(circle) {
      const angle=2*Math.PI*glide(t);
      return [direction*circle[0]*Math.sin(angle),-circle[1]*(1-Math.cos(angle)),squeeze];
    }
    return [landing*glide(t),-altitude*arc(t),squeeze];
  });
  phase(reboundMs,t=>[landing*(1-glide(t)),-rebound*arc(t),
    stretchAt(t,[[0,1],[.2,-.29],[.55,0],[1,.49]])]);
  phase(155*rhythm,t=>[-direction*.024*Math.sin(Math.PI*t)**2,-skip*arc(t),
    stretchAt(t,[[0,.49],[.34,-.12],[.7,0],[1,.21]])]);
  phase(114*rhythm,t=>[0,0,.21*(1-smooth(t))]);
  for(const frame of frames) frame.offset/=duration;
  return {frames,duration};
}

function installTitleBall() {
  const ball=document.querySelector(".angstrom-ring"),study=ball.closest(".study");
  let visible=false,first=true,animation=null,previous;
  let bag=[];
  function nextMove() {
    if(!bag.length) {
      bag=[...titleBallMoves];
      for(let i=bag.length-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1));
        [bag[i],bag[j]]=[bag[j],bag[i]];
      }
      if(bag.at(-1)===previous) [bag[0],bag[bag.length-1]]=[bag.at(-1),bag[0]];
    }
    previous=bag.pop();
    return previous;
  }
  function update() {
    if(reducedMotion.matches || study.classList.contains("motion-paused")) {
      animation?.cancel();
      animation=null;
      return;
    }
    if(!visible || document.hidden) {
      animation?.pause();
      return;
    }
    if(animation) {
      if(animation.playState==="paused") animation.play();
      return;
    }
    const {frames,duration}=titleBallFlight(nextMove(),first);
    first=false;
    const cycle=ball.animate(frames,{duration});
    animation=cycle;
    cycle.onfinish=()=>{
      if(animation!==cycle) return;
      animation=null;
      update();
    };
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    update();
  },{threshold:.15}).observe(ball.closest(".title-mask"));
  new MutationObserver(update).observe(study,{attributes:true,attributeFilter:["class"]});
  reducedMotion.addEventListener("change",update);
  document.addEventListener("visibilitychange",update);
}

// The frame is also the click target. Only its clipped picture follows the pointer.
function installCardMotion() {
  const grid=get("cards");
  const finePointer=matchMedia("(hover:hover) and (pointer:fine)");
  const tracks=new Map();
  const rest=[0,0,0,0,0];
  const channels=["--media-x","--media-y","--media-scale","--media-pitch","--media-yaw"];
  let hovered=null,input=null,frame=0,previous=0;
  const active=()=>finePointer.matches && !reducedMotion.matches && !document.hidden && !get("atlas").hidden;
  function reset() {
    cancelAnimationFrame(frame);
    for(const tile of tracks.keys()) for(const prop of channels) tile.style.removeProperty(prop);
    tracks.clear();hovered=input=null;frame=previous=0;
  }
  function tick(now) {
    frame=0;
    if(!active()){reset();return;}
    const dt=previous ? Math.min(.04,(now-previous)/1000) : 1/60;
    previous=now;
    if(input) {
      const tile=input.target.closest(".atlas-card");
      hovered=tile?.isConnected && tile.matches(":hover") ? tile : null;
      if(hovered){
        const box=hovered.querySelector(".card-media").getBoundingClientRect();
        const clamp=v=>Math.max(-1,Math.min(1,v));
        const state=tracks.get(hovered) ?? {position:[...rest],velocity:[...rest],goal:rest};
        const x=clamp((input.clientX-box.left)/box.width*2-1);
        const y=clamp((input.clientY-box.top)/box.height*2-1);
        state.goal=[6*x,5*y,2.5,-3*y,4*x];
        tracks.set(hovered,state);
      }
      input=null;
    }
    let moving=false;
    for(const [tile,{position,velocity,goal}] of tracks) {
      const target=tile===hovered ? goal : rest;
      let unsettled=false;
      // Small integration steps keep the damped spring stable when a frame arrives late.
      const steps=Math.ceil(dt/.008),h=dt/steps;
      for(let i=0;i<channels.length;i++){
        for(let step=0;step<steps;step++){
          velocity[i]+=((target[i]-position[i])*435-33*velocity[i])*h;
          position[i]+=velocity[i]*h;
        }
        if(Math.abs(position[i]-target[i])<.025 && Math.abs(velocity[i])<.12) {
          position[i]=target[i];velocity[i]=0;
        } else unsettled=true;
      }
      tile.style.setProperty("--media-x",position[0].toFixed(2)+"px");
      tile.style.setProperty("--media-y",position[1].toFixed(2)+"px");
      tile.style.setProperty("--media-scale",(1+position[2]/100).toFixed(4));
      tile.style.setProperty("--media-pitch",position[3].toFixed(2)+"deg");
      tile.style.setProperty("--media-yaw",position[4].toFixed(2)+"deg");
      if(unsettled) moving=true;
      else if(tile!==hovered) tracks.delete(tile);
    }
    if(moving) frame=requestAnimationFrame(tick);
    else previous=0;
  }
  function schedule(){if(!frame) frame=requestAnimationFrame(tick);}
  grid.addEventListener("pointermove",event=>{
    if(event.pointerType==="mouse" && active()){input=event;schedule();}
  },{passive:true});
  grid.addEventListener("pointerleave",()=>{hovered=input=null;schedule();});
  grid.addEventListener("pointerout",event=>{
    const tile=event.target.closest(".atlas-card");
    if(tile===hovered && !tile?.contains(event.relatedTarget)){hovered=input=null;schedule();}
  });
  // A wheel gesture can move a tile away even while the pointer is stationary.
  addEventListener("scroll",()=>{if(hovered && !hovered.matches(":hover")){hovered=input=null;schedule();}},{passive:true});
  reducedMotion.addEventListener("change",reset);
  finePointer.addEventListener("change",reset);
  document.addEventListener("visibilitychange",reset);
  new MutationObserver(reset).observe(grid,{childList:true});
}
