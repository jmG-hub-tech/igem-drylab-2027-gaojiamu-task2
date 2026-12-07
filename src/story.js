const plateCaptions=["桶状骨架","发色团与苏氨酸","最近重原子对"];
let storyChapter=0;
function refreshStoryCaption() {
  document.getElementById("plate-caption").textContent=t(plateCaptions[storyChapter]);
}

function installCoverMotion() {
  const stage=get("cover-turn"), button=get("cover-motion"), still=stage.previousElementSibling;
  let cover, visible=false, paused=false, animation=0, last=0;
  const size=new ResizeObserver(()=>{
    if(cover && stage.clientWidth && stage.clientHeight) {cover.resize();cover.render();}
  });
  function step(now) {
    if(last && now-last>=24) {
      cover.rotate(Math.min(now-last,80)*.013,"vy");
      last=now;
    } else if(!last) last=now;
    animation=requestAnimationFrame(step);
  }
  function update() {
    cancelAnimationFrame(animation);
    last=0;
    if(reducedMotion.matches) {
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
        cover.zoom(1.19);
        cover.setView([...cover.getView().slice(0,4),...gfp.rotation]);
        cover.render();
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
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update();});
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
  let sheet=-1;
  const notes=[...story.querySelectorAll(".story-notes article")];
  const meter=story.querySelector(".plate-meter i");
  const compact=matchMedia("(max-width: 740px)");
  let frame=-1, pending=0, visible=false;
  function update() {
    pending=0;
    if(!visible || get("atlas").hidden) return;
    const centers=notes.map(note=>{
      const box=note.getBoundingClientRect();
      return box.top+box.height/2;
    });
    const focus=window.innerHeight*(compact.matches ? .72 : .52);
    const segment=focus<centers[1] ? 0 : 1;
    const progress=Math.max(0,Math.min(1,(focus-centers[segment])/(centers[segment+1]-centers[segment])));
    const position=segment+progress;
    const chapter=Math.round(position);
    if(chapter!==storyChapter || frame===-1) {
      storyChapter=chapter;
      notes.forEach((note,i)=>note.classList.toggle("current",i===chapter));
      refreshStoryCaption();
    }
    const next=reducedMotion.matches ? chapter*15 : Math.round(position*15);
    if(next!==frame){
      frame=next;
      const page=Math.floor(frame/9), tile=frame%9;
      if(page!==sheet) {
        sheet=page;
        film.style.backgroundImage="url("+media.sheets[sheet]+")";
      }
      film.dataset.frame=frame;
      film.style.backgroundPosition=(tile%3)*50+"% "+Math.floor(tile/3)*50+"%";
      labels.toggleAttribute("hidden",frame<25);
      if(frame>=25) marks.forEach((mark,i)=>{
        const [x,y]=media.points[frame][i];
        const side=i===0 ? -1 : 1;
        const labelX=x+side*(i===0 ? 32 : 22),labelY=y+side*42;
        mark.querySelector("path").setAttribute("d",`M${x},${y} L${labelX},${labelY+5}`);
        const name=mark.querySelector("text");
        name.setAttribute("x",labelX+side*5);
        name.setAttribute("y",labelY+8);
      });
      meter.style.transform="scaleX("+((frame+1)/31)+")";
    }
  }
  function schedule(){if(visible && !pending) pending=requestAnimationFrame(update);}
  const resize=new ResizeObserver(schedule);
  resize.observe(story);
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    schedule();
  });
  observer.observe(story);
  reducedMotion.addEventListener("change",schedule);
  addEventListener("scroll",schedule,{passive:true});
  addEventListener("resize",schedule);
  refreshStoryCaption();
  for(const [button,target] of [["story-start","story-title"],["browse-models","collection-title"]]) get(button).onclick=()=>{
    const heading=get(target);
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:"start",behavior:reducedMotion.matches ? "instant" : "smooth"});
  };
  get("story-measure").onclick=()=>{
    const row=data.structures["1EMA"].contacts.find(r=>r.residueAtom.number===203 && r.residueAtom.chain==="A");
    const pair=[row.residueAtom.serial,row.targetAtom.serial].join(",");
    navigate(false);
    loadStructure("1EMA",{params:new URLSearchParams({pair})});
    get("structure-title").focus();
  };
  const revealOnce=new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){
      revealOnce.unobserve(entry.target);
      if(!reducedMotion.matches) entry.target.animate(
        [{opacity:.35,transform:"translateY(12px)"},{opacity:1,transform:"translateY(0)"}],
        {duration:480,easing:"cubic-bezier(.2,.75,.3,1)"}
      );
    }
  },{threshold:.12});
  for(const el of document.querySelectorAll(".study-intro,.study-figure,.study-data,.story-heading,.story-notes article,.collection-heading,#cards")) revealOnce.observe(el);
}
