const assert = require('node:assert/strict');

module.exports = async function checkInstallation(browser, origin) {
  for (const platform of ['android','iphone','standalone']) for (const scheme of ['light','dark']) {
    const context = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},
      isMobile:true,hasTouch:true,colorScheme:scheme,userAgent:platform==='iphone'
        ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
        : 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'});
    try {
      await context.route(/^https:\/\//,route=>route.abort());
      if(platform==='standalone') await context.addInitScript(()=>{
        const original=window.matchMedia.bind(window);
        window.matchMedia=query=>{const result=original(query);if(query==='(display-mode: standalone)')Object.defineProperty(result,'matches',{value:true});return result;};
      });
      const page=await context.newPage();
      await page.goto(origin+'/#events');await page.locator('#eventRows').waitFor();
      const install=page.getByRole('button',{name:'Install app',exact:true});
      if(platform==='standalone'){assert.equal(await install.count(),0);continue;}
      await install.click();
      const help=page.getByRole('dialog',{name:'Install TROG Desk'});
      await help.getByText(platform==='iphone'?'Add to Home Screen':'Add to Home screen',{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.equal(await page.locator('body').evaluate(body=>body.classList.contains('dark')),scheme==='dark');
      await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'trog-install-'+platform+'-'+scheme+'.png')});
      await page.keyboard.press('Escape');await help.waitFor({state:'detached'});
      await install.focus();assert.equal(await install.evaluate(el=>el===document.activeElement),true);
      if(platform==='android') {
        await page.evaluate(()=>{
          const event=new Event('beforeinstallprompt',{cancelable:true});
          window.installPromptCalls=0;
          event.prompt=async()=>{window.installPromptCalls++;return {outcome:'dismissed'};};
          event.userChoice=Promise.resolve({outcome:'dismissed'});
          dispatchEvent(event);
        });
        await install.click();await help.getByRole('status').getByText(/cancelled/).waitFor();
        assert.equal(await page.evaluate(()=>window.installPromptCalls),1);
        await page.keyboard.press('Escape');await install.click();await help.waitFor();
        assert.equal(await page.evaluate(()=>window.installPromptCalls),1);
        await page.keyboard.press('Escape');
        await page.evaluate(()=>{
          const event=new Event('beforeinstallprompt',{cancelable:true});
          event.prompt=async()=>{window.installPromptCalls++;return {outcome:'accepted'};};
          event.userChoice=Promise.resolve({outcome:'accepted'});dispatchEvent(event);
        });
        await install.click();assert.equal(await page.evaluate(()=>window.installPromptCalls),2);
        await page.evaluate(()=>dispatchEvent(new Event('appinstalled')));
        assert.equal(await install.count(),0);
      }
    } finally {await context.close();}
  }
  console.log('PASS install prompt, cancellation/retry, iPhone instructions, mobile fit and installed-app state');
};
