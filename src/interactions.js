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

let applyingAddress=false,presetPose="",addressTimer=0;
function encodeCamera() {
  const {near,far}=viewer.getSlab();
  return [...viewer.getView(),near,far].map(v=>Number(v.toFixed(8))).join(",");
}
function decodeCamera(raw) {
  if(!raw || raw.length>240) return null;
  const fields=raw.split(",");
  if(fields.length!==10 || fields.some(s=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s))) return null;
  const values=fields.map(Number);
  const norm=Math.hypot(...values.slice(4,8));
  if(values.some(n=>!Number.isFinite(n) || Math.abs(n)>1e7) ||
     Math.abs(norm-1)>1e-5 || values[3]>=150 || values[8]>=values[9]) return null;
  return values;
}
function viewChanged() {
  projectAnnotation();
  clearTimeout(addressTimer);
  if(!applyingAddress && !cameraFrame && !stageRotationOn && config && !get("lab").hidden) {
    // A delayed camera write must not replace the URL selected by browser Back.
    const address=location.hash;
    addressTimer=setTimeout(()=>{if(location.hash===address) syncAddress();},120);
  }
}
const residueId=a=>a.chain+"."+a.number+a.insertion;
function syncAddress(method="replace") {
  if(applyingAddress || !code || get("lab").hidden) return;
  const params=new URLSearchParams();
  if(get("whole").getAttribute("aria-pressed")==="true") params.set("view","whole");
  if(selection) params.set("res",residueId(selection.residueAtom));
  if(get("surface").checked) params.set("surface","1");
  if(!cameraFrame) {
    const pose=encodeCamera();
    if(pose!==presetPose) params.set("cam",pose);
  }
  if(highlighted && !selection && !get("labels").checked) params.set("highlight","1");
  if(get("labels").checked) params.set("labels","1");
  if(get("host-style").value!==config.styles[0]) params.set("host",get("host-style").value);
  if(get("guest-style").value!==config.styles[1]) params.set("guest",get("guest-style").value);
  if(get("palette").value!=="classic") params.set("palette",get("palette").value);
  if(get("chain-filter").value) params.set("chain",get("chain-filter").value);
  if(get("search").value) params.set("q",get("search").value);
  if(measuring) params.set("pair",endpoints.map(a=>a?.serial ?? "").join(","));
  const hash="#"+code+(params.size ? "?"+params : "");
  if(location.hash===hash) return;
  get("scene-fragment").hidden=true;
  try {history[method+"State"](null,"",hash);}
  catch {if(method==="push") location.hash=hash;else location.replace(hash);}
}

function openAddress() {
  if(!location.hash || location.hash==="#atlas") {changeScene(true);return;}
  const [slug,query]=location.hash.slice(1).split("?");
  const id=Object.hasOwn(data.structures,slug.toUpperCase()) ? slug.toUpperCase() : "1M17";
  const params=new URLSearchParams(query);
  exploreStructure(id,{view:params.get("view"),residue:params.get("res"),surface:params.get("surface")==="1",params,historyMode:"replace"});
}

function restoreLayers(params) {
  for(const [id,key] of [["host-style","host"],["guest-style","guest"],["palette","palette"],["chain-filter","chain"]]) {
    const select=get(id),value=params.get(key);
    if([...select.options].some(o=>!o.disabled && o.value===value) && !select.hidden) select.value=value;
  }
  get("search").value=params.get("q") || "";
  get("labels").checked=params.get("labels")==="1";
  highlighted=get("labels").checked || params.get("highlight")==="1";
}
function restoreMeasurement(raw) {
  if(raw===null || !/^\d*,\d*$/.test(raw)) return;
  const atoms=raw.split(",").map(id=>id==="" ? null : atomMap.get(Number(id)));
  if(atoms.includes(undefined) || (atoms[0] && atoms[0]===atoms[1])) return;
  setMeasurement(atoms);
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
  const probe=get("hover-probe"),label=probe.firstElementChild;
  label.textContent=describeAtom(atom);
  if(!measuring) {
    const row=contactForAtom(atom);
    if(!row) {clearHover();return;}
    const a=row.residueAtom,b=row.targetAtom;
    const target=code==="1BRS" ? b.chain+" "+title(b) : b.name;
    label.textContent=a.chain+" "+title(a)+" → "+target+" · "+t("最近 {distance}",{distance:distanceText(row)});
    hoverButton=buttons.get(row);
    hoverButton?.classList.add("model-hover");
  }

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
  const label=probe.firstElementChild;
  const width=label.offsetWidth;
  label.style.left=(Math.max(4-x,Math.min(box.width-width-x-4,x+width+16<=box.width ? 12 : -width-10))+5)+"px";
  probe.classList.toggle("below",y<32);
}

let guideStep=-1,guideTarget=null,guideFrame=0,guideArrival=null;
const guideSteps=[
  ["stage-tools", "切换视角", "点「{focus}」定位目标，点「全结构」看它在分子里的位置。右上角可开启自动旋转和全屏。触屏先点「操作模型」再手动旋转。"],
  ["search", "找残基、看标签", "在搜索框输入残基名或编号。双链结构还可以按链筛选；打开三维标签后，图中会标出当前可见的残基。"],
  ["example", "读懂最近接触", "找一下 {residue}。点它可查看最近的原子对（{distance}）；虚线连接两个原子，Esc 关闭读数卡。找不到时可清空筛选。"],
  ["view-tools-title", "保存当前视图", "导出 PNG 会保存模型和测距标注。复制视图片段可以在同一个 HTML 中恢复结构、镜头和选择。"],
  ["layer-panel", "看形状与链的区别", "卡通适合看骨架，球棍适合看小分子。表面用于观察口袋或链间形状；蓝橙配色可以帮助区分主体与目标。"],
  ["atom-inputs", "亲手复测一对原子", "每个端点先选残基，再选原子。试试 {a} 与 {b}。也可以开启「双原子测距」，直接在模型上点两个原子。"],
  ["boundary", "理解 5 Å 的入选线", "入选卡片显示阈值内最靠近 5 Å 的残基，未入选卡片显示阈值外最近的残基。距离按原始精度判断，屏幕读数四舍五入到三位小数。"]
];

let guidePulse;

function pulseGuide(card) {
  guidePulse?.cancel();
  if(reducedMotion.matches) return;
  guidePulse=card.animate([
    {scale:".963 .925"},
    {scale:"1",offset:.62},
    {scale:".994 .987",offset:.82},
    {scale:"1"}
  ],{duration:480,easing:"cubic-bezier(.2,.7,.28,1)"});
}

function closeGuide(focus=false) {
  if(guideStep<0) return;
  cancelAnimationFrame(guideFrame);guideArrival=null;
  guidePulse?.cancel();
  guideTarget?.classList.remove("guide-target");
  guideTarget=null;
  guideStep=-1;
  const card=get("guide"),scrollport=get("page-scroll");
  const offset=card.parentElement===document.body ? scrollport.scrollTop : null;
  card.hidden=true;
  if(offset!==null) scrollTo({top:offset,behavior:"instant"});
  if(focus) get(get("guide").parentElement.id==="guide-dock" ? "structure-title" : "guide-open").focus({preventScroll:true});
}

function moveGuide(target) {
  cancelAnimationFrame(guideFrame);
  const scrollport=get("page-scroll"),body=get("guide-body"),list=get("residues");
  const r=target.getBoundingClientRect(),listFrom=list.scrollTop;
  let listTo=listFrom;
  if(list.contains(target)){
    const box=list.getBoundingClientRect();
    const desired=listFrom+r.top-box.top-Math.max(0,(box.height-r.height)/2);
    listTo=Math.max(0,Math.min(list.scrollHeight-list.clientHeight,desired));
  }
  const viewport=scrollport.getBoundingClientRect(),height=scrollport.clientHeight;
  const padding=Math.min(26,height*.1);
  const topInView=Math.max(padding,(height-r.height)/2);
  const from=scrollport.scrollTop;
  const to=Math.max(0,Math.min(scrollport.scrollHeight-height,
    from+r.top-viewport.top-(listTo-listFrom)-topInView));
  function reveal(progress) {
    const amount=Math.max(0,Math.min(1,(progress-.18)/.64));
    body.style.opacity=.5+amount*.5;
    body.style.translate="0 "+6*(1-amount)+"px";
    if(progress>=.54) target.classList.add("guide-target");
  }
  function arrive() {
    body.style.removeProperty("opacity");
    body.style.removeProperty("translate");
    target.classList.add("guide-target");
    guideArrival=null;
  }
  guideArrival=arrive;
  const length=Math.max(Math.abs(to-from),Math.abs(listTo-listFrom));
  if(reducedMotion.matches || length<3) {
    list.scrollTop=listTo;
    scrollport.scrollTo({top:to,behavior:"instant"});
    arrive();
    return;
  }
  reveal(0);
  const start=performance.now(),duration=Math.min(640,Math.max(330,length*.44));
  function tick(now) {
    const progress=reducedMotion.matches ? 1 : Math.min(1,(now-start)/duration);
    const eased=progress*progress*(3-2*progress);
    if(listFrom!==listTo) list.scrollTop=listFrom+(listTo-listFrom)*eased;
    scrollport.scrollTo({top:from+(to-from)*eased,behavior:"instant"});
    reveal(eased);
    if(progress<1) guideFrame=requestAnimationFrame(tick);
    else arrive();
  }
  guideFrame=requestAnimationFrame(tick);
}

function showGuide(step=0,move=true,inline=get("guide").parentElement.id==="guide-dock") {
  if(get("lab").hidden) {
    changeScene(false,()=>{syncAddress("push");showGuide(step);});
    return;
  }
  const card=get("guide");
  const enteringRail=move && (card.hidden || card.parentElement.id==="guide-dock");
  const previousScroll=enteringRail ? scrollY : 0;
  if(inline && !move && card.parentElement.id!=="guide-dock") get("guide-dock").append(card);
  else if(move && card.parentElement.id==="guide-dock") {
    const focused=card.contains(document.activeElement) ? document.activeElement : null;
    document.body.append(card);
    focused?.focus({preventScroll:true});
  }
  const chosen={"1M17":"A.769","1EMA":"A.203","1BRS":"D.39"}[code];
  const row=contacts.find(r=>residueId(r.residueAtom)===chosen);
  const a=row.residueAtom,b=row.targetAtom,example=buttons.get(row);
  const [id,heading,copy]=guideSteps[step];
  const target=id==="example" ? (example.hidden ? get("search") : example)
    : id==="stage-tools" ? document.querySelector(".stage-tools") : get(id);
  if(id==="layer-panel") target.open=true;
  guideTarget?.classList.remove("guide-target");
  guideTarget=target;
  if(!move) target.classList.add("guide-target");
  const entering=guideStep<0, changed=step!==guideStep;
  guideStep=step;
  const total=guideSteps.length;
  get("guide-count").textContent=(step+1)+" / "+total;
  get("guide-progress").value=step+1;
  get("guide-progress").max=total;
  get("guide-title").textContent=t(heading);
  get("guide-copy").textContent=t(copy,{
    focus:t(config.focus),residue:a.chain+" · "+title(a),distance:distanceText(row),
    a:a.chain+" "+title(a)+" · "+a.atom,b:b.chain+" "+title(b)+" · "+b.atom
  });
  get("guide-back").disabled=step===0;
  get("guide-next").textContent=t(step===total-1 ? "完成引导" : "下一步");
  card.hidden=false;
  if(changed) {
    // Start the pulse on the live card when a scene transition is using snapshots.
    const transition=sceneAnimating ? sceneTransition : null;
    if(transition) transition.finished.then(()=>{
      if(guideStep===step && !card.hidden) pulseGuide(card);
    },()=>{});
    else pulseGuide(card);
  }
  if(move) {
    if(enteringRail) get("page-scroll").scrollTo({top:previousScroll,behavior:"instant"});
    moveGuide(target);
    if(entering) get("guide-next").focus({preventScroll:true});

  }
}


function installTheme() {
  const system=matchMedia("(prefers-color-scheme: dark)");
  let preference;
  try {preference=localStorage.getItem("binding-atlas.theme");} catch {}
  const apply=()=>{
    const dark=preference ? preference==="dark" : system.matches;
    document.documentElement.dataset.theme=dark ? "dark" : "light";
    get("theme-toggle").setAttribute("aria-pressed",String(dark));
  };
  let themeTransition,themeVersion=0;
  get("theme-toggle").onclick=()=>{
    const root=document.documentElement;
    preference=(preference ?? root.dataset.theme)==="dark" ? "light" : "dark";
    try {localStorage.setItem("binding-atlas.theme",preference);} catch {}
    const request=++themeVersion;
    themeTransition?.skipTransition();
    if(reducedMotion.matches || !document.startViewTransition || sceneAnimating || document.hidden) {
      delete root.dataset.themeTransition;
      apply();
      return;
    }
    root.dataset.themeTransition="";
    themeTransition=document.startViewTransition(()=>{if(request===themeVersion) apply();});
    themeTransition.ready.catch(()=>{});
    const finish=()=>{if(request===themeVersion) delete root.dataset.themeTransition;};
    themeTransition.finished.then(finish,finish);
  };
  system.addEventListener("change",apply);
  apply();
}

let contactTimer,returnRow;
function dismissContactDialog() {
  clearTimeout(contactTimer);
  const dialog=get("contact-dialog");
  if(dialog.open) dialog.close();
}

function scheduleContactDialog(row) {
  dismissContactDialog();
  contactTimer=setTimeout(()=>{
    const button=buttons.get(row);
    if(selection!==row || !button || button.hidden || get("lab").hidden || measuring) return;
    const stage=get("molecule");
    stage.scrollIntoView({block:"nearest",behavior:"instant"});
    const box=stage.getBoundingClientRect();
    const dialog=get("contact-dialog");
    dialog.style.setProperty("--card-x",(Math.max(0,box.left)+Math.min(innerWidth,box.right))/2+"px");
    dialog.style.setProperty("--card-y",(Math.max(0,box.top)+Math.min(innerHeight,box.bottom))/2+"px");
    const a=row.residueAtom,b=row.targetAtom;
    get("contact-title").textContent=a.chain+" · "+title(a)+" · "+distanceText(row);
    get("contact-pair").textContent=t("最近原子对")+" · "+a.atom+" ↔ "+b.chain+" "+title(b)+" "+b.atom;
    returnRow=button;
    dialog.showModal();
    get("close-contact").focus({preventScroll:true});
  },900);
}

function installInteractions() {
  get("close-contact").onclick=dismissContactDialog;
  get("contact-dialog").addEventListener("close",()=>{
    if(returnRow?.isConnected && !returnRow.hidden) returnRow.focus();
    returnRow=null;
  });
  document.addEventListener("pointerdown",()=>clearTimeout(contactTimer),true);
  document.addEventListener("focusin",()=>clearTimeout(contactTimer),true);
  installTheme();
  get("copy-scene").onclick=async()=>{
    syncAddress();
    const fragment=location.hash;
    const field=get("scene-fragment");
    field.hidden=true;
    try {
      await navigator.clipboard.writeText(fragment);
      notifyText("tool-status","已复制视图片段，可接在本地 HTML 地址末尾");
    } catch {
      field.value=fragment;field.hidden=false;field.focus();field.select();
      notifyText("tool-status","已选中视图片段，可手动复制");
    }
  };
  viewer.setHoverDuration(90);
  const molecule=get("molecule");
  molecule.addEventListener("pointerleave",clearHover);
  molecule.addEventListener("pointerdown",()=>{stopCamera();clearHover();},{capture:true});
  // A final pointer release records a drag even if the address is copied immediately.
  window.addEventListener("pointerup",()=>{if(!cameraFrame && !get("lab").hidden) syncAddress();});
  window.addEventListener("pagehide",()=>{if(addressTimer && !cameraFrame) syncAddress();});
  window.addEventListener("hashchange",()=>{closeGuide();openAddress();});
  for(const input of ["wheel","touchstart"]) window.addEventListener(input,()=>{
    cancelAnimationFrame(guideFrame);
    guideArrival?.();
  },{passive:true});
  reducedMotion.addEventListener("change",()=>{
    if(reducedMotion.matches) guidePulse?.cancel();
  });
  window.addEventListener("resize",()=>{
    if(guideTarget && get("guide").parentElement===document.body) moveGuide(guideTarget);
  });
  get("guide-open").onclick=()=>showGuide(0,true,false);
  get("guide-skip").onclick=()=>closeGuide(true);
  get("guide-back").onclick=()=>{if(guideStep>0) showGuide(guideStep-1);};
  get("guide-next").onclick=()=>{
    if(guideStep<guideSteps.length-1) showGuide(guideStep+1);
    else closeGuide(true);
  };
  const structures=["1M17","1EMA","1BRS"];
  const keys={r:"reset",l:"labels",s:"surface",m:"pick-mode"};
  document.addEventListener("keydown",event=>{
    if(get("contact-dialog").open) return;
    if(event.key==="Escape") clearTimeout(contactTimer);
    if(event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if(get("shortcut-help").matches(":popover-open")) return;
    if(event.key==="Escape") {
      if(guideStep>=0) closeGuide(true);
      else if(measuring && !get("lab").hidden) get("pick-mode").click();
      else return;
    } else {
      if(event.target.closest("input:not([type=checkbox]),textarea,select,[contenteditable=true]")) return;
      const key=event.key.toLowerCase(),id=structures[Number(key)-1];
      if(id) exploreStructure(id);
      else if(Object.hasOwn(keys,key) && !get("lab").hidden) get(keys[key]).click();
      else return;
    }
    event.preventDefault();
  });
}
