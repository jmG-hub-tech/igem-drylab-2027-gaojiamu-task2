const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
let cameraFrame=0;
function stopCamera() {
  cancelAnimationFrame(cameraFrame);
  cameraFrame=0;
}

function animateView(from,to) {
  stopCamera();
  if(reducedMotion.matches || from.every((v,i)=>Math.abs(v-to[i])<1e-9)) {
    viewer.setView(to);
    return;
  }
  // q and -q describe the same orientation. Choose the shorter rotation.
  const dot=from.slice(4).reduce((sum,v,i)=>sum+v*to[i+4],0);
  const sign=dot<0 ? -1 : 1;
  const start=performance.now();
  viewer.setView(from);
  function step(now) {
    const t=Math.min(1,Math.max(0,(now-start)/300));
    if(t===1 || reducedMotion.matches) { cameraFrame=0;viewer.setView(to);return; }
    const ease=t<.5 ? 4*t*t*t : 1-Math.pow(2-2*t,3)/2;
    const view=from.map((v,i)=>v+(to[i]*(i<4 ? 1 : sign)-v)*ease);
    const norm=Math.hypot(...view.slice(4));
    for(let i=4;i<8;i++) view[i]/=norm;
    viewer.setView(view);
    cameraFrame=requestAnimationFrame(step);
  }
  cameraFrame=requestAnimationFrame(step);
}

function reveal(el) {
  for(const anim of el.getAnimations()) anim.cancel();
  if(!reducedMotion.matches) el.animate([{opacity:.4},{opacity:1}],{duration:150,easing:"ease-out"});
}

let applyingAddress=false;
const residueId=a=>a.chain+"."+a.number+a.insertion;
function syncAddress(method="replace") {
  if(applyingAddress || !code) return;
  const params=new URLSearchParams();
  if(get("whole").getAttribute("aria-pressed")==="true") params.set("view","whole");
  if(selection) params.set("res",residueId(selection.residueAtom));
  if(get("surface").checked) params.set("surface","1");
  const hash="#"+code+(params.size ? "?"+params : "");
  if(location.hash===hash) return;
  try {history[method+"State"](null,"",hash);}
  catch {if(method==="push") location.hash=hash;else location.replace(hash);}
}

function openAddress() {
  const [slug,query]=location.hash.slice(1).split("?");
  const id=Object.hasOwn(data.structures,slug.toUpperCase()) ? slug.toUpperCase() : "1M17";
  const params=new URLSearchParams(query);
  if(get("lab").hidden) navigate(false);
  loadStructure(id,{view:params.get("view"),residue:params.get("res"),surface:params.get("surface")==="1",historyMode:"replace"});
}

let hoverAtom=null, hoverButton=null;
function clearHover() {
  hoverAtom=null;
  hoverButton?.classList.remove("model-hover");
  hoverButton=null;
  get("hover-probe").hidden=true;
  get("molecule").classList.remove("over-atom");
}
function showHover(atom) {
  clearHover();
  const box=get("molecule");
  if(!box.matches(":hover") || box.matches(":active") || cameraFrame || atomMap?.get(atom.serial)!==atom) return;
  hoverAtom=atom;
  if(!measuring) {
    const row=contacts.find(r=>r.residueAtom.chain===atom.chain && r.residueAtom.number===atom.resi);
    hoverButton=buttons.get(row);
    hoverButton?.classList.add("model-hover");
  }
  const probe=get("hover-probe");
  probe.firstElementChild.textContent=measuring ? describeAtom(atom) : atom.chain+" "+atom.resn+" "+atom.resi+atom.icode.trim();
  probe.hidden=false;
  box.classList.add("over-atom");
  positionHover();
}
function positionHover() {
  if(!hoverAtom) return;
  const box=get("molecule").getBoundingClientRect(),point=viewer.modelToScreen(hoverAtom);
  const x=point.x-box.left-scrollX,y=point.y-box.top-scrollY;
  if(x<0 || y<0 || x>box.width || y>box.height) {clearHover();return;}
  const probe=get("hover-probe");
  probe.style.left=x+"px";probe.style.top=y+"px";
  probe.classList.toggle("flip",x>box.width-150);
  probe.classList.toggle("below",y<32);
}

let guideStep=-1,guideTarget=null;
const guideKey="binding-atlas.guide.v1";
function guideSeen() {try{return localStorage.getItem(guideKey)==="seen";}catch{return false;}}
function closeGuide(focus=false) {
  if(guideStep<0) return;
  guideTarget?.classList.remove("guide-target");
  guideTarget=null;guideStep=-1;get("guide").hidden=true;
  try{localStorage.setItem(guideKey,"seen");}catch{}
  if(focus) get("guide-open").focus({preventScroll:true});
}
function placeGuide() {
  if(!guideTarget) return;
  const card=get("guide"),r=guideTarget.getBoundingClientRect(),pad=10;
  const height=card.offsetHeight;
  const below=r.bottom+10;
  const top=below+height<innerHeight-pad ? below : r.top-height-10;
  card.style.top=Math.max(pad,Math.min(innerHeight-height-pad,top))+"px";
  card.style.left=Math.max(pad,Math.min(innerWidth-card.offsetWidth-pad,r.left))+"px";
}
function showGuide(step=0) {
  if(get("lab").hidden) navigate(false);
  const example={ "1M17":["A.769","找到药物"], "1EMA":["A.203","找到发色团"], "1BRS":["D.39","找到双链接触面"] }[code];
  const row=contacts.find(r=>residueId(r.residueAtom)===example[0]);
  const button=buttons.get(row),a=row.residueAtom,b=row.targetAtom;
  const steps=[
    [get("pocket"),example[1],"点「"+config.focus+"」定位 "+config.guestLabel+"。切换到全结构，看看它位于哪里。"],
    [button,"检查一条距离","点「"+a.chain+" · "+title(a)+"」，沿虚线查看最近原子对，读数为 "+distanceText(row)+"。"],
    [get("pick-mode"),"亲手复测","进入测距后，分别选 "+a.chain+" "+title(a)+" "+a.atom+" 和 "+b.chain+" "+title(b)+" "+b.atom+"，再与刚才的距离比较。"]
  ];
  guideTarget?.classList.remove("guide-target");
  guideStep=step;
  const [target,heading,copy]=steps[step];
  if(step===1 && button.hidden) {
    get("search").value="";get("chain-filter").value="";get("search").dispatchEvent(new Event("input"));
  }
  guideTarget=target;target.classList.add("guide-target");
  get("guide-count").textContent=(step+1)+" / 3";
  get("guide-title").textContent=heading;get("guide-copy").textContent=copy;
  get("guide-next").textContent=step===2 ? "开始复测" : "下一步";
  get("guide").hidden=false;
  target.scrollIntoView({block:"nearest",inline:"nearest"});
  placeGuide();get("guide-next").focus({preventScroll:true});
}

function installInteractions() {
  viewer.setHoverDuration(90);
  const molecule=get("molecule");
  molecule.addEventListener("pointerleave",clearHover);
  molecule.addEventListener("pointerdown",()=>{stopCamera();clearHover();},{capture:true});
  window.addEventListener("hashchange",()=>{closeGuide();openAddress();});
  window.addEventListener("scroll",placeGuide,true);
  window.addEventListener("resize",placeGuide);
  get("guide-open").onclick=()=>showGuide();
  get("guide-skip").onclick=()=>closeGuide(true);
  get("guide-next").onclick=()=>{
    if(guideStep<2) {showGuide(guideStep+1);return;}
    closeGuide();
    if(!measuring) get("pick-mode").click();
    get("res-0").focus();
  };
  const structures=["1M17","1EMA","1BRS"];
  const keys={r:"reset",l:"labels",s:"surface",m:"pick-mode"};
  document.addEventListener("keydown",event=>{
    if(event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if(get("shortcut-help").matches(":popover-open")) return;
    if(event.key==="Escape") {
      if(guideStep>=0) closeGuide(true);
      else if(measuring && !get("lab").hidden) get("pick-mode").click();
      else return;
    } else {
      if(event.target.closest("input:not([type=checkbox]),textarea,select,[contenteditable=true]")) return;
      const key=event.key.toLowerCase(),id=structures[Number(key)-1];
      if(id) {navigate(false);loadStructure(id);}
      else if(Object.hasOwn(keys,key) && !get("lab").hidden) {closeGuide();get(keys[key]).click();}
      else return;
    }
    event.preventDefault();
  });
}
