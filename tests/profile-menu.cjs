const assert=require('node:assert/strict');
const path=require('node:path');
module.exports=async function profileMenuChecks(page,label){
  const viewport=page.viewportSize(),wasDark=await page.locator('body').evaluate(body=>body.classList.contains('dark'));
  await page.locator('#nav a[href="#lab"]').click();
  for(const width of [320,393,412,448,915,1440])for(const dark of [false,true]){
    await page.setViewportSize({width,height:915});
    if(await page.locator('body').evaluate(body=>body.classList.contains('dark'))!==dark)await page.locator('#themeToggle').click();
    const profile=page.locator('.topbar .compact-profile'),summary=profile.locator('summary');
    await summary.click();
    const menu=profile.locator('.lab-hero');
    await menu.waitFor();
    await menu.locator('h2').evaluate(element=>element.textContent='Welcome, a researcher with a long display name');
    const bounds=await menu.evaluate(element=>{
      const box=element.getBoundingClientRect(),style=getComputedStyle(element);
      const children=[...element.children].filter(child=>child.getClientRects().length).map(child=>child.getBoundingClientRect());
      return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,width:box.width,
        opaque:style.backgroundColor!=='transparent'&&!style.backgroundColor.endsWith(', 0)'),
        border:parseFloat(style.borderTopWidth)>0,
        fits:element.scrollWidth<=element.clientWidth+1,
        stacked:children.every((child,index)=>index===0||child.top>=children[index-1].bottom-1),
        fields:[...element.querySelectorAll('input,button,label,p,h2')].filter(child=>child.getClientRects().length).every(child=>{
          const r=child.getBoundingClientRect();return r.left>=box.left-1&&r.right<=box.right+1;
        })};
    });
    assert.ok(bounds.width>=260,'Profile popup has its own readable width');
    assert.ok(bounds.left>=0&&bounds.right<=width+1&&bounds.top>=0&&bounds.bottom<=915+1,'Menu stays inside '+width+' '+dark);
    assert.ok(bounds.opaque&&bounds.border&&bounds.fits&&bounds.stacked&&bounds.fields,'Opaque menu, contained text and no overlapping rows');
    assert.ok(await menu.getByRole('button',{name:'Save name',exact:true}).evaluate(button=>button.getBoundingClientRect().height>=44));
    await summary.press('Escape');
    assert.equal(await profile.getAttribute('open'),null);
    assert.equal(await summary.evaluate(element=>element===document.activeElement),true);
    await summary.click();
    await page.locator('#pageTitle').click();
    assert.equal(await profile.getAttribute('open'),null,'Outside tap closes the profile menu');
    if(width===412&&dark&&label==='administrator'){
      await summary.click();
      await menu.screenshot({path:path.resolve(__dirname,'../.codex-attachments/ui-tools/trog-profile-pixel9-dark.png')});
      await summary.click();
    }
  }
  await page.setViewportSize(viewport);
  if(await page.locator('body').evaluate(body=>body.classList.contains('dark'))!==wasDark)await page.locator('#themeToggle').click();
  console.log('PASS '+label+' profile menu at Pixel 9/other phone and desktop widths in both themes: opaque background, no text overlap, contained fields and outside/Escape dismissal');
};
