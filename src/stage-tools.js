// Keep presentation controls independent of molecular selections.
let stageFullscreenFallback=false;
const fullscreenInert=[];
let stageRotationFrame=0;
let stageRotationOn=false;

function stageIsFullscreen() {
  return stageFullscreenFallback || document.fullscreenElement===get("molecule").parentElement;
}

function refreshStageTools() {
  const controls=[
    ["stage-fullscreen",stageIsFullscreen(),"全屏","退出全屏"],
    ["stage-rotation",stageRotationOn,"自动旋转","停止旋转"]
  ];
  for(const [id,on,start,stop] of controls) {
    const button=get(id);
    const label=t(on ? stop : start);
    button.setAttribute("aria-pressed",String(on));
    button.setAttribute("aria-label",label);
    button.title=label;
  }
}

function exitStageFullscreen() {
  if(stageFullscreenFallback) {
    stageFullscreenFallback=false;
    get("molecule").parentElement.classList.remove("stage-fullscreen");
    document.body.classList.remove("stage-expanded");
    for(const sibling of fullscreenInert.splice(0)) sibling.inert=false;
    refreshStageTools();
  } else if(stageIsFullscreen()) {
    document.exitFullscreen().catch(()=>{});
  }
}

function stopStageRotation(save=true) {
  if(!stageRotationOn) return;
  stageRotationOn=false;
  cancelAnimationFrame(stageRotationFrame);
  stageRotationFrame=0;
  refreshStageTools();
  if(save) syncAddress();
}

function installStageTools() {
  const molecule=get("molecule");
  const stage=molecule.parentElement;
  let visible=false,lastTime=0,fullscreenPending=false;
  function frame(now) {
    stageRotationFrame=0;
    if(!stageRotationOn || !visible || document.hidden || get("lab").hidden) {
      lastTime=0;
      return;
    }
    // Use elapsed time so 60 Hz and 120 Hz screens rotate at the same speed.
    if(lastTime) viewer.rotate(12*Math.min(50,now-lastTime)/1000,"vy");
    lastTime=now;
    stageRotationFrame=requestAnimationFrame(frame);
  }
  function resume() {
    if(stageRotationOn && !stageRotationFrame) stageRotationFrame=requestAnimationFrame(frame);
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    resume();
  },{threshold:0}).observe(stage);
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){cancelAnimationFrame(stageRotationFrame);stageRotationFrame=0;lastTime=0;}
    else resume();
  });
  get("stage-rotation").onclick=()=>{
    if(stageRotationOn){stopStageRotation();return;}
    if(measuring) return;
    stopCamera();clearTimeout(addressTimer);
    stageRotationOn=true;lastTime=0;
    refreshStageTools();resume();
  };
  molecule.addEventListener("pointerdown",()=>stopStageRotation(),{capture:true,passive:true});
  get("stage-fullscreen").onclick=async ()=>{
    if(stageIsFullscreen()){exitStageFullscreen();return;}
    if(fullscreenPending) return;
    fullscreenPending=true;
    closeGuide();
    try {
      if(document.fullscreenEnabled && stage.requestFullscreen) {
        await stage.requestFullscreen();
        refreshStageTools();
        if(get("lab").hidden) exitStageFullscreen();
        return;
      }
    } catch {
      // A denied fullscreen request can still use the browser viewport.
    } finally {
      fullscreenPending=false;
    }
    if(get("lab").hidden) return;
    stageFullscreenFallback=true;
    stage.classList.add("stage-fullscreen");
    document.body.classList.add("stage-expanded");
    // Keep keyboard focus in the expanded viewport, just as in native fullscreen.
    for(let branch=stage;branch!==document.body;branch=branch.parentElement) {
      for(const sibling of branch.parentElement.children) {
        if(sibling===branch || sibling.inert) continue;
        sibling.inert=true;
        fullscreenInert.push(sibling);
      }
    }
    refreshStageTools();
  };
  document.addEventListener("fullscreenchange",refreshStageTools);
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape" && stageFullscreenFallback) {
      event.preventDefault();
      event.stopImmediatePropagation();
      exitStageFullscreen();
      get("stage-fullscreen").focus({preventScroll:true});
    }
  },true);
  refreshStageTools();
}

