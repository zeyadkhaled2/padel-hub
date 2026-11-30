import {chromium,expect} from '@playwright/test';
import fs from 'node:fs';
fs.mkdirSync('.cache/category-preview',{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
try{for(const locale of ['en','ar'])for(const theme of ['light','dark'])for(const width of [390,768,1440]){
const page=await browser.newPage({viewport:{width,height:1000},colorScheme:theme,hasTouch:width===390,isMobile:width===390});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(`http://127.0.0.1:3105/${locale}/preview/categories`);await page.locator(`.theme-switch input[value="${theme}"]`).check();
const cards=page.locator('main button');await expect(cards).toHaveCount(4);await page.locator('main img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
await expect(cards).toHaveText(locale==='en'?['Rackets','Balls','Shoes','Accessories']:['راكتات','كور','جزم','إكسسوارات']);
await page.mouse.move(0,0);await page.waitForTimeout(500);const before=await cards.first().boundingBox();
if(width>=1024){await cards.first().hover();await page.waitForTimeout(550);const after=await cards.first().boundingBox();expect(after.width).toBeGreaterThan(before.width*1.2);expect(await cards.first().locator('span').first().evaluate(e=>getComputedStyle(e).opacity)).toBe('0');}
await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
if(width===1440||width===390)await page.screenshot({path:`.cache/category-preview/${locale}-${theme}-${width}.png`,fullPage:true});
await cards.last().click();await expect(page.getByRole('status')).toContainText(locale==='en'?'Selected':'اخترت');expect(errors).toEqual([]);console.log('PASS',locale,theme,width);await page.close();}
const page=await browser.newPage({reducedMotion:'reduce'});await page.goto('http://127.0.0.1:3105/en/preview/categories');const card=page.locator('main button').first();await card.focus();await expect(card).toBeFocused();expect(await card.evaluate(e=>getComputedStyle(e).transitionDuration)).toBe('0s');console.log('PASS reduced motion and keyboard');
}finally{await browser.close();}
