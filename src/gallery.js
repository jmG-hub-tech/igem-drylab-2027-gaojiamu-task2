// Native scrolling and snap points are shared by touch, mouse drag and buttons.
function installGallery() {
  const lane=get("cards"), previous=get("gallery-prev"), next=get("gallery-next");
  const indexLabel=get("gallery-position"), progress=get("gallery-progress");
  const dragThreshold=8, inertiaMs=155;
  let cards=[], stops=[], paintFrame=0, active=0, pending=null, settleTimer, drag=null, suppressClickUntil=0;
  let wheelDistance=0,lastWheel=0;
  function go(index) {
    if(!stops.length) return;
    const target=Math.max(0,Math.min(stops.length-1,index));
    pending=target;
    clearTimeout(settleTimer);
    settleTimer=setTimeout(()=>pending=null,500);
    lane.scrollTo({left:stops[target],behavior:reducedMotion.matches ? "instant" : "smooth"});
  }
  function closest(value) {
    return stops.reduce((best,offset,i)=>Math.abs(offset-value)<Math.abs(stops[best]-value) ? i : best,0);
  }
  function paint() {
    paintFrame=0;
    if(!stops.length || !lane.clientWidth) return;
    active=closest(lane.scrollLeft);
    const last=stops.at(-1);
    const ratio=last ? Math.max(0,Math.min(1,lane.scrollLeft/last)) : 0;
    progress.style.transform="scaleX("+((1+ratio*(stops.length-1))/stops.length)+")";
    const display=String(active+1).padStart(2,"0")+" / "+String(stops.length).padStart(2,"0");
    if(indexLabel.textContent!==display) indexLabel.textContent=display;
    previous.setAttribute("aria-disabled",String(active===0));
    next.setAttribute("aria-disabled",String(active===stops.length-1));
    cards.forEach((card,i)=>{
      if(card.classList.toggle("gallery-current",i===active)) card.setAttribute("aria-current","true");
      else card.removeAttribute("aria-current");
    });
  }
  function schedule() {
    if(!paintFrame) paintFrame=requestAnimationFrame(paint);
  }
  function measure() {
    if(!lane.clientWidth) return;
    cards=[...lane.querySelectorAll(".atlas-card")];
    const start=cards[0]?.offsetLeft ?? 0;
    const limit=lane.scrollWidth-lane.clientWidth;
    stops=cards.map(card=>Math.min(limit,card.offsetLeft-start));
    schedule();
  }
  new ResizeObserver(measure).observe(lane);
  new MutationObserver(measure).observe(lane,{childList:true});
  lane.addEventListener("scroll",schedule,{passive:true});
  function step(direction) {
    go((pending ?? active)+direction);
  }
  previous.onclick=()=>step(-1);
  next.onclick=()=>step(1);
  lane.addEventListener("keydown",event=>{
    const index=pending ?? active;
    const target={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:cards.length-1}[event.key];
    if(target===undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();event.stopPropagation();
    go(target);
  });
  lane.addEventListener("wheel",event=>{
    if(!event.shiftKey || event.ctrlKey || Math.abs(event.deltaX)>Math.abs(event.deltaY)) return;
    const direction=Math.sign(event.deltaY), index=pending ?? active;
    if(!direction || (direction<0 && index===0) || (direction>0 && index===stops.length-1)) return;
    const now=performance.now();
    if(now-lastWheel>160 || Math.sign(wheelDistance)!==direction) wheelDistance=0;
    lastWheel=now;
    const unit=event.deltaMode===1 ? 15 : event.deltaMode===2 ? lane.clientWidth : 1;
    wheelDistance+=event.deltaY*unit;
    if(Math.abs(wheelDistance)>=75) {wheelDistance=0;step(direction);}
    event.preventDefault();
  },{passive:false});
  lane.addEventListener("pointerdown",event=>{
    if(event.pointerType!=="mouse" || event.button!==0 || !event.target.closest(".atlas-card")) return;
    pending=null;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,start:lane.scrollLeft,last:lane.scrollLeft,
      time:performance.now(),velocity:0,started:false};
  });
  lane.addEventListener("dragstart",event=>event.preventDefault());
  lane.addEventListener("pointermove",event=>{
    if(!drag || drag.id!==event.pointerId) return;
    const dx=event.clientX-drag.x;
    if(!drag.started) {
      const dy=event.clientY-drag.y;
      if(Math.abs(dx)<dragThreshold || Math.abs(dx)<=Math.abs(dy)) return;
      drag.started=true;
      lane.classList.add("gallery-dragging");
      lane.setPointerCapture(event.pointerId);
    }
    const now=performance.now();
    lane.scrollLeft=drag.start-dx;
    const dt=Math.max(12,now-drag.time);
    drag.velocity=.35*drag.velocity+.65*(lane.scrollLeft-drag.last)/dt;
    drag.last=lane.scrollLeft;
    drag.time=now;
    event.preventDefault();
  },{passive:false});
  function end(event) {
    if(!drag || drag.id!==event.pointerId) return;
    const {started,velocity,time}=drag;
    drag=null;
    if(!started) return;
    const from=lane.scrollLeft;
    const decayed=performance.now()-time<100 ? Math.max(-1.65,Math.min(1.65,velocity)) : 0;
    const momentum=event.type==="pointerup" && !reducedMotion.matches ? decayed*inertiaMs : 0;
    const target=closest(from+momentum);
    suppressClickUntil=performance.now()+300;
    lane.classList.remove("gallery-dragging");
    go(target);
  }
  for(const name of ["pointerup","pointercancel","lostpointercapture"]) addEventListener(name,end);
  lane.addEventListener("click",event=>{
    if(event.detail>0 && performance.now()<suppressClickUntil){event.preventDefault();event.stopPropagation();}
  },true);
  measure();
}
