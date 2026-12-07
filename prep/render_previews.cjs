// Generate high-density offline thumbnails from the prepared PDB coordinates.
const {createRequire}=require('node:module');
const {resolve,join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {writeFile,mkdtemp,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {execFileSync}=require('node:child_process');
const {chromium}=createRequire(resolve(__dirname,'../tests/package.json'))('playwright-core');

async function render() {
  const root=resolve(__dirname,'..');
  const temp=await mkdtemp(join(tmpdir(),'atlas-previews-'));
  let browser;
  try {
    browser=await chromium.launch({
      ...(process.env.BROWSER_PATH ? {executablePath:process.env.BROWSER_PATH} : {channel:'msedge'}),
      args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']
    });
    const page=await browser.newPage({
      offline:true,viewport:{width:800,height:550},deviceScaleFactor:2,reducedMotion:'reduce'
    });
    await page.goto(pathToFileURL(join(root,'index.html')).href+'#1M17');
    await page.evaluate(()=>{
      const stage=document.createElement('div');
      stage.style.cssText='position:fixed;inset:0;z-index:10000';
      document.body.append(stage);
      const scene=$3Dmol.createViewer(stage,{antialias:true,orthographic:true});
      scene.setBackgroundColor('#142036',0);
      window.renderCard=code=>{
        const structure=data.structures[code];
        scene.removeAllModels();
        const model=scene.addModel(structure.pdb,'pdb');
        const [host,target,angle]={
          '1M17':['#91aef3','#ffc479',14],
          '1EMA':['#c5e4ff','#ffd079',-20],
          '1BRS':['#63bcd7','#f3ad9a',10]
        }[code];
        model.setStyle({not:structure.target},{cartoon:{color:host,thickness:.31,opacity:code==='1EMA' ? .94 : 1}});
        model.setStyle(structure.target,code==='1BRS'
          ? {cartoon:{color:target,thickness:.31}}
          : {stick:{color:target,radius:.19},sphere:{color:target,scale:.23}});
        scene.zoomTo();
        scene.setView([...scene.getView().slice(0,4),...structure.rotation]);
        scene.rotate(angle,'vy');
        const bounds=()=>{
          const points=scene.modelToScreen(model.selectedAtoms({}));
          const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
          return [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];
        };
        const [left,right,top,bottom]=bounds();
        scene.zoom(Math.min(stage.clientWidth*.76/(right-left),stage.clientHeight*.76/(bottom-top)));
        const [x1,x2,y1,y2]=bounds();
        const [origin,...axes]=scene.modelToScreen([{x:0,y:0,z:0},{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}]);
        const view=scene.getView(),scale=axes.reduce((sum,p)=>sum+(p.x-origin.x)**2,0);
        const dx=(stage.clientWidth-x1-x2)/2,dy=(stage.clientHeight-y1-y2)/2;
        axes.forEach((p,i)=>{view[i]+=(dx*(p.x-origin.x)+dy*(p.y-origin.y))/scale;});
        scene.setView(view);
        scene.render();
        return scene.pngURI().split(',')[1];
      };
    });
    for(const code of ['1M17','1EMA','1BRS']) {
      const path=join(temp,code+'.png');
      await writeFile(path,Buffer.from(await page.evaluate(id=>window.renderCard(id),code),'base64'));
      execFileSync('python',['-c',[
        'from PIL import Image','import sys','im=Image.open(sys.argv[1]).convert("RGBA")',
        'assert im.size == (1600, 1100) and im.getchannel("A").getextrema() == (0,255)',
        'im.save(sys.argv[2], "WEBP", quality=94, method=6)'
      ].join('\n'),path,join(root,'src','previews',code+'.webp')]);
      console.log(code+' · 1600 × 1100');
    }
  } finally {
    if(browser) await browser.close();
    await rm(temp,{recursive:true,force:true});
  }
}
render().catch(err=>{console.error(err);process.exitCode=1;});
