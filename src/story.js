const plateCaptions=["桶状骨架","发色团与苏氨酸","最近重原子对"];
let storyChapter=0;
function refreshStoryCaption() {
  document.getElementById("plate-caption").textContent=t(plateCaptions[storyChapter]);
}

function installStory() {
  const story=get("field-story"), film=story.querySelector(".story-film");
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
      // The contact sheet is six columns wide. CSS percentages refer to the spare image width.
      film.style.backgroundPosition=(frame%6)*20+"% "+Math.floor(frame/6)*20+"%";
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
