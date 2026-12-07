// Run with playwright-core and a locally installed Chromium browser.
const assert = require('node:assert/strict');
const {resolve, join} = require('node:path');
const {pathToFileURL} = require('node:url');
const {mkdtemp, copyFile, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {chromium} = require('playwright-core');

async function scrollStory(page) {
  await page.click('#browse-models');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'collection-title');
  await page.locator('#story-start').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'story-title');
  for(const reducedMotion of ['reduce','no-preference']){
    await page.emulateMedia({reducedMotion});
    for(const [step,expected] of [[0,0],[.46,reducedMotion==='reduce'?0:14],[1,30],[2,60],[1,30]]){
      await page.evaluate(step=>{
        const mid=[...document.querySelectorAll('.story-notes article')].map(note=>{
          const box=note.getBoundingClientRect();
          return box.top+box.height/2;
        });
        const i=Math.min(1,Math.floor(step));
        scrollBy(0,mid[i]+(mid[i+1]-mid[i])*(step-i)-innerHeight*.52);
      },step);
      await page.waitForFunction(frame=>{
        const film=document.querySelector('.story-film');
        return film.dataset.frame===String(frame);
      },expected);
      assert.equal(await page.locator('.story-film canvas.story-image').count(),1);
      if(step===2) {
        const labels=page.locator('.story-labels');
        assert.ok(await labels.isVisible());
        assert.equal(await labels.evaluate(el=>getComputedStyle(el).opacity),'1');
      }
    }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.click('#language');
  assert.match(await page.locator('#story-title').innerText(),/Where does 2.666 Å come from/);
  await page.click('#story-measure');
  assert.match(await page.locator('#reading').innerText(),/2\.666/);
  assert.ok(await page.locator('#guide-dock #guide').isVisible());
  assert.equal(await page.locator('#guide-count').textContent(),'1 / 7');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'structure-title');
  assert.deepEqual(await page.evaluate(()=>endpoints.map(a=>[a.resn,a.resi,a.atom])),
    [['THR',203,'OG1'],['CRO',66,'OH']]);
  await page.goBack();
  await page.locator('#atlas').waitFor({state:'visible'});
  await page.click('#language');
}

async function desktop(page) {
  assert.equal(await page.locator('a[href^="http"],link[href^="http"],script[src^="http"]').count(), 0);
  assert.ok(await page.locator('#atlas').isVisible());
  for(const [i,expected] of ['4.874','5.035'].entries()){
    await page.locator('.study-row').nth(i).click();
    assert.equal(await page.locator('#structure').inputValue(),'1EMA');
    assert.ok((await page.locator('#reading').innerText()).includes(expected));
    await page.reload();
    assert.ok((await page.locator('#reading').innerText()).includes(expected));
    await page.click('#zoom-in');
    const view = await page.evaluate(()=>viewer.getView());
    await page.locator('#compare-options button').nth(1-i).click();
    assert.deepEqual(await page.evaluate(()=>viewer.getView()),view);
    const alternate=i===0 ? '5.035' : '4.874';
    assert.ok((await page.locator('#reading').innerText()).includes(alternate));
    assert.ok((await page.locator('#compare-result').innerText()).includes(i===0 ? '0.035' : '0.126'));
    await page.goBack();
    await page.locator('#atlas').waitFor({state:'visible'});
  }
  await page.click('#study-workbench');
  assert.equal(await page.locator('#structure').inputValue(),'1EMA');
  await page.selectOption('#structure','1M17');
  const layers=page.locator('#layer-panel'), summary=layers.locator('summary');
  assert.ok(await page.locator('#surface').isHidden());
  await page.click('#show-settings');
  assert.ok(await summary.evaluate(el=>el===document.activeElement));
  await page.click('#pocket-layers');
  await page.waitForFunction(()=>get('surface').checked && !get('surface-status').textContent && viewer.surfacesFinished());
  assert.equal(await page.locator('#guest-style').inputValue(),'ball');
  await page.uncheck('#surface');
  await summary.focus();
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('#surface').isHidden());
  await page.click('#show-measurement');
  assert.ok(await page.locator('#measure-title').evaluate(el=>el===document.activeElement));
  await page.evaluate(()=>scrollTo(0,0));
  await page.click('#guide-open');
  assert.ok(await page.locator('body > #guide').isVisible());
  for(let step=1;step<=7;step++){
    assert.equal(await page.locator('#guide-count').textContent(),step+' / 7');
    assert.ok(await page.evaluate(()=>{
      const pane=get('page-scroll').getBoundingClientRect(),guide=get('guide').getBoundingClientRect();
      const next=get('guide-next'),button=next.getBoundingClientRect();
      return pane.bottom<=guide.top && document.elementFromPoint(
        (button.left+button.right)/2,(button.top+button.bottom)/2)===next;
    }), 'guide remains separate and clickable at step '+step);
    assert.equal(await page.locator('.guide-target').count(),1);
    if(step<7) await page.click('#guide-next');
  }
  await page.click('#guide-back');
  assert.equal(await page.locator('#guide-count').textContent(),'6 / 7');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#guide').isHidden());
  assert.equal(await page.locator('.guide-target').count(),0);
  await page.evaluate(()=>scrollTo(0,0));
  await page.locator('#atlas-nav').focus();
  for (const id of ['lab-nav','guide-open','language','theme-toggle','structure','pocket','whole']) {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.id),id,'forward Tab');
  }
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#whole').getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'pocket');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#pocket').getAttribute('aria-pressed'),'true');
  for (const [id,count] of [['1M17',20],['1EMA',26],['1BRS',41]]) {
    await page.selectOption('#structure',id);
    await page.click('#toggle');
    const points = await page.evaluate(() => contacts.map(row =>
      viewer.modelToScreen(atomMap.get(row.residueAtom.serial))));
    for (const point of points) {
      await page.mouse.click(point.x,point.y);
      if (await page.locator('.residue[aria-pressed=true]').count()) break;
    }
    assert.equal(await page.locator('.residue[aria-pressed=true]').count(),1,id+' canvas pick');
    const dialog=page.locator('#contact-dialog');
    await dialog.waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.matches('.residue[aria-pressed=true]'));
    await page.mouse.move(0,0);
    assert.ok(await page.locator('#contact-atoms').isVisible());
    const rows = await page.locator('.residue').all();
    assert.equal(rows.length,count);
    for (const row of rows) {
      await row.click();
      await dialog.waitFor({state:'visible'});
      const value = await row.locator('.measure').innerText();
      assert.ok((await dialog.innerText()).includes(value));
      assert.ok(await page.locator('#close-contact').evaluate(el=>el===document.activeElement));
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>document.activeElement.matches('.residue[aria-pressed=true]'));
      assert.ok(await row.evaluate(el=>el===document.activeElement));
      assert.ok((await page.locator('#callout').textContent()).includes(value));
      assert.ok((await page.locator('#detail').innerText()).includes(value));
      const partner = await page.evaluate(() => selection.targetAtom);
      assert.ok((await page.locator('#contact-atoms').textContent()).includes(partner.name+' '+partner.number));
    }
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#export-png')]);
    assert.equal(download.suggestedFilename(),'Binding-Atlas-'+id+'.png');
    assert.equal(await download.failure(),null);
  }
}

async function resizeAndRecover(page) {
  await page.goto(page.url().split('#')[0]+'#1BRS');
  await page.click('#reset');
  const initial=await page.evaluate(()=>presetPose);
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(prior=>presetPose!==prior && encodeCamera()===presetPose,initial);
  const custom=await page.evaluate(()=>{
    viewer.zoom(1.2);
    return encodeCamera();
  });
  await page.setViewportSize({width:420,height:844});
  // Observe past the resize debounce so a delayed refit cannot mask a regression.
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>encodeCamera()),custom);
  const recovered=await page.evaluate(async()=>{
    const add=viewer.addSurface;
    try {
      viewer.addSurface=async()=>{throw Error('simulated surface failure')};
      get('surface').checked=true;
      await toggleSurface();
      const actual=viewer.getView(),expected=decodeCamera(presetPose);
      return !get('surface').checked && get('surface-status').textContent.length>0 &&
        actual.every((value,i)=>Math.abs(value-expected[i])<1e-6);
    } finally {viewer.addSurface=add;}
  });
  assert.ok(recovered,'failed surface returns to a usable preset');
  await page.click('#show-settings');
  await page.check('#surface');
  await page.waitForFunction(()=>get('surface').checked && !get('surface-status').textContent && viewer.surfacesFinished());
}

async function touch(browser,url) {
  const ctx = await browser.newContext({offline:true,viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await page.tap('#study-workbench');
    await page.selectOption('#structure','1M17');
    await page.evaluate(()=>scrollTo(0,0));
    const cdp = await ctx.newCDPSession(page);
    async function settleScroll() {
      await page.evaluate(async()=>{
        let previous=scrollY,stable=0;
        while(stable<8){
          await new Promise(requestAnimationFrame);
          if(scrollY===previous) stable++;
          else {stable=0;previous=scrollY;}
        }
      });
    }
    async function swipe() {
      await settleScroll();
      const box = await page.locator('#molecule').boundingBox();
      assert.ok(box, 'molecule has a layout box');
      const top = Math.max(0, box.y), bottom = Math.min(page.viewportSize().height, box.y + box.height);
      assert.ok(bottom - top > 140, 'swipe path fits in the visible stage');
      const x = box.x + box.width / 2, y = top + 100 + (bottom - top - 100) / 2;
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      for (let i=1;i<=8;i++) {
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+i*2,y:y-i*12}]});
        await page.evaluate(()=>new Promise(requestAnimationFrame));
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    const home = await page.evaluate(()=>viewer.getView());
    await swipe();
    await page.waitForFunction(()=>scrollY>20);
    assert.deepEqual(await page.evaluate(()=>viewer.getView()),home);
    await settleScroll();
    await page.tap('#touch-mode');
    assert.equal(await page.locator('#touch-mode').getAttribute('aria-pressed'),'true');
    const scroll = await page.evaluate(()=>scrollY);
    await swipe();
    await page.waitForFunction(q=>viewer.getView().slice(4).some((v,i)=>v!==q[i]),home.slice(4));
    assert.equal(await page.evaluate(()=>scrollY),scroll);
    await page.tap('#touch-mode');
    await page.evaluate(()=>scrollTo(0,0));
    await swipe();
    await page.waitForFunction(()=>scrollY>20);
    await page.setViewportSize({width:320,height:690});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  } finally { await ctx.close(); }
}

async function sceneTransitions(browser,url) {
  for(const fallback of [false,true]){
    const context=await browser.newContext({offline:true,viewport:{width:1200,height:840}});
    try {
      if(fallback) await context.addInitScript(()=>{
        Object.defineProperty(document,'startViewTransition',{value:undefined});
      });
      const page=await context.newPage();
      await page.goto(url);
      if(!fallback && !await page.evaluate(()=>Boolean(document.startViewTransition))) continue;
      const route=await page.evaluate(()=>{
        get('study-workbench').click();
        return [get('atlas').hidden,get('lab').hidden,document.documentElement.dataset.scene];
      });
      assert.deepEqual(route,[false,true,'forward'],'old scene survives until transition commits');
      await page.waitForFunction(()=>!get('lab').hidden && code==='1EMA');
      await page.waitForFunction(()=>!document.documentElement.dataset.scene);
      await page.click('#atlas-nav');
      await page.waitForFunction(()=>!get('atlas').hidden && !document.documentElement.dataset.scene);
      await page.goBack();
      await page.waitForFunction(()=>!get('lab').hidden && code==='1EMA');
    } finally {await context.close();}
  }
}

async function startupFallback(browser,url,javaScriptEnabled) {
  const context = await browser.newContext({offline:true,javaScriptEnabled});
  try {
    if (javaScriptEnabled) {
      await context.addInitScript(() => {
        const canvases=[HTMLCanvasElement,globalThis.OffscreenCanvas].filter(Boolean);
        for(const canvas of canvases) {
          const original=canvas.prototype.getContext;
          canvas.prototype.getContext=function(type,...args) {
            return type.includes('webgl') ? null : original.call(this,type,...args);
          };
        }
      });
    }
    const page = await context.newPage();
    await page.goto(url);
    const preview = page.locator('#startup-preview');
    assert.ok(await preview.isVisible());
    if (javaScriptEnabled) assert.match(await page.locator('#preview-status-en').innerText(),/unavailable/);
    const cards = await preview.locator('details').all();
    assert.equal(cards.length,3);
    for (const [i,card] of cards.entries()) {
      await card.locator('summary').click();
      assert.ok(await card.locator('li').first().isVisible());
      assert.equal(await card.locator('li').count(),[20,26,41][i]);
    }
  } finally { await context.close(); }
}

async function main() {
  const folder = await mkdtemp(join(tmpdir(),'binding-atlas-test-'));
  let browser;
  try {
    const single = join(folder,'index.html');
    await copyFile(resolve(__dirname,'../index.html'),single);
    const url = pathToFileURL(single).href;
    browser = await chromium.launch({
      ...(process.env.BROWSER_PATH ? {executablePath:process.env.BROWSER_PATH} : {channel:'msedge'}),
      args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']
    });
    const page = await browser.newPage({offline:true,viewport:{width:1440,height:960},reducedMotion:'reduce'});
    const errors=[], network=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url())) network.push(r.url());});
    await page.goto(url);
    await scrollStory(page);
    await desktop(page);
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    await resizeAndRecover(page);
    await page.close();
    await touch(browser,url);
    await sceneTransitions(browser,url);
    await startupFallback(browser,url,false);
    await startupFallback(browser,url,true);
    console.log('PASS: standalone offline HTML, 87 contacts, canvas picks, distance popups, PNG, touch scroll/rotate/scroll and 320px layout.');
  } finally {
    if(browser) await browser.close();
    await rm(folder,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
