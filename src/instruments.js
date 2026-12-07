let measuring = false;
let endpoints = [null, null];
let residueGroups = new Map();
const groupKey = a => [a.chain, a.resn, a.resi, a.icode.trim()].join("|");
const describeAtom = a => a.chain+" "+a.resn+" "+a.resi+a.icode.trim()+" · "+a.atom;

function measuredRow() {
  if (!measuring || !endpoints.every(Boolean)) return null;
  const [a,b] = endpoints;
  return {residueAtom:a,targetAtom:b,distanceAngstrom:Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)};
}

// Distances are between heavy-atom centres. Chemical identity and geometry still matter.
function chemistryNote(pair) {
  const a=atomMap.get(pair.residueAtom.serial),b=atomMap.get(pair.targetAtom.serial);
  const d=pair.distanceAngstrom;
  if(a.bonds.includes(b.index) || d<1.8)
    return t("短程距离宜先核对共价连接，可查原始 PDB 的 LINK、CONECT 记录及残基拓扑。");
  if(d>=2.5 && d<=3.5 && [a.elem,b.elem].every(el=>el==="N" || el==="O"))
    return t("这对 N/O 重原子处于常见氢键距离范围（2.5–3.5 Å）。还需核对供体、受体及供体–氢–受体夹角。");
  return t("这是两颗重原子中心的距离。解释相互作用还需结合原子类型、成键环境与空间取向。");
}
function refreshMeasurement() {
  const pair = measuredRow();
  updateBoundaryComparison(pair);
  if(measuring) stopStageRotation();
  get("stage-rotation").disabled=measuring;
  get("pick-mode").setAttribute("aria-pressed",String(measuring));
  get("reading").textContent = pair ? distanceText(pair) : t("请选择两个端点");
  const note=get("chem-note");
  note.textContent=pair ? chemistryNote(pair) : "";
  note.hidden=!pair;
  if (measuring) {
    const message=pair ? "已测 {distance} · 再点可重新测量" : endpoints.some(Boolean) ? "已选一颗，请点另一颗原子" : "测距中 · 请点第一颗原子";
    notifyText("tool-status",message,{distance:pair ? distanceText(pair) : ""});
    get("detail").innerHTML = "<strong>"+t("双原子测距")+"</strong><p>"+
      endpoints.map((a,i)=>a ? describeAtom(a) : t("端点 {n}",{n:i+1})).join(" ↔ ")+
      (pair ? "　"+distanceText(pair) : "")+"</p>";
  } else notifyText("tool-status","");
}

function contactForAtom(atom) {
  return contacts.find(({residueAtom:a})=>a.chain===atom.chain && a.number===atom.resi && a.insertion===atom.icode.trim());
}
function bindPickMode() {
  clearHover();
  viewer.setHoverable({},false,showHover,clearHover);
  viewer.setHoverable(measuring ? {} : contactSelection,true,showHover,clearHover);
  viewer.setClickable({},false);
  if (measuring) {
    viewer.setClickable({},true,atom=>{
      if(endpoints.every(Boolean)) endpoints=[null,null];
      const slot=endpoints[0] ? 1 : 0;
      chooseEndpoint(slot,atom);
    });
  } else viewer.setClickable(contactSelection,true,atom=>{
    const row=contactForAtom(atom);
    if(row) selectContact(row,true);
  });
}

function resetMeasurement() {
  measuring=false;endpoints=[null,null];
  for(const i of [0,1]){get("res-"+i).value="";fillAtoms(i);}
  bindPickMode();updatePanel();refreshMeasurement();
}

function fillAtoms(i) {
  const select=get("atom-"+i);
  select.replaceChildren(new Option(t("选择原子"),""));
  const atoms=residueGroups.get(get("res-"+i).value) || [];
  for(const a of atoms) select.add(new Option(a.atom+" · #"+a.serial,a.serial));
  select.disabled=atoms.length===0;
}

function chooseEndpoint(i,atom) {
  if(atom && endpoints[1-i]?.serial===atom.serial){
    notifyText("tool-status","两个端点相同，请选择另一颗原子");
    get("atom-"+i).value=endpoints[i]?.serial ?? "";
    return;
  }
  const next=endpoints.slice();
  next[i]=atom;
  setMeasurement(next);
}

function setMeasurement(atoms) {
  if(!measuring){measuring=true;selection=null;bindPickMode();}
  endpoints=atoms;
  for(const slot of [0,1]){
    if(endpoints[slot]){
      get("res-"+slot).value=groupKey(endpoints[slot]);fillAtoms(slot);
      get("atom-"+slot).value=endpoints[slot].serial;
    } else {get("atom-"+slot).value="";}
  }
  updatePanel();refreshMeasurement();draw();
}

function prepareInstruments() {
  measuring=false;endpoints=[null,null];residueGroups=new Map();
  for(const a of atomMap.values()){
    const key=groupKey(a);
    if(!residueGroups.has(key)) residueGroups.set(key,[]);
    residueGroups.get(key).push(a);
  }
  for(const i of [0,1]){
    const select=get("res-"+i);
    select.replaceChildren(new Option(t("选择链与残基"),""));
    for(const [key,atoms] of residueGroups){
      const a=atoms[0];select.add(new Option(a.chain+" · "+a.resn+" "+a.resi+a.icode.trim(),key));
    }
    fillAtoms(i);
  }
  renderInstrumentText();
  bindPickMode();refreshMeasurement();applyLegend();
}

function renderInstrumentText() {
  refreshStageTools();
  for(const n of [0,1]) {
    const res=get("res-"+n),atom=get("atom-"+n),values={n:n+1};
    res.previousElementSibling.textContent=t("端点 {n}",values);
    res.setAttribute("aria-label",t("端点 {n}的残基",values));
    atom.setAttribute("aria-label",t("端点 {n}的原子",values));
    res.options[0].textContent=t("选择链与残基");atom.options[0].textContent=t("选择原子");
  }
  get("touch-mode").textContent=t(document.body.classList.contains("touch-model") ? "恢复滑动" : "操作模型");
  renderBoundaryComparison();
  get("boundary").replaceChildren();
  for(const [state,row] of boundaryCases(config)){
    const a=row.residueAtom, div=document.createElement("div");
    div.className="bound-row";
    div.innerHTML=`<span>${t(state)}</span><b>${a.chain} · ${title(a)}</b><strong>${distanceText(row)}</strong>`;
    get("boundary").append(div);
  }
  get("structure-note").textContent=t(config.description);
}

function renderBoundaryComparison() {
  get("boundary-compare").hidden=code!=="1EMA";
  const options=get("compare-options");
  options.replaceChildren();
  if(code!=="1EMA") return;
  for(const [status,row] of boundaryCases(config)){
    const button=document.createElement("button");
    const {residueAtom:a,targetAtom:b}=row;
    button.type="button";
    button.textContent=title(a)+" · "+distanceText(row)+" · "+t(status);
    button.onclick=()=>setMeasurement([atomMap.get(a.serial),atomMap.get(b.serial)]);
    options.append(button);
  }
}
function updateBoundaryComparison(pair) {
  if(code!=="1EMA") return;
  const cases=boundaryCases(config);
  let result="";
  [...get("compare-options").children].forEach((button,i)=>{
    const [,row]=cases[i];
    const a=row.residueAtom.serial,b=row.targetAtom.serial;
    const first=pair?.residueAtom.serial,second=pair?.targetAtom.serial;
    const active=(first===a && second===b) || (first===b && second===a);
    button.setAttribute("aria-pressed",String(active));
    if(!active) return;
    const delta=Math.abs(row.distanceAngstrom-data.cutoff).toFixed(3)+" Å";
    const comparison=t(i===0 ? "低于阈值 {delta}" : "高于阈值 {delta}",{delta});
    const endpoint=atom=>atom.chain+" "+title(atom)+" "+atom.atom;
    result=endpoint(row.residueAtom)+" ↔ "+endpoint(row.targetAtom)+" · "+comparison;
  });
  const reading=get("compare-result");
  if(reading.textContent!==result) reading.textContent=result;
  reading.hidden=!result;
}

function chosenColors() {
  const palette=get("palette").value;
  if(palette==="amber") return {host:"#8695a8",guest:"#e6edf2",contact:"#ffca59",picked:"#fff4c9"};
  return palette==="contrast"
    ? {host:"#67b9ec",guest:"#ffb140",contact:"#f2e98b",picked:"#ffffff"}
    : {host:"#76aaa3",guest:config.targetColor,contact:"#c9e265",picked:"#d7f787"};
}
function applyLegend(){
  const c=chosenColors();
  for(const [key,color] of [["protein",c.host],["drug",c.guest],["contact",c.contact]])
    document.querySelector(".key."+key).style.background=color;
  get("end-a").style.stroke=c.picked;get("end-b").style.stroke=c.guest;
}

function snapshotAnnotation(width,height) {
  const source=get("annotation"), clone=source.cloneNode(true);
  clone.setAttribute("xmlns","http://www.w3.org/2000/svg");
  clone.setAttribute("width",width);clone.setAttribute("height",height);
  const originals=[source,...source.querySelectorAll("*")];
  const copies=[clone,...clone.querySelectorAll("*")];
  const props=["visibility","fill","fill-opacity","stroke","stroke-width","stroke-dasharray","opacity","font-family","font-size","font-weight"];
  originals.forEach((el,i)=>{
    const style=getComputedStyle(el);
    for(const property of props) copies[i].style.setProperty(property,style.getPropertyValue(property));
  });
  return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(clone));
}
async function exportView() {
  const button=get("export-png");button.disabled=true;
  try{
    viewer.render();
    const box=get("molecule").getBoundingClientRect();
    const sources=[viewer.pngURI(),snapshotAnnotation(box.width,box.height)];
    const fileCode=code;
    const images=await Promise.all(sources.map(async src=>{
      const img=new Image();img.src=src;await img.decode();return img;
    }));
    const canvas=document.createElement("canvas");
    canvas.width=images[0].naturalWidth;canvas.height=images[0].naturalHeight;
    const ctx=canvas.getContext("2d");
    for(const img of images) ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const blob=await new Promise(done=>canvas.toBlob(done,"image/png"));
    if(!blob) throw Error("PNG encoding failed");
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");link.href=url;link.download="Binding-Atlas-"+fileCode+".png";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),15000);
    notifyText("tool-status","已生成 {code} 视图 PNG",{code:fileCode});
  }catch(error){notifyText("tool-status","导出失败，请重试");console.error(error);}
  finally{button.disabled=false;}
}

function installInstruments() {
  document.body.classList.toggle("touch-device",navigator.maxTouchPoints>0);
  for(const i of [0,1]){
    const div=document.createElement("div");div.className="endpoint";
    const name=t("端点 {n}",{n:i+1});
    div.innerHTML=`<b>${name}</b><select aria-label="${name}的残基" id="res-${i}"></select><select aria-label="${name}的原子" id="atom-${i}"></select>`;
    get("atom-inputs").append(div);
    get("res-"+i).onchange=()=>{fillAtoms(i);chooseEndpoint(i,null);};
    get("atom-"+i).onchange=e=>chooseEndpoint(i,atomMap.get(Number(e.target.value)) ?? null);
  }
  get("pick-mode").onclick=()=>{
    if(measuring) resetMeasurement();
    else {selection=null;measuring=true;bindPickMode();updatePanel();refreshMeasurement();}
    draw();
  };
  get("clear-pair").onclick=()=>{resetMeasurement();draw();};
  get("export-png").onclick=exportView;
  get("palette").onchange=()=>{applyLegend();draw();if(get("surface").checked) toggleSurface();};
  function jumpToTool(section,target) {
    target.focus({preventScroll:true});
    section.scrollIntoView({block:"start",behavior:reducedMotion.matches ? "instant" : "smooth"});
  }
  get("show-settings").onclick=()=>{
    const panel=get("layer-panel");
    panel.open=true;
    jumpToTool(panel,panel.querySelector("summary"));
  };
  get("show-measurement").onclick=()=>jumpToTool(get("measure-panel"),get("measure-title"));
  get("zoom-in").onclick=()=>{stopCamera();clearHover();viewer.zoom(1.2);};
  get("zoom-out").onclick=()=>{stopCamera();clearHover();viewer.zoom(1/1.2);};
  get("touch-mode").onclick=()=>{
    const enabled=document.body.classList.toggle("touch-model");
    get("touch-mode").setAttribute("aria-pressed",String(enabled));
    get("touch-mode").textContent=t(enabled ? "恢复滑动" : "操作模型");
  };
  // Capture before the library consumes every wheel event. Plain wheel retains browser scrolling.
  get("molecule").addEventListener("wheel",event=>{
    event.stopImmediatePropagation();
    if(event.altKey){
      stopCamera();clearHover();
      event.preventDefault();
      viewer.zoom(Math.exp(-Math.max(-180,Math.min(180,event.deltaY))*.002));
    }
  },{capture:true,passive:false});
}
