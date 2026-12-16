import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

// Run after a production build. Loopback-only; never use a live account or database.
const origin = 'http://127.0.0.1:3194';
const userId = '33333333-3333-4333-8333-333333333333';
const user = {
  id: userId, aud: 'authenticated', role: 'authenticated', factors: [],
  email: 'seller@example.test', email_confirmed_at: new Date().toISOString(),
};
const now = Math.floor(Date.now() / 1000);
const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: userId, aud: 'authenticated', role: 'authenticated', email: user.email,
  aal: 'aal1', amr: [{ method: 'password', timestamp: now }], iat: now, exp: now + 3600,
  session_id: '44444444-4444-4444-8444-444444444444',
})}.sig`;
const profile = {
  public_id: '55555555-5555-4555-8555-555555555555', username: 'test_seller',
  display_name: 'Sample Seller', account_type: 'individual', account_status: 'active',
  governorate_slug: 'cairo', district_text: null, bio: null, favorite_racket: null,
  likes_count: 0, is_public: true, public_contact_consent: true, whatsapp_e164: '+201012345678',
  version: 1, contact_version: 1,
};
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
const items = Array.from({length:8}, (_, i) => ({
  ...listing, id: listing.id.slice(0,-1)+i, published_at: new Date().toISOString(),
  media_ids:[...listing.media_ids,'33333333-3333-4333-8333-333333333333'],
}));
const saved = new Set();
let swaps = 0;
let featured = false;
let rankedReads = 0;
const metrics = [];
const mock = http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  const url = req.url?.split('?')[0];
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  const data = raw ? JSON.parse(raw) : {};
  const send = (body) => res.end(JSON.stringify(body));
  if (url === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true, google: false } });
  if (url === '/auth/v1/user') return send(user);
  if (url === '/auth/v1/token') return send({
    access_token: token, token_type: 'bearer', expires_in: 3600,
    expires_at: now + 3600, refresh_token: 'synthetic_only', user,
  });
  if (url === '/rest/v1/rpc/get_my_profile_bundle') return send(profile);
  if (url === '/rest/v1/rpc/get_my_account_deletion_request') return send(null);
  if (url === '/rest/v1/rpc/record_listing_metric') {
    metrics.push(data);
    return send(null);
  }
  if (url === '/rest/v1/rpc/get_listing_contact') {
    return send({title: listing.title, phone: profile.whatsapp_e164});
  }
  if (url === '/rest/v1/rpc/get_public_listing') return send(items.find(item => item.id === data.p_listing));
  if (url === '/rest/v1/rpc/browse_featured_listings') {
    rankedReads++;
    if (!featured) return send(null); // Missing migration must fall back to organic results.
    const extra = Array.from({length:10}, (_, i) => ({...items[i%8], id: listing.id.slice(0,-2)+'2'+i}));
    return send({items:[...items, ...extra],total:18,featured_count:3,snapshot:Date.now()});
  }
  if (url === '/rest/v1/rpc/search_public_listings') return send({items,total:items.length});
  if (url === '/rest/v1/rpc/search_swappable_listings') {
    assert.equal(data.p_zone,'sheikh_zayed');
    assert.equal(data.p_offer,undefined);
    swaps++;
    return send({items:[],total:0});
  }
  if (url === '/rest/v1/rpc/get_saved_listings') {
    return send(items.filter(item=>saved.has(item.id)).map(item=>({listing_id:item.id,item})));
  }
  if (url === '/rest/v1/rpc/set_listing_saved') {
    if (data.p_saved) saved.add(data.p_listing);
    else saved.delete(data.p_listing);
    return send(data.p_saved);
  }
  res.statusCode = 404;
  return send(null);
});
await new Promise((resolve) => mock.listen(3193, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3194', '--hostname', '127.0.0.1'], {
  windowsHide: true, stdio: 'ignore',
  env: { ...process.env, FEATURED_ADS_ENABLED: '1', PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3193',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_synthetic_only' },
});
let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(origin + '/en/auth/signin')).status; } catch { return 0; }
  }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  });
  const page = await browser.newPage();
  const errors = [];
  // Never contact a real third party. Only inspect the loopback redirect and intercept navigation.
  await page.context().route('https://wa.me/**', route => route.fulfill({ status: 200, body: 'synthetic handoff' }));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /missing_message|hydration/i.test(message.text())) errors.push(message.text());
  });
  const mediaRequests = new Map();
  await page.route('**/api/media/**', (route) => {
    const url = new URL(route.request().url());
    mediaRequests.set(url.href, (mediaRequests.get(url.href) ?? 0) + 1);
    const portrait = url.pathname.endsWith(listing.media_ids[0]);
    const [width, height] = portrait ? [90, 160] : [160, 90];
    return route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'Cache-Control': 'private, no-cache' },
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#456759"/><circle cx="45" cy="45" r="20" fill="#ab5852"/></svg>`,
    });
  });
  const cards = page.locator('.feed-post-card');
  const heart = cards.first().locator('.feed-post-heart-btn');
  await page.goto(origin + '/en');
  await heart.click();
  await page.waitForURL(/\/en\/auth\/signin/);
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('SyntheticPassword123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL(/\/en\/account/);
  await mkdir('.cache/feed-review', {recursive:true});
  for(const [width, height, locale] of [[1440,900,'en'],[390,844,'en'],[360,800,'ar'],[768,1024,'ar']]){
    await page.setViewportSize({width,height});
    mediaRequests.clear();
    await page.goto(origin+'/'+locale+'?governorate=giza&zone=sheikh_zayed');
    await expect(cards).toHaveCount(8);
    const firstCard = cards.first();
    const gallery = firstCard.locator('.feed-post-gallery');
    const photo = gallery.locator('img');
    const backdrop = gallery.locator('.feed-post-backdrop');
    await expect(backdrop).toBeVisible();
    await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
    await expect(gallery.locator('img')).toHaveCount(1);
    await expect(photo).toHaveCSS('object-fit', 'contain');
    assert.equal(await backdrop.evaluate(el => el.height), 48);
    const portraitUrl = await photo.evaluate(el => el.currentSrc);
    assert.equal(mediaRequests.get(portraitUrl), 1, 'A portrait and its backdrop use one media request');
    const header = await firstCard.locator('.feed-post-header').boundingBox();
    const media = await gallery.boundingBox();
    const title = await firstCard.locator('.feed-post-title').boundingBox();
    const card = await firstCard.boundingBox();
    assert(header.y + header.height <= media.y && media.y + media.height <= title.y,
      'Seller and actions come before media, product title comes after it');
    assert(title.x - card.x >= 14, 'Text keeps padded alignment on desktop and mobile');
    assert(Math.abs(media.x - card.x) <= 1 && Math.abs(media.width - card.width) <= 1,
      'Photo uses the full width of the Feed post');
    await expect(gallery).toHaveCSS('border-radius', '18px');
    await expect(gallery).toHaveCSS('overflow', 'hidden');
    if (width <= 390) {
      assert(Math.abs(media.width / media.height - 10 / 7) < 0.015,
        'Phone gallery width does not add unnecessary scroll height');
    }
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 24, 43)');
    await expect(page.locator('body')).toHaveCSS('background-image', /linear-gradient.*rgb\(41, 71, 174\)/);
    await expect(page.locator('.site-header')).toHaveCSS('background-image', /linear-gradient/);
    await expect(page.locator('#marketplace-search')).toHaveCSS('background-color', 'rgb(35, 55, 117)');
    await expect(firstCard).toHaveCSS('border-left-width', '0px');
    await expect(firstCard).toHaveCSS('border-right-width', '0px');
    await expect(firstCard).toHaveCSS('border-radius', '0px');
    await expect(firstCard).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    assert(await firstCard.evaluate(el => {
      const before = getComputedStyle(el, '::before');
      const after = getComputedStyle(el, '::after');
      const copy = el.querySelector('.feed-post-title').getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return before.height === '1px' && before.top === '0px'
        && after.height === '1px' && after.bottom === '0px'
        && Math.abs(parseFloat(before.left) - (copy.left - box.left)) <= 1
        && Math.abs(parseFloat(after.right) - (box.right - copy.right)) <= 1;
    }), 'Top and bottom divider widths align with the inset text');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    await gallery.locator('.feed-post-dot').nth(1).click();
    await expect(photo).toHaveClass(/is-loaded/);
    await expect(gallery.locator('.feed-post-dot').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(backdrop).toBeHidden();
    await gallery.locator('.feed-post-dot').first().click();
    await expect(backdrop).toBeVisible();
    await page.screenshot({path:'.cache/feed-review/'+width+'.png'});
    if (width <= 390) {
      const contact = firstCard.locator('.feed-post-whatsapp');
      await contact.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
      const nav = await page.locator('.mobile-bottom-nav').boundingBox();
      const action = await contact.boundingBox();
      assert(action.y + action.height < nav.y, 'When scrolled into view, WhatsApp clears the floating nav');
      assert(await contact.evaluate(el => {
        const box = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      }), 'WhatsApp hit target is not covered');
    }
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed','true');
    assert(saved.has(items[0].id));
    await page.reload();
    await expect(heart).toHaveAttribute('aria-pressed','true');
    if(width===1440) {
      await expect(page.locator('.feed-sidebar-right .feed-saved-item')).toHaveCount(1);
      await expect(page.locator('.feed-cat-btn svg')).toHaveCount(5);
    } else {
      await page.locator('.feed-saved-mobile-btn.has-saved').click();
      await expect(page.getByRole('dialog').locator('.feed-saved-item')).toHaveCount(1);
      await page.keyboard.press('Escape');
    }
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed','false');
    assert.equal(saved.size,0);
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed','true');
    saved.clear();
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect(heart).toHaveAttribute('aria-pressed','false');
    const post=cards.nth(5);
    await post.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForTimeout(500);
    const before=await page.evaluate(()=>scrollY);
    await post.locator('.feed-post-gallery').click();
    await page.waitForURL('**/equipment/*');
    await expect(page.locator('body')).toHaveCSS('background-image', 'none');
    await expect(page.locator('.site-header')).toHaveCSS('background-image', 'none');
    await page.waitForTimeout(400);
    await page.goBack();
    await cards.first().waitFor();
    await page.waitForTimeout(850);
    const after=await page.evaluate(()=>scrollY);
    console.log(width,'scroll',before,after);
    assert(Math.abs(after-before) <= 2, 'restore feed position after detail view');
    if(width===1440){
      await page.locator('.feed-sidebar-left input[type=checkbox]').first().click();
      await expect.poll(()=>swaps).toBeGreaterThan(0);
      await expect(page).toHaveURL(/zone=sheikh_zayed&offer=swap/);
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(origin + '/en');
  await page.locator('[data-view-target="grid"]').click();
  await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-image', /linear-gradient/);
  await expect(page.locator('.site-header')).toHaveCSS('background-image', /linear-gradient/);
  assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--marketplace-indigo-search-surface').trim()), '#233775');
  await expect(page.locator('#marketplace-search')).toHaveCSS('background-color', 'rgb(35, 55, 117)');
  const gridCard = page.locator('.grid-workspace .listing-card').first();
  await expect(gridCard).toHaveCSS('border-inline-start-width', '0px');
  const gridPhoto = gridCard.locator('.public-photo');
  await expect(gridPhoto).toHaveCSS('border-radius', '18px');
  await expect(gridPhoto.locator('.card-photo-img')).toHaveCSS('object-fit', 'contain');
  if (process.env.GRID_CAPTURE_PATH) {
    await expect(gridPhoto.locator('.card-photo-img')).toHaveClass(/is-loaded/);
    await page.screenshot({path:process.env.GRID_CAPTURE_PATH,animations:'disabled'});
  }
  await expect(page.getByRole('heading', { name: 'Feed', exact: true })).toBeVisible();
  await expect(page.getByText(/Rock Your Game|Find gear for your next match/i)).toHaveCount(0);
  await page.locator('[data-view-target="feed"]').click();
  await expect(page.locator('body')).toHaveCSS('background-image', /linear-gradient/);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await expect(page.locator('body')).toHaveCSS('background-image', 'none');
  await page.goto(origin + '/en');
  await expect(cards).toHaveCount(8);
  const firstContact = cards.first().locator('.feed-post-whatsapp');
  const href = await firstContact.getAttribute('href');
  const count = kind => metrics.filter(metric => metric.p_kind === kind).length;
  assert.equal(count('whatsapp_click'), 0, 'Rendering never logs button activations');
  const analyticsPath = '/api/analytics/listings/' + items[0].id + '/whatsapp-click';
  assert.equal((await page.request.get(origin + analyticsPath)).status(), 405);
  assert.equal((await page.request.post(origin + analyticsPath, {headers: {Origin: 'https://example.invalid'}})).status(), 400);
  assert.equal((await page.request.get(origin + href, {maxRedirects: 0})).status(), 302);
  await expect.poll(() => count('contact')).toBe(1);
  assert.equal(count('whatsapp_click'), 0, 'A raw URL request counts only as a redirect');
  // Trigger a scripted event without navigating, then verify no activation was posted.
  await firstContact.evaluate(el => {
    el.addEventListener('click', e => e.preventDefault(), {once: true});
    el.click();
  });
  assert.equal(count('whatsapp_click'), 0);
  await firstContact.focus();
  await firstContact.press('Enter');
  await expect.poll(() => count('whatsapp_click')).toBe(1);
  await expect.poll(() => count('contact')).toBe(2);
  assert(metrics.some(metric => metric.p_listing === items[0].id && metric.p_kind === 'whatsapp_click'));
  await page.goBack();
  await firstContact.click();
  await expect.poll(() => count('whatsapp_click')).toBe(2);
  await expect.poll(() => count('contact')).toBe(3);
  featured = true;
  saved.clear();
  for (const [width, locale] of [[1440,'en'],[390,'ar']]) {
    await page.setViewportSize({width,height:900});
    await page.goto(origin+'/'+locale+'?category=shoes');
    const promoted = page.locator('[data-featured] article');
    await expect(promoted).toHaveCount(3);
    await expect(cards).toHaveCount(15);
    const reads = rankedReads;
    const save = promoted.first().getByRole('button', { name: /^(Remove from saved|Save post|إزالة من المحفوظات|حفظ الإعلان)$/ });
    await save.click();
    await expect(save).toHaveAttribute('aria-pressed','true');
    for (const view of ['feed','grid']) {
      if (view === 'grid') await page.locator('[data-view-target="grid"]:visible, [data-view-option="grid"]:visible').click({timeout:5000});
      await expect(page.locator('[data-marketplace-view="'+view+'"]')).toBeVisible();
      await expect(save).toHaveAttribute('aria-pressed','true');
      assert.deepEqual(await promoted.evaluateAll(nodes=>nodes.map(n=>n.dataset.listingId)),items.slice(0,3).map(i=>i.id));
      await expect(page.locator('article[data-listing-id="'+items[0].id+'"]')).toHaveCount(1);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.locator('[data-featured]').screenshot({path:'.cache/feed-review/featured-'+locale+'-'+view+'.png'});
    }
    assert.equal(rankedReads, reads);
    await save.click();
    await expect(save).toHaveAttribute('aria-pressed','false');
    await page.locator('[data-view-target="feed"]:visible, [data-view-option="feed"]:visible').click({timeout:5000});
    await expect(cards).toHaveCount(15);
  }
  const before = rankedReads;
  for (const query of ['sort=low','q=shoes']) {
    await page.goto(origin+'/en?'+query);
    await expect(cards).toHaveCount(8);
    await expect(page.locator('[data-featured]')).toHaveCount(0);
  }
  assert.equal(rankedReads, before);
  assert.deepEqual(errors,[]);
  console.log('PASS responsive card layout, one portrait request, landscape/gallery controls, safe contact, save flow and swap filters');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve=>mock.close(resolve));
}
