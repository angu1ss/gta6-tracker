'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url='https://angu1ss.github.io/gta6-tracker/';
const version=process.argv[2];
(async()=>{
  const browser=await chromium.launch();
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const page=await context.newPage();
  try{
    const response=await page.goto(url,{waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200);
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null,{},{timeout:60000});
    const result=await page.evaluate(async()=>{
      const reg=await navigator.serviceWorker.ready;
      const manifest=await(await fetch('./manifest.webmanifest')).json();
      const worker=await(await fetch('./sw.js',{cache:'no-cache'})).text();
      return {scope:reg.scope,state:reg.active?.state,manifest,worker};
    });
    assert.equal(result.scope,url);assert.equal(result.state,'activated');
    assert.equal(result.manifest.scope,'./');assert.equal(result.manifest.start_url,'./');assert.equal(result.manifest.display,'standalone');
    assert.ok(result.worker.includes('gta6-tracker-v'+version));
    await page.locator('[data-panel="map"]').click();
    await page.waitForFunction(()=>/пакет z0–[56] · z\d+ · загружено/.test(document.getElementById('mapTileState').textContent),{},{timeout:60000});
    await context.setOffline(true);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-panel="map"]').click();
    await page.waitForFunction(()=>/пакет z0–[56] · z\d+ · загружено/.test(document.getElementById('mapTileState').textContent),{},{timeout:60000});
    console.log('Public PWA '+version+': active Service Worker, scope, manifest and offline reload verified at '+url);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
