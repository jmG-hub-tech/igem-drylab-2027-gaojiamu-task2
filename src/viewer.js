const data = JSON.parse(document.querySelector("#dataset").textContent);
const get = id => document.getElementById(id);
let contacts = [], config, code, protein, ligand, contactSelection;
const buttons = new Map();
const title = atom => `${atom.name} ${atom.number}${atom.insertion}`;
const distanceText = row => row.distanceAngstrom.toFixed(3) + " Å";
const toPoint = atom => ({x:atom.x,y:atom.y,z:atom.z});
let viewer, atomMap, highlighted = false, selection = null;

function experimentText(s) {
  const e=s.experiment;
  const method=e.method==="X-RAY DIFFRACTION" ? "X 射线衍射" : e.method;
  return t(s.specimen)+" · "+t(method)+" · "+e.resolution_angstrom.toFixed(2)+" Å";
}

function camera(mode,transition="move") {
  stopStageRotation(false);
  stopCamera();clearHover();
  let from=viewer.getView();
  const pocket = mode === "pocket";
  viewer.zoomTo(pocket ? (code==="1BRS" ? contactSelection : ligand) : {});
  viewer.zoom(pocket ? config.zoom : 0.97);
  const view = viewer.getView();
  viewer.setView([...view.slice(0,4), ...config.rotation]);
  if (pocket) frameContext();
  const to=viewer.getView();
  presetPose=encodeCamera();
  if(transition==="enter" && !reducedMotion.matches) {
    // Approach each new structure in its own coordinate system.
    viewer.zoom(.90);from=viewer.getView();
  }
  if(transition!=="instant") animateView(from,to);
  get("pocket").setAttribute("aria-pressed", String(pocket));
  get("whole").setAttribute("aria-pressed", String(!pocket));
  syncAddress();
}

// Fit projected coordinates to the actual viewport; the limiting dimension sets the scale.
function frameContext() {
  const box=get("molecule").getBoundingClientRect();
  const atoms=viewer.selectedAtoms({}).filter(atom=>atom.elem!=="H" && atom.elem!=="D");
  if(!atoms.length || box.width<2 || box.height<2) return;
  const backbone=atoms.filter(atom=>atom.atom==="CA" && atom.elem==="C");
  const core=backbone.length ? backbone : atoms;
  const basis=[{x:0,y:0,z:0},{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}];
  const initial=viewer.getView();
  const [origin,...unitAxes]=viewer.modelToScreen(basis);
  const shell=2*Math.hypot(...unitAxes.map(p=>p.x-origin.x));
  const points=viewer.modelToScreen(atoms), centers=viewer.modelToScreen(core);
  function axisFit(axis,size) {
    const values=centers.map(p=>p[axis]).sort((a,b)=>a-b);
    const last=values.length-1;
    const span=values[Math.ceil(.95*last)]-values[Math.floor(.05*last)];
    const mean=values.reduce((sum,v)=>sum+v,0)/values.length;
    const radius=Math.max(...points.map(p=>Math.abs(p[axis]-mean)))+shell;
    return Math.min(span>0 ? size*config.frameFill/span : Infinity,.42*size/radius);
  }
  const zoom=Math.min(axisFit("x",box.width),axisFit("y",box.height));
  if(!Number.isFinite(zoom) || zoom<=0) return;
  viewer.zoom(Math.max(.2,Math.min(3,zoom)));
  const projected=viewer.modelToScreen(core);
  const dx=box.left+scrollX+box.width/2-projected.reduce((sum,p)=>sum+p.x,0)/core.length;
  const dy=box.top+scrollY+box.height/2-projected.reduce((sum,p)=>sum+p.y,0)/core.length;
  const [o,...axes]=viewer.modelToScreen(basis);
  const scaleSquared=axes.reduce((sum,p)=>sum+(p.x-o.x)**2,0);
  if(!Number.isFinite(scaleSquared) || scaleSquared<=0 || !Number.isFinite(dx+dy)) {
    viewer.setView(initial);
    return;
  }
  const view=viewer.getView();
  axes.forEach((p,i)=>{view[i]+=(dx*(p.x-o.x)+dy*(p.y-o.y))/scaleSquared;});
  viewer.setView(view);
}

function projectAnnotation() {
  if (!config || !atomMap || get("lab").hidden) return;
  const box = get("molecule").getBoundingClientRect();
  const position = ref => {
    const p = viewer.modelToScreen(atomMap.get(ref.serial));
    return {x:p.x-box.left-window.scrollX,y:p.y-box.top-window.scrollY};
  };
  positionHover();
  const measured=measuredRow();
  const pair=measured ?? selection;
  const first=endpoints.find(Boolean);
  const b = position(pair?.targetAtom ?? first ?? contacts[0].targetAtom);
  const a = pair ? position(pair.residueAtom) : b;
  const x = (a.x+b.x)/2, y = (a.y+b.y)/2;
  const visible = x>0 && x<box.width && y>0 && y<box.height;
  get("distance-overlay").style.visibility = visible ? "visible" : "hidden";
  if (!visible) { placeResidueLabels(box,position,null); return; }
  let text=t(config.guestLabel);
  if(measured) text="1 ↔ 2 · "+distanceText(measured);
  else if(first) text=describeAtom(first);
  else if(selection) text=selection.residueAtom.chain+" "+title(selection.residueAtom)+" · "+t("最近 {distance}",{distance:distanceText(selection)});
  const callout = get("callout"), name = callout.querySelector("text");
  name.textContent = text;
  const atoms=get("contact-atoms");
  const detail=selection && !measuring;
  atoms.textContent=detail ? selection.residueAtom.atom+" ↔ "+selection.targetAtom.chain+" "+title(selection.targetAtom)+" "+selection.targetAtom.atom : "";
  const height=detail ? 42 : 25;
  callout.querySelector("rect").setAttribute("height",height);
  const width = Math.max(name.getComputedTextLength(),atoms.getComputedTextLength())+16;
  const right = x+75+width<box.width-10;
  const left = Math.max(8,Math.min(box.width-width-8,right ? x+70 : x-70-width));
  const top = Math.max(55,Math.min(box.height-height-37,y-height-37));
  const edge = right ? left : left+width;
  callout.setAttribute("transform",`translate(${left},${top})`);
  callout.querySelector("rect").setAttribute("width",width);
  get("leader").setAttribute("d",`M${x},${y} L${edge+(right?-12:12)},${top+12} H${edge}`);
  const line=get("pair-line");
  for(const [attr,value] of Object.entries({x1:a.x,y1:a.y,x2:b.x,y2:b.y})) line.setAttribute(attr,value);
  for(const [id,p] of [["end-a",a],["end-b",b]]) {
    get(id).setAttribute("cx",p.x);get(id).setAttribute("cy",p.y);
  }
  get("end-a").style.visibility=pair ? "inherit" : "hidden";
  placeResidueLabels(box,position,{x:left,y:top,w:width,h:height});
}

// Keep label elements between camera updates. Candidate order is the list's distance order.
let residueLabels=[];
function prepareResidueLabels() {
  const layer=get("residue-labels");
  layer.replaceChildren();
  const enabled=highlighted && get("labels").checked;
  get("label-hint").hidden=!enabled;
  residueLabels=(enabled ? visibleRows() : []).map(row=>{
    const group=document.createElementNS(layer.namespaceURI,"g");
    group.innerHTML='<line/><rect height="18" rx="3"/><text x="5" y="13"></text>';
    const [line,rect,text]=group.children;
    text.textContent=row.residueAtom.chain+" "+title(row.residueAtom);
    layer.append(group);
    const width=Math.ceil(text.getComputedTextLength())+10;
    rect.setAttribute("width",width);
    return {row,group,line,width};
  });
}

function placeResidueLabels(box,position,callout) {
  if(get("label-hint").hidden) return;
  const occupied=Array.from(document.querySelectorAll(".stage-tools,.stage-foot,.zoom-pad,#surface-status:not(:empty)"),el=>{
    const r=el.getBoundingClientRect();
    return {x:r.left-box.left,y:r.top-box.top,w:r.width,h:r.height};
  });
  if(callout) occupied.push(callout);
  const limit=box.width<480 ? 4 : 8;
  let count=0;
  for(const {row,group,line,width:w} of residueLabels) {
    group.style.visibility="hidden";
    if(count===limit || (callout && row===selection && !measuredRow())) continue;
    const p=position(row.residueAtom);
    if(p.x<0 || p.y<0 || p.x>box.width || p.y>box.height) continue;
    const h=18;
    for(const [dx,dy] of [[10,-23],[-w-10,-23],[10,6],[-w-10,6],[-w/2,-38],[-w/2,20]]) {
      const x=Math.round(p.x+dx), y=Math.round(p.y+dy);
      if(x<5 || y<5 || x+w>box.width-5 || y+h>box.height-5) continue;
      if(occupied.some(r=>x<r.x+r.w+4 && x+w+4>r.x && y<r.y+r.h+4 && y+h+4>r.y)) continue;
      group.setAttribute("transform",`translate(${x},${y})`);
      const ax=p.x-x, ay=p.y-y;
      line.setAttribute("x1",ax);line.setAttribute("y1",ay);
      line.setAttribute("x2",Math.max(0,Math.min(w,ax)));
      line.setAttribute("y2",Math.max(0,Math.min(h,ay)));
      group.style.visibility="visible";
      occupied.push({x,y,w,h});count++;
      break;
    }
  }
  const hint=t(code==="1BRS" ? "当前显示 {n} 个辅助标签，可用搜索或链筛选聚焦。" : "当前显示 {n} 个辅助标签，可用搜索聚焦。",{n:count});
  if(get("label-hint").textContent!==hint) get("label-hint").textContent=hint;
}

function draw() {
  viewer.removeAllLabels();
  viewer.removeAllShapes();
  viewer.setStyle(protein, representation(get("host-style").value, false));
  viewer.setStyle(ligand, representation(get("guest-style").value, true));
  const colors=chosenColors();
  if (highlighted) viewer.addStyle(contactSelection, {stick:{radius:.12,color:colors.contact}});
  get("molecule").classList.toggle("measuring",measuring);
  for(const atom of endpoints.filter(Boolean))
    viewer.addStyle({serial:atom.serial},{sphere:{radius:.40,color:colors.picked}});
  prepareResidueLabels();
  const row = measuredRow() ?? selection;
  if (row) {
    const a = atomMap.get(row.residueAtom.serial), b = atomMap.get(row.targetAtom.serial);
    viewer.addStyle({chain:a.chain,resi:a.resi}, {stick:{radius:.19,color:colors.picked}});
    viewer.addStyle({serial:a.serial}, {sphere:{radius:.34,color:colors.picked}});
    viewer.addStyle({serial:b.serial}, {sphere:{radius:.34,color:colors.guest}});
    viewer.addCylinder({start:toPoint(a),end:toPoint(b),radius:.055,color:0xfff5d1,
                        dashed:true,dashLength:.25,gapLength:.17,fromCap:2,toCap:2});
  }
  viewer.render();
  syncAddress();
}

function updatePanel() {
  get("toggle").setAttribute("aria-checked",String(highlighted));
  get("contact-key").hidden = !highlighted;
  for (const [row,button] of buttons) button.setAttribute("aria-pressed",String(selection === row));
  if (selection) {
    const {residueAtom:a,targetAtom:b} = selection;
    get("detail").innerHTML = `<div class="pair-head"><strong>${a.chain} · ${title(a)}</strong><span class="distance">${distanceText(selection)}</span></div>
    <p>${t("最近原子对")}　${a.chain} ${title(a)} <b>${a.atom}</b> ↔ ${b.chain} ${title(b)} <b>${b.atom}</b></p><p class="chem-note">${chemistryNote(selection)}</p>`;
  } else {
    get("detail").innerHTML = `<strong>${t(config.guestLabel)}</strong><p>${t(config.question)} ${t("点选残基查看最近原子对。")}</p>`;
  }
  if(measuring) refreshMeasurement();
  syncAddress();
}

function selectContact(row, fromModel=false, showCard=true) {
  if(measuring) resetMeasurement();
  if (fromModel && buttons.get(row).hidden) {get("search").value="";get("chain-filter").value="";filterList();}
  highlighted = true;
  selection = row;
  updatePanel();
  draw();
  if(showCard) scheduleContactDialog(row);
  if (fromModel) {
    const button = buttons.get(row), list = get("residues");
    list.scrollTop += button.getBoundingClientRect().top - list.getBoundingClientRect().top
                      - list.clientHeight / 2 + button.offsetHeight / 2;
  }
}

function loadStructure(next,options={}) {
  stopStageRotation(false);
  dismissContactDialog();
  const first=!config;
  clearTimeout(addressTimer);
  applyingAddress=true;
  closeGuide();stopCamera();clearHover();
  surfaceGeneration++;
  atomMap=null;
  residueLabels=[];
  viewer.removeAllSurfaces();
  viewer.removeAllShapes();
  viewer.removeAllLabels();
  viewer.removeAllModels();
  code=next;
  config=data.structures[code];
  ligand=config.target;
  protein=code==="1BRS" ? {chain:"A"} : {not:ligand};
  contacts=config.contacts.slice().sort((a,b)=>a.distanceAngstrom-b.distanceAngstrom);
  const byChain=new Map();
  for(const {residueAtom:a} of contacts){
    if(!byChain.has(a.chain)) byChain.set(a.chain,[]);
    byChain.get(a.chain).push(a.number);
  }
  contactSelection={or:Array.from(byChain,([chain,resi])=>({chain,resi}))};
  highlighted=false; selection=null; buttons.clear();
  get("residues").replaceChildren();get("residues").scrollTop=0;
  get("search").value="";get("chain-filter").value="";get("chain-filter").hidden=code!=="1BRS";
  get("labels").checked=false; get("surface").checked=false;notifyText("surface-status","");
  get("guest-style").querySelector('[value="cartoon"]').disabled=code!=="1BRS";
  get("host-style").value=config.styles[0];get("guest-style").value=config.styles[1];
  get("structure").value=code;
  renderStructureText();
  document.querySelector(".drug").style.background=config.targetColor;
  const model=viewer.addModel(config.pdb,"pdb");
  atomMap=new Map(model.selectedAtoms({}).map(atom=>[atom.serial,atom]));
  for (const row of contacts) {
    for (const ref of [row.residueAtom,row.targetAtom]) {
      const atom = atomMap.get(ref.serial);
      if (!atom || atom.atom!==ref.atom || atom.resn!==ref.name || atom.resi!==ref.number || atom.chain!==ref.chain)
        throw Error("Coordinate identity mismatch: "+ref.serial);
    }
    const button = document.createElement("button");
    button.className = "residue";
    button.innerHTML = `<span>${row.residueAtom.chain} · ${title(row.residueAtom)}</span><span class="measure">${distanceText(row)}</span>`;
    button.addEventListener("click",()=>selectContact(row));
    buttons.set(row,button);
    get("residues").append(button);
  }
  get("total").textContent=contacts.length;
  if(options.params) {
    get("palette").value="classic";
    restoreLayers(options.params);
  }
  prepareInstruments();
  filterList();updatePanel();draw();
  const pose=decodeCamera(options.params?.get("cam"));
  camera(options.view==="whole" ? "whole" : "pocket",first || pose ? "instant" : "enter");
  if(pose) {
    viewer.setSlab(pose[8],pose[9]);
    viewer.setView(pose.slice(0,8));
  }
  const row=contacts.find(r=>residueId(r.residueAtom)===options.residue);
  if(row && !buttons.get(row).hidden) selectContact(row,false,false);
  if(options.params) restoreMeasurement(options.params.get("pair"));
  if(options.surface) get("surface").click();
  if(!first && !sceneAnimating) reveal(document.querySelector(".stage"));
  applyingAddress=false;
  if(options.keepAddress) return;
  syncAddress(options.historyMode ?? (first ? "replace" : "push"));
}

function representation(style, guest) {
  const colors=chosenColors();
  const base = guest ? colors.guest : colors.host;
  const colorfunc = atom => guest && code!=="1BRS" ? ({N:0xa2baff,O:0xff8367}[atom.elem] ?? base) : base;
  const solidBackbone=get("surface").checked && !measuring;
  const opacity=solidBackbone ? 1 : Math.min(config.opacity,measuring ? .55 : (highlighted ? .68 : 1));
  switch(style) {
    case "cartoon": return {cartoon:{color:base,opacity,thickness:.36}};
    case "stick": return {stick:{radius:guest?.18:.11,colorfunc}};
    case "ball": return {stick:{radius:.18,colorfunc},sphere:{scale:.24,colorfunc}};
    case "sphere": return {sphere:{scale:1,colorfunc}};
    case "line": return {line:{linewidth:1.4,colorfunc}};
    default: throw Error("Unknown representation: "+style);
  }
}

function visibleRows() {
  const search=get("search").value.trim().toUpperCase();
  const chain=get("chain-filter").value;
  return contacts.filter(({residueAtom:a})=>(!chain||a.chain===chain) && (a.chain+" "+title(a)).includes(search));
}
function filterList() {
  const rows=new Set(visibleRows());
  for(const [row,button] of buttons) button.hidden=!rows.has(row);
  get("empty").hidden=rows.size!==0;
  get("total").textContent=rows.size===contacts.length ? contacts.length : rows.size+" / "+contacts.length;
}

let surfaceGeneration=0;
async function toggleSurface() {
  syncAddress();
  const generation=++surfaceGeneration;
  const structure=config;
  viewer.removeAllSurfaces();
  notifyText("surface-status","");
  if(!get("surface").checked) return;
  notifyText("surface-status","正在计算表面…");
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  if(generation!==surfaceGeneration || structure!==config) return;
  try {
    const colors=chosenColors();
    const bothChains=code==="1BRS";
    const surfaceSelection=bothChains ? {chain:["A","D"]} : protein;
    const style=bothChains
      ? {opacity:.48,colorscheme:{prop:"chain",map:{A:colors.host,D:colors.guest}}}
      : {opacity:.36,color:colors.host};
    await viewer.addSurface("VDW",style,surfaceSelection);
    if(generation===surfaceGeneration && structure===config) notifyText("surface-status","");
  } catch(error) {
    if(generation!==surfaceGeneration || structure!==config) return;
    get("surface").checked=false;
    stopCamera();
    const saved=decodeCamera(presetPose);
    if(saved) {
      viewer.setSlab(saved[8],saved[9]);
      viewer.setView(saved.slice(0,8));
    }
    syncAddress();
    viewer.removeAllSurfaces();
    draw();
    notifyText("surface-status","表面生成失败，可重新开启");
    console.error(error);
  }
}

function navigate(atlas) {
  if(get("lab").hidden===atlas) return;
  if(atlas){stopStageRotation();exitStageFullscreen();}
  closeGuide();clearHover();
  get("atlas").hidden=!atlas;get("lab").hidden=atlas;
  get("atlas-nav").setAttribute("aria-pressed",String(atlas));
  get("lab-nav").setAttribute("aria-pressed",String(!atlas));
  if(!atlas){viewer.resize();viewer.render();}
  document.title=atlas ? "Binding Atlas · "+t("5 Å 的分界线") : "Binding Atlas · "+config.name;
}

function exploreStructure(id, options={}, focus=false) {
  changeScene(false,()=>{
    loadStructure(id,options);
    if(focus) get("structure-title").focus({preventScroll:true});
  },true);
}

function renderStructureText() {
  for(const [id,value] of Object.entries({"pdb-code":code,category:config.category,context:t(config.subtitle)+" · "+t(config.context),
    "host-name":config.host,"guest-name":config.guest,"host-label":config.host,"guest-label":config.guest,
    pocket:config.focus,"panel-title":t("{category}分析",{category:t(config.category)}),criterion:t("残基与{target}的最近非氢原子距离 ≤ 5 Å",{target:t(code==="1BRS"?"对侧链":config.guest)})})){
    get(id).textContent=t(value);
  }
  get("pocket-layers").hidden=code!=="1M17";
  get("structure-facts").textContent=experimentText(config);
  get("structure-facts").title=config.experiment.organisms.join("、")+" · PDB EXPDTA / REMARK 2";
  get("surface-label").textContent=t(code==="1BRS" ? "叠加 A、D 双链半透明表面" : "叠加主体半透明表面");
  get("reset").title=t("回到{focus}，保留当前选择",{focus:t(config.focus)});
  get("reset").setAttribute("aria-label",t("复位"));
  get("structure-title").innerHTML=config.name.replace("×","<i>×</i>");
  document.title="Binding Atlas · "+config.name;
  get("molecule").setAttribute("aria-label",t("{structure}三维结构",{structure:t(config.subtitle)}));
}

function boundaryCases(structure) {
  const included=structure.contacts.reduce((edge,row)=>row.distanceAngstrom>edge.distanceAngstrom ? row : edge);
  return [["入选",included],["未入选",structure.closestExcluded]];
}

function renderBoundaryStudy() {
  const panel=get("study-rows");
  panel.replaceChildren();
  for(const [status,row] of boundaryCases(data.structures["1EMA"])) {
    const button=document.createElement("button");
    button.className="study-row";
    const {residueAtom:a,targetAtom:b}=row;
    const position=100*(row.distanceAngstrom-4.8)/.4;
    button.innerHTML=`<span class="study-record"><b>${a.chain} · ${title(a)}</b><strong>${distanceText(row)}</strong></span>
      <span class="study-track" aria-hidden="true"><i style="left:${position}%"></i></span>
      <span class="study-record"><span>${t(status)}</span><span>${t("在结构中复测")} ↗</span></span>`;
    button.onclick=()=>{
      exploreStructure("1EMA",{params:new URLSearchParams({pair:[a.serial,b.serial].join(",")})},true);
    };
    panel.append(button);
  }
}

function renderCollection() {
  renderBoundaryStudy();
  get("cards").replaceChildren();get("structure").replaceChildren();
  for(const [id,s] of Object.entries(data.structures)){
    get("structure").add(new Option(id+" · "+t(s.category),id));
    const card=document.createElement("button");card.className="atlas-card";
    const image=s.preview ? `<span class="card-media"><img width="1600" height="1100" decoding="async" src="${s.preview}" alt="${t("{id} 三维结构全景",{id})}"></span>` : "";
    card.innerHTML=image+`<span class="card-copy"><span class="meta">PDB ${id} · ${t(s.category)}</span><strong>${s.name}</strong><span class="facts" title="${s.experiment.organisms.join("、")}"> ${experimentText(s)}</span><span class="question">${t(s.question)}</span><span class="desc">${t(s.description)}</span></span><span class="card-bottom"><span>${t("{n} 个接触残基",{n:s.contacts.length})}</span><b>${t("进入工作台")} <span class="card-arrow" aria-hidden="true">↗</span></b></span>`;
    card.dataset.structure=id;
    card.onclick=()=>exploreStructure(id,{},true);
    get("cards").append(card);
  }
  const count=Object.values(data.structures).reduce((sum,s)=>sum+s.contacts.length,0);
  const total=get("collection-total");
  total.setAttribute("aria-label",t("{n} 个接触残基",{n:count}));
  total.firstElementChild.textContent=count;
  if(code) get("structure").value=code;
}

const styles={cartoon:"卡通",stick:"棍状",ball:"球棍",sphere:"空间填充",line:"线框"};
function refreshLanguage() {
  clearHover();renderCollection();renderStructureText();refreshStoryCaption();
  for(const id of ["host-style","guest-style"]) for(const option of get(id).options) option.textContent=t(styles[option.value]);
  renderInstrumentText();refreshMeasurement();updatePanel();projectAnnotation();
  if(get("lab").hidden) document.title="Binding Atlas · "+t("5 Å 的分界线");
  if(guideStep>=0) showGuide(guideStep,false);
}

function start() {
  viewer=$3Dmol.createViewer(get("molecule"),{backgroundColor:"#142034",antialias:true,orthographic:true});
  renderCollection();
  for(const [key,name] of Object.entries(styles)){
    for(const id of ["host-style","guest-style"]) get(id).add(new Option(t(name),key));
  }
  get("atlas-nav").onclick=()=>changeScene(true,()=>{
    if(location.hash!=="#atlas") history.pushState(null,"","#atlas");
  });
  get("lab-nav").onclick=()=>changeScene(false,()=>syncAddress("push"));
  get("study-workbench").onclick=()=>exploreStructure("1EMA",{},true);
  get("pocket-layers").onclick=()=>{
    get("host-style").value="cartoon";
    get("guest-style").value="ball";
    get("surface").checked=true;
    draw();toggleSurface();
    get("molecule").scrollIntoView({block:"start"});
  };
  get("structure").onchange=e=>exploreStructure(e.target.value);
  get("host-style").onchange=draw;get("guest-style").onchange=draw;
  get("surface").onchange=()=>{draw();toggleSurface();};
  get("labels").onchange=()=>{
    if(get("labels").checked) highlighted=true;
    updatePanel();draw();
  };
  const filterChanged=()=>{
    filterList();
    if(selection && buttons.get(selection).hidden){selection=null;updatePanel();draw();}
    else if(get("labels").checked) draw();
    syncAddress();
  };
  get("search").oninput=filterChanged;get("chain-filter").onchange=filterChanged;
  get("toggle").onclick=()=>{
    highlighted=!highlighted;
    if (!highlighted) {selection=null;get("labels").checked=false;}
    updatePanel();draw();
  };
  get("reset").onclick=()=>camera("pocket");
  get("pocket").onclick=()=>camera("pocket");
  get("whole").onclick=()=>camera("whole");
  viewer.setViewChangeCallback(viewChanged);
  installInstruments();
  installStageTools();
  installInteractions();
  installStory();
  installPageMotion();
  if(!location.hash || location.hash==="#atlas") {
    loadStructure("1M17",{keepAddress:true});
    navigate(true);
  } else openAddress();
  let fitTimer;
  const viewport=get("molecule");
  let width=viewport.clientWidth,height=viewport.clientHeight;
  new ResizeObserver(()=>{
    clearTimeout(fitTimer);
    if(get("lab").hidden || viewport.clientWidth<2 || viewport.clientHeight<2) return;
    if(width===viewport.clientWidth && height===viewport.clientHeight) return;
    width=viewport.clientWidth;height=viewport.clientHeight;
    viewer.resize();viewer.render();
    fitTimer=setTimeout(()=>{
      if(!get("lab").hidden && !stageRotationOn && encodeCamera()===presetPose) {
        camera(get("whole").getAttribute("aria-pressed")==="true" ? "whole" : "pocket","instant");
      }
    },120);
  }).observe(viewport);
}
function showStartupPreview() {
  document.body.classList.add("starting");
  get("preview-status").textContent="三维渲染不可用，可以继续查看下方结构和距离。";
  get("preview-status-en").textContent="3D rendering is unavailable. The structures and contact distances below are available offline.";
}

// The workbench needs its real layout while the camera is initialized.
try {
  document.body.classList.remove("starting");
  start();
  get("molecule").addEventListener("webglcontextlost",showStartupPreview,true);
} catch(error) {
  showStartupPreview();
  console.error(error);
}
