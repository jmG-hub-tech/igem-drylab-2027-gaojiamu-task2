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
    const page=await browser.newPage({offline:true,viewport:{width:660,height:440},deviceScaleFactor:2,reducedMotion:'reduce'});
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
      // Keep the same chromophore oxygen in one screen position throughout the shot.
      const anchor={x:660*.615,y:440*.465};
      const basis=[{x:0,y:0,z:0},{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}];
      function pinAnchor(view) {
        scene.setView(view);
        const rect=stage.getBoundingClientRect();
        const p=scene.modelToScreen(b);
        const [o,...axes]=scene.modelToScreen(basis);
        const scale=axes.reduce((sum,axis)=>sum+(axis.x-o.x)**2,0);
        const dx=rect.left+scrollX+anchor.x-p.x,dy=rect.top+scrollY+anchor.y-p.y;
        axes.forEach((axis,i)=>{view[i]+=(dx*(axis.x-o.x)+dy*(axis.y-o.y))/scale;});
        scene.setView(view);
      }
      window.drawFrame=(i,steps)=>{
        const half=i<steps?0:1;
        let u=(i-half*steps)/steps;
        u=u*u*(3-2*u);
        const v=poses[half].map((x,j)=>x+(poses[half+1][j]-x)*u);
        const norm=Math.hypot(...v.slice(4));
        for(let j=4;j<8;j++) v[j]/=norm;
        const progress=(half+u)/2;
        scene.setStyle({}, {});
        const fade=Math.max(0,(progress-.17)/.83);
        if(fade<.98) scene.setStyle({not:cro},{cartoon:{color:0x94bdf2,opacity:.94*(1-fade)**2,thickness:.32}});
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
        pinAnchor(v);
        scene.render();
        const rect=stage.getBoundingClientRect();
        return {
          png:scene.pngURI().split(',')[1],
          points:[a,b].map(atom=>{
            const p=scene.modelToScreen(atom);
            return [p.x-rect.left-scrollX,p.y-rect.top-scrollY].map(x=>Number(x.toFixed(2)));
          })
        };
      };
    });
    const points=[], steps=30;
    for(let i=0;i<=2*steps;i++){
      const frame=await page.evaluate(([i,steps])=>window.drawFrame(i,steps),[i,steps]);
      points.push(frame.points);
      await writeFile(join(folder,i+'.png'),Buffer.from(frame.png,'base64'));
    }
    const output=join(root,'src/previews');
    const pack=[
      'from pathlib import Path','from PIL import Image','import sys',
      'folder,output=map(Path,sys.argv[1:])',
      'tiles=sorted(folder.glob("*.png"),key=lambda p:int(p.stem))',
      'for part in range((len(tiles)+8)//9):',
      '    sheet=Image.new("RGB",(3600,2400),"#132338")',
      '    for i in range(9):',
      '        path=folder/f"{part*9+i}.png"',
      '        if not path.exists(): break',
      '        with Image.open(path) as frame:',
      '            assert frame.width>=1200, frame.size',
      '            frame=frame.convert("RGB").resize((1200,800), Image.Resampling.LANCZOS)',
      '            sheet.paste(frame,((i%3)*1200,(i//3)*800))',
      '    sheet.save(output/f"1EMA-sequence-{part}.webp",quality=94,method=6)'
    ].join('\n');
    execFileSync('python',['-c',pack,folder,output]);
    await writeFile(join(output,'1EMA-points.json'),JSON.stringify(points)+'\n');
  } finally {
    if(browser) await browser.close();
    await rm(folder,{recursive:true,force:true});
  }
}
render().catch(error=>{console.error(error);process.exitCode=1;});
