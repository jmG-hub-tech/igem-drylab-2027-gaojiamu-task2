const plateCaptions=["桶状骨架","发色团与苏氨酸","最近重原子对"];
let storyChapter=0;
function refreshStoryCaption() {
  document.getElementById("plate-caption").textContent=t(plateCaptions[storyChapter]);
}

function installCoverMotion() {
  const stage=get("cover-turn"), button=get("cover-motion"), still=stage.previousElementSibling;
  let cover, base, visible=false, paused=false, animation=0, last=0, time=0, arrival=-motionSettings.coverArrivalDelayMs, appliedDolly=0;
  let targetX=0,targetY=0,x=0,y=0;
  const figure=stage.closest(".study-figure");
  let magnification=1;
  function fitCover() {
    if(!cover || !stage.clientWidth || !stage.clientHeight) return;
    cover.resize();
    const next=stage.clientWidth<185 ? 1.65 : 1.19;
    if(next!==magnification) cover.zoom(next/magnification);
    magnification=next;
    base=cover.getView().slice(0,4);
    // Remove the current dolly offset so resizes never accumulate a zoom change.
    base[3]-=appliedDolly;
    cover.render();
  }
  const size=new ResizeObserver(fitCover);
  const compactCover=matchMedia("(max-width: 740px), (pointer:coarse)");
  const orbit=2*Math.PI/motionSettings.orbitSeconds;
  const lowPower=compactCover.matches && (navigator.deviceMemory<=2 || navigator.hardwareConcurrency<=4);
  function dolly(elapsed) {
    const progress=Math.max(0,Math.min(1,arrival/motionSettings.coverArrivalMs));
    const approach=-motionSettings.coverTravel*(1-progress)**3;
    return approach+motionSettings.dollyDepth*(1-Math.cos(elapsed*orbit));
  }
  function step(now) {
    if(last && compactCover.matches && now-last<motionSettings.mobileFrameMs) {
      animation=requestAnimationFrame(step);
      return;
    }
    const dt=last ? Math.min((now-last)/1000,.065) : 0;
    last=now;
    arrival+=dt*1000;
    if(arrival>motionSettings.coverArrivalMs) time+=dt;
    if(pointer) {
      const box=figure.getBoundingClientRect();
      targetX=Math.max(-1,Math.min(1,2*(pointer[0]-box.left)/box.width-1));
      targetY=Math.max(-1,Math.min(1,2*(pointer[1]-box.top)/box.height-1));
      pointer=null;
    }
    const easing=1-Math.exp(-dt*5);
    x+=(targetX-x)*easing;
    y+=(targetY-y)*easing;
    const phase=time*orbit;
    // Compose yaw, pitch and a small bank from the original camera pose.
    const yaw=(motionSettings.coverSweep*Math.sin(phase)+x*motionSettings.pointerYaw)/2;
    const pitch=(.14*Math.sin(phase*2)-y*.13)/2;
    const bank=.028*(1-Math.cos(phase));
    const q=new $3Dmol.Quaternion(0,Math.sin(yaw),0,Math.cos(yaw))
      .multiply(new $3Dmol.Quaternion(Math.sin(pitch),0,0,Math.cos(pitch)))
      .multiply(new $3Dmol.Quaternion(0,0,Math.sin(bank),Math.cos(bank)))
      .multiply(homeRotation).normalize();
    cover.setView([base[0],base[1],base[2],base[3]+(appliedDolly=dolly(time)),q.x,q.y,q.z,q.w]);
    animation=requestAnimationFrame(step);
  }
  let homeRotation;
  let pointer=null;
  figure.addEventListener("pointermove",event=>{
    if(event.pointerType==="mouse") pointer=[event.clientX,event.clientY];
  },{passive:true});
  figure.addEventListener("pointerleave",()=>{pointer=null;targetX=targetY=0;});
  function update() {
    cancelAnimationFrame(animation);
    last=0;
    if(reducedMotion.matches || lowPower) {
      stage.hidden=button.hidden=true;
      still.style.visibility="";
      return;
    }
    if(!visible || document.hidden) return;
    if(!cover) {
      try {
        stage.hidden=false;
        cover=$3Dmol.createViewer(stage,{backgroundAlpha:0,antialias:true,orthographic:true,nomouse:true});
        const gfp=data.structures["1EMA"];
        cover.addModel(gfp.pdb,"pdb");
        cover.setStyle({not:gfp.target},{cartoon:{color:0x95c7ff,thickness:.39,opacity:1}});
        cover.setStyle(gfp.target,{stick:{radius:.18,color:0xffba57},sphere:{scale:.26,color:0xffba57}});
        cover.zoomTo();
        homeRotation=new $3Dmol.Quaternion(...gfp.rotation);
        cover.setView([...cover.getView().slice(0,4),...gfp.rotation]);
        fitCover();
        cover.setView([...base.slice(0,3),base[3]+(appliedDolly=dolly(0)),...gfp.rotation]);
      } catch {
        stage.hidden=true;
        observer.disconnect();
        return;
      }
      size.observe(stage);
    }
    stage.hidden=button.hidden=false;
    still.style.visibility="hidden";
    if(!paused) animation=requestAnimationFrame(step);
  }
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    stage.closest(".study").classList.toggle("in-view",visible);
    update();
  });
  observer.observe(still.parentElement);
  stage.addEventListener("webglcontextlost",()=>{
    cancelAnimationFrame(animation);
    observer.disconnect();
    visible=false;
    stage.hidden=button.hidden=true;
    still.style.visibility="";
  },true);
  reducedMotion.addEventListener("change",update);
  document.addEventListener("visibilitychange",update);
  button.onclick=()=>{
    paused=!paused;
    button.textContent=paused ? "▶" : "Ⅱ";
    stage.closest(".study").classList.toggle("motion-paused",paused);
    const action=paused ? "继续旋转" : "暂停旋转";
    button.setAttribute("aria-label",t(action));button.title=t(action);
    update();
  };
  document.getElementById("language").addEventListener("click",()=>{
    const action=paused ? "继续旋转" : "暂停旋转";
    button.setAttribute("aria-label",t(action));button.title=t(action);
  });
}

function installStory() {
  installCoverMotion();
  const story=get("field-story"), film=story.querySelector(".story-film");
  const media=JSON.parse(get("story-media").textContent);
  const labels=film.querySelector("svg");
  const marks=[...labels.children];
  const canvas=film.querySelector("canvas");
  const ctx=canvas.getContext("2d",{alpha:false});
  const sheets=new Map();
  const lastFrame=media.points.length-1;
  const stepCount=lastFrame/2;
  function loadSheet(index) {
    if(sheets.has(index)) return sheets.get(index);
    const image=new Image();
    const decoded=new Promise(resolve=>{
      image.onload=()=>resolve(image);
      image.onerror=()=>resolve(null);
    });
    image.src=media.sheets[index];
    sheets.set(index,decoded);
    return decoded;
  }
  let requested=-1;
  function paint(index) {
    if(requested===index) return;
    requested=index;
    const sheet=Math.floor(index/9),tile=index%9;
    loadSheet(sheet).then(image=>{
      // Retain the last sharp frame while another sheet is decoding.
      if(!image || index!==requested) return;
      const {width,height}=canvas;
      ctx.drawImage(image,(tile%3)*width,Math.floor(tile/3)*height,width,height,0,0,width,height);
      film.dataset.frame=index;
      const showLabels=index>=Math.ceil(lastFrame*.75);
      labels.toggleAttribute("hidden",!showLabels);
      if(showLabels) marks.forEach((mark,i)=>{
        const [x,y]=media.points[index][i];
        const side=i===0 ? -1 : 1;
        const labelX=x+side*(i===0 ? 32 : 22),labelY=y+side*42;
        mark.querySelector("path").setAttribute("d",`M${x},${y} L${labelX},${labelY+5}`);
        const name=mark.querySelector("text");
        name.setAttribute("x",labelX+side*5);
        name.setAttribute("y",labelY+8);
      });
    });
    // Keep only the active sheet and its neighbors in the application cache.
    for(const index of sheets.keys()) if(Math.abs(index-sheet)>1) sheets.delete(index);
    for(const neighbor of [sheet-1,sheet+1]){
      if(neighbor>=0 && neighbor<media.sheets.length) loadSheet(neighbor);
    }
  }
  const notes=[...story.querySelectorAll(".story-notes article")];
  const meter=story.querySelector(".plate-meter i");
  const compact=matchMedia("(max-width: 740px)");
  let frame=-1, pending=0, visible=false;
  let centers=null;
  function update() {
    pending=0;
    if(!visible || get("atlas").hidden) return;
    const top=story.getBoundingClientRect().top;
    centers ??=notes.map(note=>{
      const box=note.getBoundingClientRect();
      return box.top-top+box.height/2;
    });
    const focus=window.innerHeight*(compact.matches ? .72 : .52)-top;
    const segment=focus<centers[1] ? 0 : 1;
    const progress=Math.max(0,Math.min(1,(focus-centers[segment])/(centers[segment+1]-centers[segment])));
    const position=segment+progress;
    const chapter=Math.round(position);
    if(chapter!==storyChapter || frame===-1) {
      storyChapter=chapter;
      notes.forEach((note,i)=>note.classList.toggle("current",i===chapter));
      refreshStoryCaption();
    }
    const phase=reducedMotion.matches ? chapter*stepCount
      : Math.min(lastFrame,stepCount*(segment===0 ? progress : 1+progress/.84));
    frame=Math.round(phase);
    paint(frame);
    meter.style.transform="scaleX("+((phase+1)/(lastFrame+1))+")";
  }
  function schedule(){if(visible && !pending) pending=requestAnimationFrame(update);}
  function refreshLayout(){centers=null;schedule();}
  const resize=new ResizeObserver(refreshLayout);
  resize.observe(story);
  notes.forEach(note=>resize.observe(note));
  let preloaded=false;
  const prepareFrames=new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting || preloaded) return;
    preloaded=true;
    loadSheet(0);
    prepareFrames.disconnect();
  },{rootMargin:"180px"});
  prepareFrames.observe(story);
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    centers=null;
    schedule();
  });
  observer.observe(story);
  reducedMotion.addEventListener("change",schedule);
  addEventListener("scroll",schedule,{passive:true});
  addEventListener("resize",refreshLayout);
  refreshStoryCaption();
  for(const [button,target] of [["story-start","story-title"],["browse-models","collection-title"]]) get(button).onclick=()=>{
    const heading=get(target);
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:"start",behavior:reducedMotion.matches ? "instant" : "smooth"});
  };
  get("story-measure").onclick=()=>{
    const row=data.structures["1EMA"].contacts.find(r=>r.residueAtom.number===203 && r.residueAtom.chain==="A");
    const pair=[row.residueAtom.serial,row.targetAtom.serial].join(",");
    exploreStructure("1EMA",{params:new URLSearchParams({pair})},true);
  };
}
