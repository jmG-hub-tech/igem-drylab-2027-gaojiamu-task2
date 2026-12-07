// Optional authoring step. Use the built offline page and the browser test dependencies.
const {createRequire}=require('node:module');
const {resolve,join}=require('node:path');
const {chromium}=createRequire(resolve(__dirname,'../tests/package.json'))('playwright-core');
const {pathToFileURL}=require('node:url');
const {writeFile,mkdtemp,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {execFileSync}=require('node:child_process');

async function render(){
  const root=resolve(__dirname,'..');
  const folder=await mkdtemp(join(tmpdir(),'gfp-frames-'));
  let browser;
  try {
    browser=await chromium.launch({...(process.env.BROWSER_PATH ? {executablePath:process.env.BROWSER_PATH} : {channel:'msedge'}),
      args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page=await browser.newPage({offline:true,viewport:{width:660,height:440},reducedMotion:'reduce'});
    await page.goto(pathToFileURL(join(root,'index.html')).href+'#1EMA');
    await page.evaluate(()=>{
      const stage=document.createElement('div');
      stage.style.cssText='position:fixed;left:0;top:0;width:660px;height:440px;z-index:10000';
      document.body.append(stage);
      const scene=$3Dmol.createViewer(stage,{backgroundColor:'#132338',antialias:true,orthographic:true});
      const model=scene.addModel(config.pdb,'pdb');
      const thr={chain:'A',resi:203},cro=config.target;
      const pair=contacts.find(r=>r.residueAtom.number===203);
      const ends=[pair.residueAtom.serial,pair.targetAtom.serial];
      const [a,b]=ends.map(serial=>model.selectedAtoms({serial})[0]);
      const focus={or:[thr,cro]};
      const pose=(sel,zoom,angle)=>{
        scene.zoomTo(sel);
        scene.zoom(zoom);
        scene.setView([...scene.getView().slice(0,4),...config.rotation]);
        scene.rotate(angle,'y');
        return scene.getView();
      };
      const poses=[pose({},1.12,-20),pose(focus,1.28,-28),pose(focus,1.52,-52)];
      window.drawFrame=async i=>{
        const half=i<15?0:1;
        let u=(i-half*15)/15;
        u=u*u*(3-2*u);
        const v=poses[half].map((x,j)=>x+(poses[half+1][j]-x)*u);
        const norm=Math.hypot(...v.slice(4));
        for(let j=4;j<8;j++) v[j]/=norm;
        const progress=(half+u)/2;
        scene.setStyle({}, {});
        if(progress<.97) scene.setStyle({not:cro},{cartoon:{color:0x86b3ed,opacity:.91*(1-progress)**2,thickness:.32}});
        for (const [sel,col] of [[cro,0xf4ba61],[thr,0x70dbcb]]) {
          scene.addStyle(sel,{stick:{radius:.14,color:col},sphere:{scale:.195,color:col}});
        }
        scene.removeAllShapes();
        if(progress>.5){
          const start=toPoint(a),finish=toPoint(b),fraction=(progress-.5)*2;
          for(const key of ['x','y','z']) finish[key]=start[key]+(finish[key]-start[key])*fraction;
          scene.addCylinder({start,end:finish,radius:.044,color:0xfff6e6,dashed:true,dashLength:.17,gapLength:.14});
          for(const atom of [a,b]) scene.addSphere({center:toPoint(atom),radius:.29,color:0xfff6e6});
        }
        scene.setView(v);
        scene.render();
        const png=scene.pngURI();
        if(i<25) return png.split(',')[1];
        const canvas=document.createElement('canvas');
        canvas.width=660;canvas.height=440;
        const ctx=canvas.getContext('2d'), shot=new Image();
        shot.src=png;await shot.decode();
        ctx.drawImage(shot,0,0,660,440);
        const rect=stage.getBoundingClientRect();
        ctx.globalAlpha=(i-24)/6;
        ctx.font='600 20px Consolas, monospace';
        for(const [atom,label,side] of [[a,'THR 203 · OG1',-1],[b,'CRO 66 · OH',1]]){
          const projected=scene.modelToScreen(atom);
          const x=projected.x-rect.left-scrollX,y=projected.y-rect.top-scrollY;
          const labelWidth=ctx.measureText(label).width;
          const textX=side<0 ? Math.max(12,x-labelWidth-48) : Math.min(648-labelWidth,x+34);
          const textY=y+(side<0 ? -39 : 46);
          const bend=textX+(side<0 ? labelWidth : 0);
          ctx.lineWidth=1.5;ctx.strokeStyle='#c7d5df';ctx.beginPath();
          ctx.moveTo(x+side*5,y);ctx.lineTo(bend,textY+8);
          ctx.lineTo(textX+(side<0 ? 0 : labelWidth),textY+8);ctx.stroke();
          ctx.fillStyle='#17273c';ctx.fillRect(textX-2,textY-20,labelWidth+4,24);
          ctx.fillStyle='#fff4db';ctx.fillText(label,textX,textY);
        }
        return canvas.toDataURL('image/png').split(',')[1];
      };
      window.drawCover=i=>{
        if(i===0){
          stage.style.width='460px';stage.style.height='480px';scene.resize();
          scene.setBackgroundColor(0x18244d,0);
          scene.removeAllShapes();scene.setStyle({},{});
          scene.setStyle({not:cro},{cartoon:{color:0x93c8e3,thickness:.35,opacity:.89}});
          scene.setStyle(cro,{stick:{radius:.21,color:0xffba57},sphere:{scale:.26,color:0xffba57}});
          window.coverPose=pose({},1.30,0);
        }
        scene.setView(window.coverPose);
        scene.rotate(-26*(1-i/32)**2,'y');
        scene.render();
        return scene.pngURI().split(',')[1];
      };
    });
    for(let i=0;i<31;i++){
      const png=await page.evaluate(i=>window.drawFrame(i),i);
      await writeFile(join(folder,i+'.png'),Buffer.from(png,'base64'));
    }
    for(let i=0;i<=32;i++){
      const png=await page.evaluate(i=>window.drawCover(i),i);
      await writeFile(join(folder,'cover'+i+'.png'),Buffer.from(png,'base64'));
    }
    const pack=[
      'from pathlib import Path','from PIL import Image','import sys',
      'folder=Path(sys.argv[1])','sheet=Image.new("RGB",(660*6,440*6),"#132338")',
      'for i in range(31):','    with Image.open(folder/f"{i}.png") as frame:',
      '        frame=frame.resize((660,440), Image.Resampling.LANCZOS)','        sheet.paste(frame.convert("RGB"),((i%6)*660,(i//6)*440))',
      'sheet.save(sys.argv[2],quality=82,method=6)',
      'frames=[Image.open(folder/f"cover{i}.png").convert("RGBA") for i in range(33)]',
      'boxes=[im.getchannel("A").getbbox() for im in frames]',
      'box=(min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes))',
      'frames=[im.crop(box) for im in frames]',
      'frames[0].save(Path(sys.argv[2]).with_name("1EMA-turn.webp"),save_all=True,append_images=frames[1:],duration=65,loop=1,quality=79,method=4)'
    ].join('\n');
    execFileSync('python',['-c',pack,folder,join(root,'src/previews/1EMA-sequence.webp')]);
  } finally {
    if(browser) await browser.close();
    await rm(folder,{recursive:true,force:true});
  }
}
render().catch(error=>{console.error(error);process.exitCode=1;});
