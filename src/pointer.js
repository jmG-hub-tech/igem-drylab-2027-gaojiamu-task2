// Both canvases are small, pointer-transparent overlays in CSS pixels.
function installPointerOptics() {
  const trail=get("pointer-optic"), impact=get("pointer-press");
  const ink=trail.getContext("2d"), field=impact.getContext("2d");
  if(!ink || !field) return;

  const size=304, center=size/2;
  const finePointer=matchMedia("(hover:hover) and (pointer:fine)");
  const surfaces="body,main,header,footer,#atlas,#lab,.study,.study-intro,.study-data,.study-figure,.collection,.collection-head,#cards,.story,.story-heading,.story-notes,.story-notes article,.analysis-grid";
  const colors={
    dark:{line:"171,200,255",edge:"255,213,143",core:"255,248,227",pit:"2,7,24"},
    light:{line:"71,102,221",edge:"168,82,22",core:"75,54,95",pit:"26,42,121"}
  };
  const alpha=(rgb,a)=>"rgba("+rgb+","+a+")";
  const clamp=v=>Math.max(0,Math.min(1,v));
  const enabled=()=>finePointer.matches && !reducedMotion.matches && !document.hidden && !stageIsFullscreen();
  let frame=0,pointer=null,trace=[],press=null,visible=false;

  function place(canvas,x,y) {
    canvas.style.transform="translate3d("+Math.round(x-center)+"px,"+Math.round(y-center)+"px,0)";
    canvas.hidden=false;
  }

  function hide() {
    cancelAnimationFrame(frame);
    frame=0;pointer=press=null;trace=[];visible=false;
    trail.hidden=impact.hidden=true;
  }

  function prepare() {
    const dpr=Math.min(2,window.devicePixelRatio||1);
    for(const [canvas,context] of [[trail,ink],[impact,field]]) {
      canvas.width=canvas.height=size*dpr;
      context.setTransform(dpr,0,0,dpr,0,0);
      context.lineCap="round";
      context.lineJoin="round";
    }
  }

  function drawTrail(now) {
    ink.clearRect(0,0,size,size);
    if(!pointer) return false;
    const {x,y,palette,interactive}=pointer;
    trace=trace.filter(p=>now-p.time<190 && Math.hypot(p.x-x,p.y-y)<123);
    place(trail,x,y);
    for(let i=1;i<trace.length;i++) {
      const a=trace[i-1],b=trace[i];
      const life=1-clamp((now-a.time)/190);
      const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1;
      const ax=center+a.x-x,ay=center+a.y-y,bx=center+b.x-x,by=center+b.y-y;
      ink.strokeStyle=alpha(palette.line,life*.21);
      ink.lineWidth=5.5*life;
      ink.beginPath();ink.moveTo(ax,ay);ink.lineTo(bx,by);ink.stroke();
      ink.strokeStyle=alpha(palette.core,life*.83);
      ink.lineWidth=.8+life*.65;
      ink.beginPath();ink.moveTo(ax,ay);ink.lineTo(bx,by);ink.stroke();
      const offset=2.2*life;
      ink.strokeStyle=alpha(palette.edge,life*.65);
      ink.lineWidth=.85;
      ink.beginPath();ink.moveTo(ax-dy/length*offset,ay+dx/length*offset);
      ink.lineTo(bx-dy/length*offset,by+dx/length*offset);ink.stroke();
    }
    // Keep the system pointer visible. Draw only a small offset diffraction mark.
    const r=interactive ? 5 : 3;
    ink.lineWidth=1.25;
    ink.strokeStyle=alpha(palette.edge,.88);
    ink.beginPath();ink.moveTo(center+8,center+8+r);ink.lineTo(center+8,center+8);
    ink.lineTo(center+8+r,center+8);ink.stroke();
    ink.fillStyle=alpha(palette.line,.9);
    ink.fillRect(center+12+r,center+12+r,1.5,1.5);
    return trace.length>0;
  }

  function drawPress(now) {
    if(!press) return false;
    const elapsed=now-press.start, released=press.up!==null;
    const recovery=released ? Math.max(0,now-Math.max(press.up,press.start+105)) : 0;
    if(recovery>585){impact.hidden=true;press=null;return false;}
    const palette=press.palette;
    const weight=(1-Math.exp(-elapsed/26))*Math.exp(-recovery/158)*Math.cos(recovery/58);
    const decay=Math.exp(-recovery/220);
    const wave=recovery/585;
    place(impact,press.x,press.y);
    field.clearRect(0,0,size,size);
    field.save();
    field.translate(center,center);
    // The soft occlusion, opposed rim lights and bowed grid describe one depression.
    field.scale(1,.8);
    const shadow=field.createRadialGradient(-17,-12,5,0,0,105);
    shadow.addColorStop(0,alpha(palette.pit,.76*Math.abs(weight)));
    shadow.addColorStop(.52,alpha(palette.pit,.48*Math.abs(weight)));
    shadow.addColorStop(1,alpha(palette.pit,0));
    field.fillStyle=shadow;
    field.fillRect(-110,-110,220,220);
    function warp(x,y) {
      const r=Math.hypot(x,y);
      const pull=Math.exp(-r*r/3900)*weight;
      return [x*(1-.46*pull),y*(1-.48*pull)+27*pull];
    }
    for(let offset=-90;offset<=90;offset+=15) {
      for(const vertical of [false,true]) {
        field.beginPath();
        for(let along=-108;along<=108;along+=6) {
          const [x,y]=vertical ? warp(offset,along) : warp(along,offset);
          if(along===-108) field.moveTo(x,y);
          else field.lineTo(x,y);
        }
        const fade=1-Math.abs(offset)/117;
        const grid=vertical ? field.createLinearGradient(0,-108,0,108) : field.createLinearGradient(-108,0,108,0);
        grid.addColorStop(0,alpha(palette.line,0));
        grid.addColorStop(.49,alpha(palette.line,.62*decay*fade));
        grid.addColorStop(1,alpha(palette.line,0));
        field.strokeStyle=grid;
        field.lineWidth=.75;
        field.stroke();
      }
    }
    const ridge=56+49*Math.sqrt(wave)-8*weight;
    field.lineWidth=1.5;
    field.strokeStyle=alpha(palette.edge,.94*decay);
    field.beginPath();
    field.ellipse(0,2,ridge,ridge*.76,-.17,.11,Math.PI*.8);field.stroke();
    field.strokeStyle=alpha(palette.line,.76*decay);
    field.beginPath();
    field.ellipse(0,1,ridge-3,ridge*.71,-.17,Math.PI*1.08,Math.PI*1.87);field.stroke();
    for(let i=0;i<13;i++) {
      const angle=i*2.39996+.4, r=30+(i%4)*13+50*wave;
      const x=Math.cos(angle),y=Math.sin(angle),length=3+(i%3)*2+wave*5;
      field.strokeStyle=alpha(i%3 ? palette.line : palette.edge,.74*decay);
      field.lineWidth=i%3 ? 1 : 1.6;
      field.beginPath();field.moveTo(x*r,y*r);
      field.lineTo(x*(r+length),y*(r+length));field.stroke();
    }
    field.restore();
    return !released && elapsed<260 || released;
  }

  function paint(now) {
    frame=0;
    if(!enabled()){hide();return;}
    const moving=drawTrail(now);
    const pulsing=drawPress(now);
    if(moving || pulsing) schedule();
  }

  function schedule(){if(!frame) frame=requestAnimationFrame(paint);}
  function paletteFor(target) {
    return colors[document.documentElement.dataset.theme==="dark" ||
      target.closest(".study,.card-media,.story-film,.stage") ? "dark" : "light"];
  }
  addEventListener("pointermove",event=>{
    if(event.pointerType!=="mouse" || !enabled()) return;
    if(!visible) {prepare();visible=true;}
    const now=performance.now();
    const {clientX:x,clientY:y,target}=event;
    if(!trace.length && pointer && Math.hypot(pointer.x-x,pointer.y-y)<36)
      trace.push({x:pointer.x,y:pointer.y,time:now-16});
    trace.push({x,y,time:now});
    if(trace.length>22) trace.shift();
    pointer={x,y,palette:paletteFor(target),interactive:!!target.closest("button,a,summary,select")};
    schedule();
  },{passive:true});

  addEventListener("pointerdown",event=>{
    if(event.pointerType!=="mouse" || event.button!==0 || !enabled() || !event.target.matches(surfaces)) return;
    if(!visible) {prepare();visible=true;}
    press={x:event.clientX,y:event.clientY,palette:paletteFor(event.target),start:performance.now(),up:null};
    schedule();
  },{passive:true,capture:true});
  function release() {
    if(press && press.up===null){press.up=performance.now();schedule();}
  }
  addEventListener("pointerup",release,{passive:true,capture:true});
  addEventListener("pointercancel",release);
  addEventListener("scroll",()=>{press=null;impact.hidden=true;},{passive:true});
  document.documentElement.addEventListener("pointerleave",hide);
  addEventListener("blur",hide);
  document.addEventListener("visibilitychange",hide);
  document.addEventListener("fullscreenchange",hide);
  reducedMotion.addEventListener("change",hide);
  finePointer.addEventListener("change",hide);
}
