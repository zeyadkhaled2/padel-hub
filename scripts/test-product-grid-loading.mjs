import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

// Run after npm run build. Both servers bind to loopback and use synthetic data only.

const listing = {
  id: '11111111-1111-4111-8111-111111111111', title: 'Synthetic streaming shoes', category: 'shoes', status: 'active',
  brand_slug: 'adidas', brand_custom: null, model: 'Barricade', description: 'Synthetic browser fixture',
  governorate_slug: 'giza', district_text: null, condition: 'used', condition_disclosure: 'Synthetic wear',
  offer_type: 'sale', price_egp: 3200, is_negotiable: false, swap_preference: null,
  racket_damage_repair_disclosure: null, racket_year: null, racket_shape: null, racket_weight_grams: null,
  racket_purchase_date: null, shoe_size_eu: 44.5, balls_quantity_packaging: null, balls_availability_note: null,
  last_confirmed_available_at: null, media_ids: ['22222222-2222-4222-8222-222222222222'],
  seller: {display_name:'Synthetic seller',username:'synthetic',account_type:'individual'},
};
let pending=[];
const mock=http.createServer(async (req,res)=>{
  if(req.url==='/rest/v1/rpc/get_public_listing') {
    req.resume();
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify(listing));
    return;
  }
  if(req.url==='/rest/v1/rpc/get_public_profile') {
    req.resume();
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({
      public_id:'55555555-5555-4555-8555-555555555555',
      ...listing.seller, governorate_slug:'giza', district_text:null, bio:null,
      favorite_racket:null, items:[listing], total:1,
    }));
    return;
  }
  if(req.url==='/rest/v1/rpc/search_public_listings') {
    const chunks=[];
    for await (const chunk of req) chunks.push(chunk);
    const search=JSON.parse(Buffer.concat(chunks).toString());
    // Related gear uses a category-only default search. Do not stall the detail page.
    if (search.p_category === listing.category && !search.p_query && !search.p_sort && !search.p_governorate) {
      res.writeHead(200,{'content-type':'application/json'});
      res.end(JSON.stringify({items:[listing],total:1}));
      return;
    }
    pending.push(res);
  }
  else {res.writeHead(404);res.end();}
});
await new Promise(resolve=>mock.listen(3191,'127.0.0.1',resolve));
const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--port','3192','--hostname','127.0.0.1'],{
  windowsHide:true,stdio:'ignore',env:{...process.env,PADELHUB_APP_ORIGIN:'http://127.0.0.1:3192',PADELHUB_SUPABASE_URL:'http://127.0.0.1:3191',PADELHUB_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic_only',PADELHUB_SUPABASE_SERVICE_ROLE_KEY:''},
});
let browser;
const release=(mode='results')=>{
  const responses=pending; pending=[];
  for(const res of responses){res.writeHead(mode==='error'?400:200,{'content-type':'application/json'});res.end(JSON.stringify(mode==='error'?{code:'XX000',message:'Synthetic error'}:{items:mode==='empty'?[]:[listing],total:mode==='empty'?0:1}));}
};
try {
  await expect.poll(async()=>{try{return (await fetch('http://127.0.0.1:3192/en/about',{signal:AbortSignal.timeout(1500)})).status;}catch{return 0;}},{timeout:30000}).toBe(200);
  browser=await chromium.launch({
    channel:process.env.PLAYWRIGHT_CHANNEL || undefined,
    executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
  });
  const page=await browser.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.route('**/api/media/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>'}));
  await mkdir('.cache/skeletons',{recursive:true});
  for(const locale of ['en','ar'])for(const width of [390,768,1440]){
    listing.seller.account_type = locale === 'en' ? 'business' : 'individual';
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(`http://127.0.0.1:3192/${locale}?q=${locale}-${width}-dark`,{waitUntil:'commit'});
    await expect(page.locator('.product-grid-loading')).toBeVisible();
    await expect(page.locator('.product-skeleton')).toHaveCount(6);
    await expect(page.locator('.hero')).toBeVisible();
    await expect(page.locator('#marketplace-search-input')).toBeVisible();
    await expect(page.locator('#desktop-marketplace-search-input, .browse-toolbar, .browse-filter-rail')).toHaveCount(0);
    const sell=page.locator('.hero a.hero-cta');
    await expect(sell).toHaveAttribute('data-slot','button');
    await expect(sell).toHaveAttribute('href','/'+locale+'/account/listings');
    expect(await sell.getAttribute('type')).toBeNull();
    await expect(page.locator('#equipment-heading')).toHaveCount(1);
    const search=page.locator('#marketplace-search');
    await expect(search.locator('button[type=submit]')).toHaveAttribute('data-slot','button');
    if(width>=768) {
      expect(await search.locator('button[type=submit]').evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await sell.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('status')).toHaveText(locale==='en'?'Loading equipment…':'جارٍ تحميل المعدات…');
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(page.locator('.product-grid-loading a, .product-grid-loading button, .product-grid-loading input')).toHaveCount(0);
    await expect.poll(()=>pending.length).toBeGreaterThan(0);
    await page.locator('.market-section').scrollIntoViewIfNeeded();
    await page.screenshot({path:`.cache/skeletons/${locale}-${width}-dark.png`});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    release();
    await expect(page.locator('.product-grid-loading')).toHaveCount(0);
    await expect(page.getByRole('heading',{name:listing.title})).toBeVisible();
    await expect(page.locator('.listing-card .card-seller-chip')).toContainText(listing.seller.display_name);
    await expect(page.locator('.listing-card .card-seller-badge')).toHaveCount(0);
    await expect(page.locator('.listing-card .is-condition-used')).toBeHidden();
    if (width===1440) {
      const layout=await page.locator('.listing-grid').evaluate(grid=>{
        const css=getComputedStyle(grid);
        const results=grid.closest('.market-section');
        const heading=results.querySelector('.section-heading').getBoundingClientRect();
        const search=document.querySelector('.search-panel').getBoundingClientRect();
        return {
          columns:css.gridTemplateColumns.trim().split(/\s+/).length,
          cardGap:css.columnGap,
          headingGap:Math.round(grid.getBoundingClientRect().top-heading.bottom),
          resultsGap:Math.round(results.getBoundingClientRect().top-search.bottom),
        };
      });
      expect(layout).toEqual({columns:3,cardGap:'20px',headingGap:20,resultsGap:24});
    }
    if (locale==='en' && width!==768) {
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      await page.screenshot({path:`.cache/skeletons/restored-home-${width}.png`});
    }
    console.log('PASS skeleton -> products',locale,width,'dark');
  }
  for(const mode of ['empty','error']){
    await page.goto(`http://127.0.0.1:3192/en?q=${mode}`,{waitUntil:'commit'});
    await expect(page.locator('.product-grid-loading')).toBeVisible();
    await expect.poll(()=>pending.length).toBeGreaterThan(0);
    release(mode);
    await expect(page.locator('.product-grid-loading')).toHaveCount(0);
    await expect(page.locator(mode==='empty'?'.empty-state:visible':'.market-section [role=alert]:visible')).toHaveCount(1);
    console.log('PASS skeleton ->',mode);
  }
  // The original desktop search, filter sheet, and sort share one results stream.
  await page.setViewportSize({width:1440,height:900});
  const input=page.locator('#marketplace-search-input');
  await input.fill('fixture gear');
  await input.press('Enter');
  await expect(page).toHaveURL(/q=fixture\+gear/);
  await expect(page.locator('.product-grid-loading')).toBeVisible();
  await expect.poll(()=>pending.length).toBeGreaterThan(0);release();
  await expect(page.getByRole('heading',{name:listing.title})).toBeVisible();

  await page.locator('#marketplace-search').getByRole('button',{name:/^Filters/}).click();
  const filters=page.getByRole('dialog',{name:'Refine your search'});
  await expect(filters).toBeVisible();
  await filters.getByRole('button',{name:'Padel shoes',exact:true}).click();
  await filters.locator('select[name=governorate]').selectOption('giza');
  await filters.getByRole('button',{name:'Apply filters'}).click({noWaitAfter:true});
  await expect(page).toHaveURL(/q=fixture\+gear&category=shoes&governorate=giza/);
  await expect(page.locator('.product-grid-loading')).toBeVisible();
  await expect.poll(()=>pending.length).toBeGreaterThan(0);release();
  await expect(page.getByRole('heading',{name:listing.title})).toBeVisible();
  await page.locator('#marketplace-search').getByRole('button',{name:'Sort by',exact:true}).click();
  await page.getByRole('option',{name:'Price: low to high',exact:true}).click();
  await expect(page).toHaveURL(/category=shoes&governorate=giza&sort=low/);
  await expect.poll(()=>pending.length).toBeGreaterThan(0);release();
  await expect(page.getByRole('heading',{name:listing.title})).toBeVisible();
  await expect(page.locator('.section-heading-meta .category-link')).toHaveAttribute('href','/en#equipment-heading');
  console.log('PASS original desktop hero, three-column grid, shared buttons, search, filters, and sorting');
  await page.locator('.listing-card-link').click();
  await expect(page.getByRole('heading',{level:1,name:listing.title})).toBeVisible();
  const whatsapp=page.locator('a.detail-whatsapp-cta');
  await expect(whatsapp).toHaveAttribute('data-slot','button');
  await expect(whatsapp).toHaveAttribute('href',/\/api\/contact\//);
  await expect(whatsapp).toHaveCSS('background-color','rgb(20, 101, 71)');
  await whatsapp.hover();
  await expect(whatsapp).toHaveCSS('background-color','rgb(20, 101, 71)');
  await expect(page.locator('.detail-highlights-strip')).toContainText('seller reported');
  await expect(page.locator('.mobile-contact-bar')).toBeHidden();
  const panelGaps = () => page.locator('.detail-pdp-details').evaluate((details) => {
    const panelRects = [...details.children].map((el) => el.getBoundingClientRect());
    return panelRects.slice(1).map((current, index) =>
      Math.round(current.top - panelRects[index].bottom));
  });
  expect(await panelGaps()).toEqual([24, 24, 24, 24]);
  expect(await page.evaluate(() => {
    const gallery = document.querySelector('.detail-pdp-media').getBoundingClientRect();
    const details = document.querySelector('.detail-pdp-details').getBoundingClientRect();
    return Math.round(details.top - gallery.bottom);
  })).toBe(24);
  await page.screenshot({path:'.cache/skeletons/storefront-v2-detail-desktop.png'});

  await page.setViewportSize({width:390,height:844});
  await page.locator('.detail-whatsapp-cta').scrollIntoViewIfNeeded();
  await expect(page.locator('.mobile-contact-bar')).toBeHidden();
  await page.locator('footer').scrollIntoViewIfNeeded();
  await expect(page.locator('.mobile-contact-bar')).toBeVisible();
  await expect(page.locator('.mobile-contact-cta')).toHaveCSS('background-color','rgb(20, 101, 71)');
  const galleryImage=page.locator('.gallery-main-image').first();
  await expect(galleryImage).toHaveCSS('object-fit','contain');
  const imageBox=await galleryImage.boundingBox();
  const frameBox=await page.locator('.gallery-stage').boundingBox();
  expect(imageBox.height).toBeCloseTo(frameBox.height,0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await panelGaps()).toEqual([16, 16, 16, 16]);
  await page.screenshot({path:'.cache/skeletons/storefront-v2-detail-mobile.png'});
  await page.locator('.detail-back-link').click();
  await expect(page).toHaveURL(/category=shoes&governorate=giza/);
  release();
  await expect(page.locator('.browse-filter-rail')).toBeHidden();
  await page.locator('.search-panel').getByRole('button',{name:/^Filters/}).click();
  await expect(page.getByRole('dialog',{name:'Refine your search'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('http://127.0.0.1:3192/en/auth/signin',{waitUntil:'domcontentloaded'});
  const signIn=page.locator('button.auth-submit-button:visible');
  await expect(signIn).toHaveAttribute('type','submit');
  await expect(signIn).toHaveAttribute('data-slot','button');
  // Fresh navigation starts at the top; history and anchors get their own position.
  const root='http://127.0.0.1:3192';
  await page.goto(root+'/en/about',{waitUntil:'domcontentloaded'});
  const terms=page.locator('footer a[href="/en/terms"]');
  await terms.scrollIntoViewIfNeeded();
  const aboutY=await page.evaluate(()=>window.scrollY);
  expect(aboutY).toBeGreaterThan(200);
  await terms.click();
  await expect(page).toHaveURL(root+'/en/terms');
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(root+'/en/about');
  await expect.poll(async()=>Math.abs((await page.evaluate(()=>window.scrollY))-aboutY)).toBeLessThanOrEqual(20);
  await page.goForward();
  await expect(page).toHaveURL(root+'/en/terms');
  await page.locator('footer a[href="/en/about#support"]').click();
  await expect(page).toHaveURL(root+'/en/about#support');
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(200);
  await expect(page.locator('#support')).toBeInViewport();

  await page.goto(root+'/en',{waitUntil:'commit'});
  await expect.poll(()=>pending.length).toBeGreaterThan(0);release();
  await expect(page.getByRole('heading',{name:listing.title})).toBeVisible();
  await page.evaluate(()=>window.scrollTo({top:250,behavior:'instant'}));
  const browseY=await page.evaluate(()=>window.scrollY);
  expect(browseY).toBeGreaterThan(150);
  await page.locator('a.card-photo-link').first().click();
  await expect(page.getByRole('heading',{level:1,name:listing.title})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
  await page.locator('.detail-back-link').click();
  await expect(page).toHaveURL(root+'/en');
  await expect.poll(async()=>{
    release();
    return await page.getByRole('heading',{name:listing.title}).isVisible();
  }).toBe(true);
  await expect.poll(async()=>Math.abs((await page.evaluate(()=>window.scrollY))-browseY)).toBeLessThanOrEqual(10);
  // Use a touch viewport and intercept the click locally; never open the seller's WhatsApp.
  const touch = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  touch.on('pageerror', e => errors.push(e.message));
  await touch.route('**/api/media/**', route => route.fulfill({
    contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>',
  }));
  for (const locale of ['en', 'ar']) for (const width of [320, 390, 768]) {
    await touch.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    listing.seller.account_type = locale === 'en' ? 'business' : 'individual';
    await touch.goto(root + '/' + locale + '/equipment/' + listing.id);
    await expect(touch.locator('.detail-seller-name')).toHaveText(listing.seller.display_name);
    await expect(touch.locator('.detail-seller-type')).toHaveCount(0);
    const cta = touch.locator('.mobile-contact-cta');
    const inline = touch.locator('.detail-whatsapp-cta');
    await inline.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(cta).toBeHidden();
    await touch.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect(cta).toBeVisible();
    for (const [inset, clearance] of [[0, 32], [34, 42]]) {
      await touch.evaluate(inset => {
        document.documentElement.style.setProperty('--detail-safe-bottom', `${inset}px`);
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      }, inset);
      const metrics = await cta.evaluate(el => {
        const button = el.getBoundingClientRect();
        const footer = document.querySelector('.site-footer');
        const footerLinks = [...footer.querySelectorAll('a')].filter(link => link.getClientRects().length);
        const bar = el.closest('aside').getBoundingClientRect();
        const details = document.querySelector('.detail-pdp-grid').getBoundingClientRect();
        const center = document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2);
        return {
          height: button.height,
          clearance: window.innerHeight - button.bottom,
          footerClear: footerLinks.every(link => link.getBoundingClientRect().bottom <= bar.top),
          gap: Math.round(footer.getBoundingClientRect().top - details.bottom),
          hit: el.contains(center),
          noOverflow: document.documentElement.scrollWidth <= innerWidth,
        };
      });
      expect(metrics.height).toBeGreaterThanOrEqual(48);
      expect(metrics.clearance).toBeGreaterThanOrEqual(clearance);
      expect(metrics.gap).toBe(24);
      expect(metrics.hit && metrics.footerClear && metrics.noOverflow).toBe(true);
    }
    await cta.evaluate(el => el.addEventListener('click', (event) => {
      event.preventDefault();
      el.setAttribute('data-test-tapped', el.getAttribute('href'));
    }, { once: true }));
    await cta.tap();
    await expect(cta).toHaveAttribute('data-test-tapped', '/api/contact/' + listing.id + '?locale=' + locale);
    console.log('PASS safe-area clearance, footer reachability and touch hit:', locale, width);
  }
  for (const locale of ['en','ar']) {
    listing.seller.account_type = locale === 'en' ? 'business' : 'individual';
    await touch.goto(root + '/' + locale + '/@' + listing.seller.username);
    await expect(touch.locator('.storefront-header h1')).toHaveText(listing.seller.display_name);
    await expect(touch.locator('.storefront-header .condition, .storefront-business-note')).toHaveCount(0);
    await expect(touch.locator('.storefront-listings .listing-card .card-seller-name')).toHaveText(listing.seller.display_name);
  }
  console.log('PASS seller identity preserved without Personal or Business pills');
  await touch.close();

  listing.status = 'sold';
  listing.condition_disclosure = null;
  listing.description = null;
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(root + '/ar/equipment/' + listing.id);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.detail-status-banner')).toBeVisible();
    await expect(page.locator('.detail-whatsapp-cta, .mobile-contact-bar')).toHaveCount(0);
    const gap = width >= 1024 ? 24 : 16;
    expect(await panelGaps()).toEqual([gap, gap]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  console.log('PASS detail panel spacing in EN and AR, including sold listings without optional sections');
  console.log('PASS browse, buttons, page top, cross-page anchor, and Back restoration; page errors:',errors);
  expect(errors).toEqual([]);
} finally {
  release('error'); await browser?.close();app.kill();mock.closeAllConnections();await new Promise(resolve=>mock.close(resolve));
}
