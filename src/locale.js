const english=JSON.parse(document.getElementById("english-messages").textContent);
let language="zh";
try { if(localStorage.getItem("binding-atlas.language")==="en") language="en"; } catch {}

function t(source,values={}) {
  const template=language==="en" ? english[source] ?? source : source;
  return template.replace(/\{(\w+)\}/g,(match,key)=>values[key] ?? match);
}

// Capture only original UI copy. Scientific data and user input are never traversed.
const staticCopy=[];
for(const root of document.querySelectorAll("header,main,#guide,#shortcut-help,title")) {
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  for(let node; (node=walker.nextNode());) {
    const source=node.data.trim();
    if(Object.hasOwn(english,source)) {
      const original=node.data;
      staticCopy.push(()=>{node.data=original.replace(source,()=>t(source));});
    }
  }
  for(const el of [root,...root.querySelectorAll("[aria-label],[title],[placeholder],[alt]")]) {
    for(const attr of ["aria-label","title","placeholder","alt"]) {
      const source=el.getAttribute(attr);
      if(source && Object.hasOwn(english,source)) staticCopy.push(()=>el.setAttribute(attr,t(source)));
    }
  }
}

function localizeShell() {
  document.documentElement.lang=language==="en" ? "en" : "zh-CN";
  for(const render of staticCopy) render();
  const button=document.getElementById("language");
  button.textContent=language==="en" ? "中文" : "EN";
  button.lang=language==="en" ? "zh-CN" : "en";
  button.setAttribute("aria-label",language==="en" ? "切换到中文" : "Switch to English");
  button.title=button.getAttribute("aria-label");
}

const notices=new Map();
function notifyText(id,source,values={}) {
  notices.set(id,{source,values});
  document.getElementById(id).textContent=t(source,values);
}

localizeShell();
document.getElementById("language").onclick=()=>{
  language=language==="en" ? "zh" : "en";
  try {localStorage.setItem("binding-atlas.language",language);} catch {}
  const savedNotices=new Map(notices);
  localizeShell();
  if(config) refreshLanguage();
  for(const [id,msg] of savedNotices) notifyText(id,msg.source,msg.values);
};
