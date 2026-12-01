const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

async function inspectFrame() {
  const box = get('molecule').getBoundingClientRect();
  const points = viewer.modelToScreen(viewer.selectedAtoms({atom:'CA'}));
  const error = ['x','y'].map((axis,i) => {
    const origin = i ? box.top + scrollY : box.left + scrollX;
    const size = i ? box.height : box.width;
    const mean = points.reduce((sum,p)=>sum+p[axis],0)/points.length;
    return 100*Math.abs((mean-origin)/size-.5);
  });
  const image = new Image();
  image.src = viewer.pngURI();
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width=image.width;
  canvas.height=image.height;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0);
  const {width,height}=canvas;
  const pixels=ctx.getImageData(0,0,width,height).data;
  let left=width,right=-1,top=height,bottom=-1;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=4*(y*width+x);
    if(Math.max(Math.abs(pixels[i]-pixels[0]),Math.abs(pixels[i+1]-pixels[1]),Math.abs(pixels[i+2]-pixels[2]))<=12) continue;
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  return {visible:right-left>width*.1 && bottom-top>height*.1,
    margins:[left/width,(width-right-1)/width,top/height,(height-bottom-1)/height].map(v=>100*v),error};
}

async function check(width,id) {
  const browser=await chromium.launch({
    ...(process.env.BROWSER_PATH ? {executablePath:process.env.BROWSER_PATH} : {channel:'msedge'}),
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']
  });
  try {
    const page=await browser.newPage({offline:true,viewport:{width,height:width===320?690:width===390?844:960}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href+'#'+id+'?surface=1');
    await page.waitForFunction(()=>!document.body.classList.contains('starting') &&
      get('surface').checked && get('surface-status').textContent==='' && viewer.surfacesFinished() && !cameraFrame);
    const frame=await page.evaluate(inspectFrame);
    assert.deepEqual(errors,[]);
    assert.ok(frame.visible,'blank stage');
    assert.ok(Math.min(...frame.margins)>=7.8,'edge clearance '+frame.margins);
    assert.ok(Math.max(...frame.error)<=3,'center error '+frame.error);
    return frame;
  } finally {await browser.close();}
}

(async()=>{
  for(const width of [1440,1280,390,320]) {
    for(const id of (width===1280 ? ['1BRS'] : ['1BRS','1EMA','1M17'])) {
      const count=id==='1BRS' && width!==320 ? 20 : 1;
      for(let run=1;run<=count;run++) {
        const frame=await check(width,id);
        if(run===1 || run===count) console.log(width,id,run+'/'+count,JSON.stringify(frame));
      }
    }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
