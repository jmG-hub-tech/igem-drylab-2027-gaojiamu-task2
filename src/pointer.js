// Both canvases are small, pointer-transparent overlays in CSS pixels.
function installPointerOptics() {
  const trail=get("pointer-optic"), impact=get("pointer-press");
  const ink=trail.getContext("2d"), field=impact.getContext("2d");
  const localImpact=document.createElement("div");
  localImpact.id="pointer-press-local";
  localImpact.setAttribute("aria-hidden","true");
  if(!ink || !field) return;

  const size=304, center=size/2;
  const trailStyle={lifeMs:245,length:116,spacing:2.5,samples:42};
  const finePointer=matchMedia("(hover:hover) and (pointer:fine)");
  const colors={
    dark:{line:"171,200,255",edge:"255,213,143",core:"255,248,227",pit:"2,7,24"},
    light:{line:"71,102,221",edge:"168,82,22",core:"75,54,95",pit:"26,42,121"}
  };
  const alpha=(rgb,a)=>"rgba("+rgb+","+a+")";
  const clamp=v=>Math.max(0,Math.min(1,v));
  const enabled=()=>finePointer.matches && !reducedMotion.matches && !document.hidden;
  let frame=0,pointer=null,trace=[],press=null,visible=false;

  function place(canvas,x,y) {
    canvas.style.transform="translate3d("+(x-center)+"px,"+(y-center)+"px,0)";
    canvas.hidden=false;
  }

  function clearPress() {
    press=null;
    impact.hidden=true;
    if(localImpact.isConnected) {
      document.body.append(impact);
      localImpact.remove();
    }
  }

  function hide() {
    cancelAnimationFrame(frame);
    frame=0;pointer=null;trace=[];visible=false;
    trail.hidden=true;
    clearPress();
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

  function sweep(points, color, radius, side=0) {
    ink.beginPath();
    // One filled outline per layer prevents hard joins and overlapping segment caps.
    for(const direction of [1,-1]) {
      for(let i=0;i<points.length;i++) {
        const p=points[direction===1 ? i : points.length-1-i];
        const offset=(side+direction*radius)*p.weight;
        const x=p.x+p.nx*offset,y=p.y+p.ny*offset;
        if(i===0 && direction===1) ink.moveTo(x,y);
        else ink.lineTo(x,y);
      }
    }
    ink.closePath();
    ink.fillStyle=color;
    ink.fill();
  }

  function ribbon(samples, now) {
    const points=[samples[0]];
    const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,time:(a.time+b.time)/2});
    let a=samples[0];
    for(let i=1;i<samples.length;i++) {
      const b=samples[i],c=i+1<samples.length ? midpoint(b,samples[i+1]) : b;
      const count=Math.max(2,Math.min(14,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,c.x-b.x,c.y-b.y)/3)));
      for(let n=1;n<=count;n++) {
        const t=n/count,u=1-t;
        points.push({
          x:u*u*a.x+2*u*t*b.x+t*t*c.x,
          y:u*u*a.y+2*u*t*b.y+t*t*c.y,
          time:u*u*a.time+2*u*t*b.time+t*t*c.time
        });
      }
      a=c;
    }
    const last=points.length-1,head=points[last];
    let distance=0;
    const profile=[];
    for(let i=last;i>=0;i--) {
      const p=points[i],before=points[Math.max(0,i-1)],after=points[Math.min(last,i+1)];
      if(i<last) distance+=Math.hypot(after.x-p.x,after.y-p.y);
      const dx=after.x-before.x,dy=after.y-before.y,length=Math.hypot(dx,dy);
      const remaining=1-clamp(distance/trailStyle.length);
      const age=1-clamp((now-p.time)/trailStyle.lifeMs);
      const reach=remaining*remaining*(3-2*remaining);
      profile.push({
        x:center+p.x-head.x+2.5,y:center+p.y-head.y+2.5,
        nx:length ? -dy/length : 0,ny:length ? dx/length : 0,
        weight:reach*Math.sqrt(age)*Math.min(1,distance/7)
      });
      if(!age || !remaining) break;
    }
    return profile;
  }

  function drawTrail(now) {
    ink.clearRect(0,0,size,size);
    if(!pointer) return false;
    const {x,y,palette,interactive}=pointer;
    // Keep one expired sample so the curve can ease into a zero-width tail.
    while(trace.length>1 && now-trace[1].time>=trailStyle.lifeMs) trace.shift();
    place(trail,x,y);
    if(trace.length>1 && now-trace.at(-1).time<trailStyle.lifeMs) {
      const last=trace.at(-1),idle=1-clamp((now-last.time)/trailStyle.lifeMs);
      const samples=trace.slice();
      if(last.x!==x || last.y!==y) samples.push({x,y,time:last.time});
      if(samples.length>1) {
        const profile=ribbon(samples,now);
        sweep(profile,alpha(palette.line,.14*idle),6.1);
        sweep(profile,alpha(palette.line,.48*idle),3.5);
        sweep(profile,alpha(palette.core,.93*idle),1.6);
        sweep(profile,alpha(palette.edge,.83*idle),.85,3.45);
      }
    }
    // Keep the system pointer visible. Draw only a small offset diffraction mark.
    const r=interactive ? 5 : 3;
    ink.lineWidth=1.25;
    ink.strokeStyle=alpha(palette.edge,.88);
    ink.beginPath();ink.moveTo(center+8,center+8+r);ink.lineTo(center+8,center+8);
    ink.lineTo(center+8+r,center+8);ink.stroke();
    ink.fillStyle=alpha(palette.line,.9);
    ink.fillRect(center+12+r,center+12+r,1.5,1.5);
    return trace.length>1 && now-trace.at(-1).time<trailStyle.lifeMs;
  }

  function drawPress(now) {
    if(!press) return false;
    const local=press.host!==document.body;
    if(!local && stageIsFullscreen()){clearPress();return false;}
    const elapsed=now-press.start, released=press.up!==null;
    const recovery=released ? Math.max(0,now-Math.max(press.up,press.start+105)) : 0;
    if(recovery>585){clearPress();return false;}
    const palette=press.palette;
    const weight=(1-Math.exp(-elapsed/26))*Math.exp(-recovery/158)*Math.cos(recovery/58);
    const decay=Math.exp(-recovery/220);
    const wave=recovery/585;
    if(local) {
      const rect=localImpact.getBoundingClientRect();
      const width=localImpact.clientWidth,height=localImpact.clientHeight;
      if(!width || !height){clearPress();return false;}
      place(impact,(press.x-rect.left)*width/rect.width,(press.y-rect.top)*height/rect.height);
    } else place(impact,press.x,press.y);
    field.clearRect(0,0,size,size);
    field.save();
    field.translate(center,center);
    if(press.compact) {
      field.scale(.56,.56);
      field.globalAlpha=.7;
    }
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
    const moving=!stageIsFullscreen() && drawTrail(now);
    const pulsing=drawPress(now);
    if(moving || pulsing) schedule();
  }

  function schedule(){if(!frame) frame=requestAnimationFrame(paint);}
  function paletteFor(target) {
    return colors[document.documentElement.dataset.theme==="dark" ||
      target.closest(".study,.card-media,.story-film,.stage") ? "dark" : "light"];
  }
  addEventListener("pointermove",event=>{
    if(event.pointerType!=="mouse" || !enabled() || stageIsFullscreen()) return;
    if(!visible) {prepare();visible=true;}
    const now=performance.now();
    const {clientX:x,clientY:y,target}=event;
    if(trace.length && now-trace.at(-1).time>=trailStyle.lifeMs) trace=[];
    const inputs=event.getCoalescedEvents?.() || [];
    for(const input of [...inputs,event]) {
      const previous=trace.at(-1);
      const sample={x:input.clientX,y:input.clientY,time:Math.min(now,input.timeStamp)};
      if(!previous || Math.hypot(sample.x-previous.x,sample.y-previous.y)>=trailStyle.spacing) trace.push(sample);
    }
    if(trace.length>trailStyle.samples) trace.splice(0,trace.length-trailStyle.samples);
    pointer={x,y,palette:paletteFor(target),interactive:!!target.closest("button,a,summary,select")};
    schedule();
  },{passive:true});

  addEventListener("pointerdown",event=>{
    if(event.pointerType!=="mouse" || event.button!==0 || !enabled()) return;
    if(!visible) {prepare();visible=true;}
    const {target,clientX:x,clientY:y,pointerId}=event;
    const host=target.closest("#guide,dialog[open],#shortcut-help") ??
      (stageIsFullscreen() ? get("molecule").parentElement : document.body);
    clearPress();
    if(host!==document.body) {
      host.append(localImpact);
      localImpact.append(impact);
    }
    const compact=!!target.closest("button,a,input,select,textarea,label,summary,#guide,dialog");
    press={x,y,pointerId,host,compact,palette:paletteFor(target),start:performance.now(),up:null};
    schedule();
  },{passive:true,capture:true});
  addEventListener("pointermove",event=>{
    if(press && press.pointerId===event.pointerId && press.up===null &&
       Math.hypot(event.clientX-press.x,event.clientY-press.y)>8) clearPress();
  },{passive:true,capture:true});
  addEventListener("pointerup",event=>{
    if(press && press.pointerId===event.pointerId && press.up===null) {
      press.up=performance.now();
      schedule();
    }
  },{passive:true,capture:true});
  addEventListener("pointercancel",clearPress);
  addEventListener("wheel",clearPress,{passive:true,capture:true});
  document.documentElement.addEventListener("pointerleave",hide);
  addEventListener("blur",hide);
  document.addEventListener("visibilitychange",hide);
  document.addEventListener("fullscreenchange",hide);
  reducedMotion.addEventListener("change",hide);
  finePointer.addEventListener("change",hide);
}
