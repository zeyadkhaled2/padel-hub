import { localFixtureDb, localFixtureAppOrigin, setFixtureTheme } from './fixture-env';
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

test.use({ trace:'off', screenshot:'off', video:'off' }); // Never capture MFA setup secrets or session credentials.
test.skip(process.env.PADELHUB_AUTH_E2E !== '1', 'Local Auth and Storage required');
function operator(sql:string) {
  execFileSync('docker',['exec','-i',localFixtureDb(),'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:sql,stdio:['pipe','pipe','pipe']});
}
function pendingPageFor(listingId: string) {
  if (!/^[a-f0-9-]{36}$/.test(listingId)) throw new Error('Synthetic listing id required');
  const result=execFileSync('docker',['exec','-i',localFixtureDb(),'psql','-X','-At','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:`select ((position-1)/24)+1 from (select id,row_number() over(order by submitted_at nulls last,id) position from public.listings where status='pending') q where id='${listingId}';`,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
  if(!/^[1-9][0-9]*$/.test(result))throw new Error('Synthetic pending queue page unavailable');
  return result;
}
function reportPageFor(details: string) {
  if (!/^Synthetic (profile )?report [0-9]+[dm]$/.test(details)) throw new Error('Synthetic fixture required');
  const result=execFileSync('docker',['exec','-i',localFixtureDb(),'psql','-X','-At','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:`select ((position-1)/24)+1 from (select details,row_number() over(order by created_at,id) position from private.abuse_reports where status='open') q where details='${details}';`,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
  if(!/^[1-9][0-9]*$/.test(result))throw new Error('Synthetic report page unavailable');
  return result;
}
function totp(secret:string) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits=[...secret.toUpperCase().replace(/=+$/,'')].map(c=>alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
  const key=Buffer.from(bits.match(/.{8}/g)!.map(byte=>parseInt(byte,2)));
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const digest=createHmac('sha1',key).update(counter).digest();const offset=digest[19]&15;
  return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
test('real TOTP session, review photos, rejection, stale decision, approval and revocation', async ({page,browser},info)=>{
  test.setTimeout(240000);
  page.setDefaultTimeout(25000);
  const url=process.env.PADELHUB_SUPABASE_URL!;
  if(!['127.0.0.1','localhost'].includes(new URL(url).hostname))throw new Error('Local test only');
  const service=createClient(url,process.env.PADELHUB_SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  const suffix=`${Date.now()}${info.project.name==='mobile'?'m':'d'}`;
  const password='Local-admin-only-739!';const email=`admin-e2e-${suffix}@example.test`;
  // Isolated verified fixtures; email verification itself is covered by account.spec.ts.
  const admin=await service.auth.admin.createUser({email,password,email_confirm:true});
  const ownerEmail=`admin-owner-${suffix}@example.test`;
  const owner=await service.auth.admin.createUser({email:ownerEmail,password,email_confirm:true});
  if(admin.error||owner.error)throw new Error('Cannot create local fixtures');
  const actor=admin.data.user.id, ownerId=owner.data.user.id;
  const seller=createClient(url,process.env.PADELHUB_SUPABASE_PUBLISHABLE_KEY!,{auth:{persistSession:false}});
  await seller.auth.signInWithPassword({email:ownerEmail,password});
  const rpc=async(name:string,args:Record<string,unknown>={})=>{const r=await seller.rpc(name,args);if(r.error)throw new Error(`Fixture RPC ${name}: ${r.error.code}`);return r.data;};
  await rpc('create_seller_profile',{p_username:`a_${suffix}`,p_display_name:'Synthetic admin test owner',p_governorate_slug:'cairo'});
  await rpc('update_seller_profile',{p_expected_version:1,p_patch:{is_public:true}});
  await rpc('update_my_contact',{p_expected_profile_version:2,p_expected_contact_version:1,p_whatsapp_e164:'+201000000001',p_public_contact_consent:true});
  const draft=await rpc('create_listing_draft',{p_category:'balls'}); const id=draft.id;
  await rpc('update_listing_draft',{p_listing_id:id,p_expected_version:1,p_patch:{title:`Admin test balls ${suffix}`,brand_slug:'head',model:'Test',description:'Synthetic admin review fixture only.',governorate_slug:'cairo',condition:'new',condition_disclosure:'Sealed test pack',offer_type:'sale',price_egp:200,balls_quantity_packaging:'Three balls'}});
  const bytes=await sharp({create:{width:320,height:240,channels:3,background:'#245b38'}}).webp().toBuffer();
  const hash=createHash('sha256').update(bytes).digest('hex');
  let asset=''; let ballsVersion=2;
  for(let i=0;i<3;i++){
    const bAsset=randomUUID(), bAttempt=randomUUID();const manifest:Record<string,unknown>={};
    if(i===0)asset=bAsset;
    for(const variant of ['thumb','card','full']){const key=`processed/${bAsset}/${bAttempt}/${variant}.webp`;const upload=await service.storage.from('media-private').upload(key,bytes,{contentType:'image/webp'});if(upload.error)throw new Error('Fixture upload failed');manifest[variant]={key,sha256:hash,bytes:bytes.length};}
    const photo=await service.rpc('save_listing_photo',{p_owner:ownerId,p_listing:id,p_version:ballsVersion,p_asset:bAsset,p_attempt:bAttempt,p_mime:'image/webp',p_bytes:bytes.length*3,p_width:320,p_height:240,p_hash:hash,p_manifest:manifest});
    if(photo.error)throw new Error('Fixture attachment failed');
    ballsVersion++;
  }
  await rpc('submit_listing',{p_listing_id:id,p_expected_version:ballsVersion});

  // Pending racket fixture with optional specifications for admin review translation verification.
  const racketDraft=await rpc('create_listing_draft',{p_category:'rackets'}); const racketId=racketDraft.id;
  await rpc('update_listing_draft',{p_listing_id:racketId,p_expected_version:1,p_patch:{title:`Admin test racket ${suffix}`,brand_slug:'bullpadel',model:'Vertex 04',description:'Synthetic admin racket review fixture only.',governorate_slug:'cairo',condition:'used',condition_disclosure:'Clean frame',racket_damage_repair_disclosure:'No repairs',offer_type:'sale',price_egp:4800,racket_year:2025,racket_weight_grams:370,racket_shape:'diamond'}});
  let racketVersion=2;
  for(let i=0;i<3;i++){
    const rAsset=randomUUID(), rAttempt=randomUUID(); const rManifest:Record<string,unknown>={};
    for(const variant of ['thumb','card','full']){const key=`processed/${rAsset}/${rAttempt}/${variant}.webp`;const upload=await service.storage.from('media-private').upload(key,bytes,{contentType:'image/webp'});if(upload.error)throw new Error('Racket fixture upload failed');rManifest[variant]={key,sha256:hash,bytes:bytes.length};}
    const rPhoto=await service.rpc('save_listing_photo',{p_owner:ownerId,p_listing:racketId,p_version:racketVersion,p_asset:rAsset,p_attempt:rAttempt,p_mime:'image/webp',p_bytes:bytes.length*3,p_width:320,p_height:240,p_hash:hash,p_manifest:rManifest});
    if(rPhoto.error)throw new Error('Racket fixture attachment failed');
    racketVersion++;
  }
  await rpc('submit_listing',{p_listing_id:racketId,p_expected_version:racketVersion});
  operator(`insert into private.admin_roles(user_id,role) select id,'admin' from auth.users where id='${actor}' and email='${email}';`);
  const photoUrl=`/api/admin/listings/${id}/photos/${asset}`;
  const sellerContext=await browser.newContext({baseURL:localFixtureAppOrigin()}); const sellerPage=await sellerContext.newPage();
  const login=async(p:typeof page,address:string)=>{await p.goto('/en/auth/signin');await p.getByLabel('Email address').fill(address);await p.getByLabel('Password',{exact:true}).fill(password);await p.getByRole('button',{name:'Sign in',exact:true}).click();await expect(p).toHaveURL(/\/account$/);};
  try {
    expect((await page.request.get(photoUrl)).status()).not.toBe(200);
    await page.goto('/en/admin/listings');await expect(page).toHaveURL(/auth\/signin/);
    await login(sellerPage,ownerEmail);
    for (const route of ['/en/admin', '/en/admin/listings', '/ar/admin/sellers']) {
      const denied = await sellerPage.goto(route);
      expect(denied?.status()).toBe(404);
      expect(denied?.headers()['cache-control']).toContain('no-store');
      await expect(sellerPage.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
      await expect(sellerPage.locator('[data-admin-workspace]')).toHaveCount(0);
    }
    expect((await sellerPage.request.get(photoUrl)).status()).not.toBe(200);
    await login(page,email);await page.goto('/en/admin');
    await expect(page.getByRole('heading',{name:'Admin verification'})).toBeVisible();
    expect((await page.request.get(photoUrl)).status()).not.toBe(200);
    await page.getByRole('button',{name:'Set up authenticator'}).click();
    const secret=await page.getByTestId('mfa-secret').innerText();
    const valid=totp(secret);const invalid=(Number(valid)+1)%1000000;
    await page.getByLabel('Authenticator code').fill(String(invalid).padStart(6,'0'));
    await page.getByRole('button',{name:'Verify code'}).click();
    await expect(page.locator('main').getByRole('alert')).toContainText('could not be verified');
    await page.getByLabel('Authenticator code').fill(totp(secret));await page.getByRole('button',{name:'Verify code'}).click();
    await expect(page.getByRole('heading',{name:'Admin overview'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Needs attention'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Marketplace overview'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Review ads'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Recent activity'})).toBeVisible();
    const activityList=page.getByRole('region',{name:'Recent activity'}).getByRole('list');
    await expect(activityList).toContainText('Submitted ad for review');
    const adminNav=page.getByRole('navigation',{name:'Admin navigation'});
    await expect(adminNav.getByRole('link',{name:'Overview'})).toBeVisible();
    await expect(adminNav.getByRole('link',{name:/Ads/})).toBeVisible();
    await expect(adminNav.getByRole('link',{name:'Sellers'})).toBeVisible();
    await expect(adminNav.getByRole('link',{name:/Reports/})).toBeVisible();
    if (info.project.name === 'mobile') {
      await page.locator('summary[aria-label="Admin tools"]').click();
    }
    for (const label of ['Analytics', 'Audit log', 'Settings', 'Operations']) {
      await expect(page.locator('[data-admin-tools]:visible').getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    if (info.project.name === 'mobile') await page.keyboard.press('Escape');
    await expect(page.locator('[data-admin-triage]').getByText('Pending ad reviews', { exact: true })).toBeVisible();
    const kpis = page.getByRole('region', { name: 'Marketplace overview' });
    for (const label of ['Total seller profiles', 'Active ads', 'Approximate views']) {
      await expect(kpis.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(kpis.getByText(/^Total ads: \d+/)).toBeVisible();
    await expect(kpis.getByText(/^Active sellers: \d+/)).toBeVisible();
    const overviewHtml=await page.content();
    expect(overviewHtml).not.toContain('+201000000001');
    expect(overviewHtml).not.toContain(`processed/${asset}/`);
    const pendingPage=pendingPageFor(id);
    if(pendingPage!=='1') await page.goto(`/en/admin?page=${pendingPage}`);
    await page.getByRole('link',{name:`Admin test balls ${suffix}`,exact:true}).click();
    await expect(page.getByRole('heading',{name:'Review ad',exact:true})).toBeVisible();
    expect(await page.content()).not.toContain(`processed/${asset}/`);
    const image=await page.request.get(photoUrl);expect(image.status()).toBe(200);expect(image.headers()['cache-control']).toContain('no-store');
    if(info.project.name==='desktop') {
      const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
      for(const width of [320,390,768,1440])for(const locale of ['en','ar'])for(const theme of ['light','dark'] as const) {
        await page.setViewportSize({width,height:900});
        for(const view of ['queue','review','inventory']) {
          await page.goto(view==='queue'?`/${locale}/admin`:view==='inventory'?`/${locale}/admin/listings?q=${suffix}`:`/${locale}/admin/listings/${id}`);
          await expect(page.locator(view==='inventory'?'.inventory-table:visible':view==='review'?'.listing-detail-fields':'[data-admin-triage]').first()).toBeVisible();
          await setFixtureTheme(page, theme);
          expect(await page.evaluate(()=>document.documentElement.dir)).toBe(locale==='ar'?'rtl':'ltr');
          expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
          if(view==='queue' && ((width===390&&locale==='ar'&&theme==='dark')||(width===1440&&locale==='en'&&theme==='light')))await page.screenshot({path:`.cache/admin-overview-${locale}-${theme}.png`,fullPage:true});
          if(view==='inventory') {
            await page.locator('.inventory-table:visible').scrollIntoViewIfNeeded();
            await expect.poll(()=>page.locator('.inventory-table:visible img').evaluateAll(images=>images.every(image=>(image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth>0))).toBe(true);
            await page.evaluate(()=>window.scrollTo(0,0));
          }
          if(view==='inventory' && ((width===390&&locale==='ar'&&theme==='dark')||(width===1440&&locale==='en'&&theme==='light')))await page.screenshot({path:`.cache/admin-inventory-${locale}-${theme}.png`,fullPage:true});
          if(view==='review' && ((width===390&&locale==='ar'&&theme==='dark')||(width===1440&&locale==='en'&&theme==='light')))await page.screenshot({path:`.cache/admin-review-${locale}-${theme}.png`,fullPage:true});
        }
      }
      expect(errors).toEqual([]);
      await page.goto(`/en/admin/listings/${id}`);
    }
    await page.goto(`/en/admin/listings?q=${suffix}&status=pending&category=balls&account=individual&governorate=cairo&sort=pending`);
    await expect(page.getByRole('heading',{name:'Ad management',exact:true})).toBeVisible();
    await expect(page.locator('.inventory-table:visible tbody tr')).toHaveCount(1);
    await expect(page.locator('.inventory-table:visible')).toContainText(`Admin test balls ${suffix}`);
    expect(await page.content()).not.toContain(`processed/${asset}/`);
    expect(await page.content()).not.toContain('+201000000001');
    const thumb=await page.request.get(`${photoUrl}?variant=thumb`,{headers:{'if-none-match':'"old"'}});
    expect(thumb.status()).toBe(200);expect(thumb.headers()['cache-control']).toContain('no-store');expect(thumb.headers().etag).toBeUndefined();
    await page.getByRole('searchbox',{name:'Search ads',exact:true}).fill('no-match-synthetic-unknown');
    await page.getByRole('button',{name:'Search ads',exact:true}).click();
    await expect(page.getByRole('main').getByText('No ads match this view.',{exact:false})).toBeVisible();
    await page.goto('/en/admin/listings?status=unsafe');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('invalid');
    await page.goto(`/en/admin/listings?q=${id}`);
    await page.locator('.inventory-table:visible').getByRole('link',{name:'Review ad'}).click();
    const stale=await page.context().newPage();await stale.goto(`/en/admin/listings/${id}`);
    await page.getByLabel('Reason for rejection').fill('Please provide a clearer condition description.');
    await page.getByRole('button',{name:'Reject ad',exact:true}).click();await expect(page.getByRole('status')).toContainText('saved');
    await expect(page).toHaveURL(new RegExp(`/en/admin/listings\\?q=${id}`));
    await stale.getByRole('button',{name:'Approve ad',exact:true}).click();await expect(stale.locator('main').getByRole('alert')).toContainText('changed');await stale.close();
    await sellerPage.goto(`/en/account/listings/${id}`);await expect(sellerPage.getByRole('region',{name:'Your ad needs a small update',exact:true}).filter({visible:true}).getByText('Please provide a clearer condition description.',{exact:true})).toBeVisible();
    const continueBtn=sellerPage.locator('button:visible').filter({hasText:'Continue'}).first();
    if(await continueBtn.isVisible()) await continueBtn.click();
    await sellerPage.locator('button[value="submit"]:visible').first().click();await expect(sellerPage.getByRole('heading', { name: 'Your ad is under review', exact: true })).toBeVisible();
    await page.goto(`/en/admin/listings/${id}`);await page.getByRole('button',{name:'Approve ad',exact:true}).click();await expect(page.getByRole('status')).toContainText('saved');
    // Verify optional racket specifications and translated shape appear cleanly in EN & AR admin review.
    await page.goto(`/en/admin/listings/${racketId}`);
    await expect(page.locator('.listing-detail-fields')).toContainText('Model year');
    await expect(page.locator('.listing-detail-fields')).toContainText('2025');
    await expect(page.locator('.listing-detail-fields')).toContainText('Weight (grams)');
    await expect(page.locator('.listing-detail-fields')).toContainText('370');
    await expect(page.locator('.listing-detail-fields')).toContainText('Racket shape');
    await expect(page.locator('.listing-detail-fields')).toContainText('Diamond');
    await page.goto(`/ar/admin/listings/${racketId}`);
    await expect(page.locator('.listing-detail-fields')).toContainText('سنة الموديل');
    await expect(page.locator('.listing-detail-fields')).toContainText('الوزن (جرام)');
    await expect(page.locator('.listing-detail-fields')).toContainText('شكل الراكت');
    await expect(page.locator('.listing-detail-fields')).toContainText('ماسي');
    await page.goto(`/en/admin/listings/${racketId}`);
    await page.getByRole('button',{name:'Approve ad',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('saved');
    expect((await sellerPage.request.get(`/en/equipment/${id}`)).status()).toBe(200);
    // Real browser mount records one view per tab/day; prefetch/SSR alone does not.
    await sellerPage.goto(`/en/equipment/${id}`);
    await expect.poll(async()=> (await rpc('get_listing_metrics')).views).toBe(1);
    await sellerPage.reload();
    expect((await sellerPage.request.post(`/api/analytics/listings/${id}`,{headers:{origin:'https://example.invalid'}})).status()).toBe(400);
    expect((await sellerPage.request.get(`/api/contact/${id}`,{maxRedirects:0})).status()).toBe(302);
    expect(await rpc('get_listing_metrics')).not.toHaveProperty('contacts');
    await page.goto('/en/admin');
    await expect(activityList).toContainText('Approved ad');
    await page.goto('/en/admin/analytics');
    await expect(page.getByRole('heading', { name: 'Marketplace trends' })).toBeVisible();
    for (const key of ['views', 'clicks', 'redirects']) {
      await expect(page.locator(`[data-admin-analytics-metric="${key}"]`)).toHaveText(/\d+/);
    }
    await page.locator('[data-admin-extra-metrics] summary').click();
    for (const label of ['Active sellers', 'Suspended sellers', 'Total ads', 'Rejected ads', 'Sold or traded (seller-reported)', 'Open reports', 'WhatsApp redirects']) {
      await expect(page.locator('[data-admin-extra-metrics]').getByText(label, { exact: true })).toBeVisible();
    }
    const trends = page.locator('[aria-labelledby="admin-trends-heading"]');
    await expect(trends.locator('[data-engagement-series]')).toHaveCount(3);
    const dailyValues = trends.locator('details').filter({ has: page.getByText('Show exact daily values', { exact: true }) });
    await dailyValues.locator('summary').click();
    await expect(dailyValues.locator('table')).toBeVisible();
    await expect(dailyValues.locator('tbody tr')).toHaveCount(7);
    expect(await page.content()).not.toContain('+201000000001');
    expect((await rpc('get_listing_metrics')).views).toBe(1);
    await sellerPage.goto('/en/account/listings');
    await expect(sellerPage.getByRole('heading',{name:'Ad activity'})).toBeVisible();
    await expect(sellerPage.getByText('WhatsApp redirects',{exact:true})).toHaveCount(0);
    if(info.project.name==='desktop') {
      for(const width of [390,1440]) for(const locale of ['en','ar']) for(const theme of ['light','dark'] as const) {
        await sellerPage.setViewportSize({width,height:900});
        await sellerPage.goto(`/${locale}/account/listings`);
        await setFixtureTheme(sellerPage, theme);
        await expect(sellerPage.locator('main section h2')).toHaveCount(1);
        await expect(sellerPage.locator('main section h2')).toBeVisible();
        expect(await sellerPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        if(width===390 && locale==='ar' && theme==='dark') await sellerPage.screenshot({path:'.cache/analytics-ar-dark.png',fullPage:true});
      }
    }
    // Even a failed analytics write must leave the WhatsApp redirect usable.
    operator('begin; grant padelhub_market_reader to postgres; revoke execute on function public.record_listing_metric(uuid,text) from service_role; revoke padelhub_market_reader from postgres; commit;');
    try {
      expect((await sellerPage.request.get(`/api/contact/${id}`,{maxRedirects:0})).status()).toBe(302);
    } finally { operator('begin; grant padelhub_market_reader to postgres; grant execute on function public.record_listing_metric(uuid,text) to service_role; revoke padelhub_market_reader from postgres; commit;'); }
    await page.goto(`/en/equipment/${id}`);
    await page.getByText('Report content',{exact:true}).click();
    await page.getByLabel('Details (optional)').fill(`Synthetic report ${suffix}`);
    await page.getByRole('button',{name:'Send report',exact:true}).click();
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('Report received');
    const reportPage=reportPageFor(`Synthetic report ${suffix}`);
    await page.goto(`/en/admin/reports?page=${reportPage}`);
    if(info.project.name==='desktop') {
      for(const locale of ['en','ar'])for(const theme of ['light','dark'] as const)for(const width of [390,768,1440]) {
        await page.setViewportSize({width,height:1000});
        await page.goto(`/${locale}/admin/reports?page=${reportPage}`);
        await setFixtureTheme(page, theme);
        await expect(page.locator('[data-report-row]').filter({hasText:`Synthetic report ${suffix}`})).toBeVisible();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        if(width===390 && theme==='dark' && locale==='ar') await page.screenshot({path:'.cache/reports-ar-dark.png',fullPage:true});
      }
      await page.goto(`/en/admin/reports?page=${reportPage}`);
    }
    const report=page.locator('[data-report-row]').filter({hasText:`Synthetic report ${suffix}`});
    await report.locator('summary').click();
    await expect(report.locator('time')).toBeVisible();
    await report.getByLabel('Decision note (required)').fill('Synthetic moderation removal');
    await report.getByRole('button',{name:'Remove ad',exact:true}).click();
    await expect(page.getByRole('status').filter({ hasText: 'Report resolved' })).toBeVisible();
    expect((await sellerPage.request.get(`/en/equipment/${id}`)).status()).toBe(404);
    expect((await sellerPage.request.get(`/api/contact/${id}`,{maxRedirects:0})).status()).toBe(404);
    // Direct Admin B removal of the other approved fixture; no manufactured report.
    await page.goto(`/en/admin/listings/${racketId}`);
    await expect(page.locator('[data-admin-detail="listing"]')).toBeVisible();
    await expect(page.getByRole('heading',{name:`Admin test racket ${suffix}`,exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Approve ad',exact:true})).toHaveCount(0);
    const publicMediaPath=await page.locator('[data-admin-detail="listing"] figure img').first().getAttribute('src');
    const mediaId=publicMediaPath!.split('/photos/')[1].split('?')[0];
    const publicUrl=`/api/media/${mediaId}?listing=${racketId}`;
    const beforeRemoval=await sellerPage.request.get(publicUrl);
    expect(beforeRemoval.status()).toBe(200);
    const etag=beforeRemoval.headers().etag;expect(etag).toBeTruthy();
    const staleRemoval=await page.context().newPage();await staleRemoval.goto(`/en/admin/listings/${racketId}`);
    const openRemovePanel=async(targetPage: typeof page)=>{
      const details=targetPage.locator('details').filter({has:targetPage.locator('summary',{hasText:'Confirm removal'})});
      await expect(details).toHaveCount(1);
      if((await details.getAttribute('open'))===null) await details.locator('summary').click();
      await expect(details).toHaveAttribute('open','');
      return details;
    };
    const removePanel=await openRemovePanel(page);
    await removePanel.getByRole('button',{name:'Confirm removal'}).click();
    await expect(removePanel.getByLabel('Reason for removal')).toBeFocused();
    await removePanel.getByLabel('Reason for removal').fill('Synthetic direct removal');
    await removePanel.getByRole('button',{name:'Confirm removal'}).click();
    await expect(page.getByRole('status').filter({hasText:'saved'})).toBeVisible();
    const staleRemovePanel=await openRemovePanel(staleRemoval);
    await staleRemovePanel.getByLabel('Reason for removal').fill('Stale synthetic decision');
    await staleRemovePanel.getByRole('button',{name:'Confirm removal'}).click();
    await expect(staleRemoval.getByRole('main').getByRole('alert')).toContainText('changed');
    await expect(staleRemovePanel.getByRole('button',{name:'Confirm removal'})).toBeDisabled();await staleRemoval.close();
    const anonymousMedia=await browser.newContext({baseURL:localFixtureAppOrigin()});
    const afterRemoval=await anonymousMedia.request.get(publicUrl,{headers:{'if-none-match':etag}});
    await anonymousMedia.close();
    expect(afterRemoval.status()).toBe(404);expect(afterRemoval.headers()['cache-control']).toContain('no-store');
    expect((await sellerPage.request.get(`/en/equipment/${racketId}`)).status()).toBe(404);
    expect((await page.request.get(publicMediaPath!)).status()).toBe(200);
    await page.goto(`/en/admin/listings/${racketId}`);
    await expect(page.getByText('Synthetic direct removal',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Confirm removal'})).toHaveCount(0);
    await page.goto(`/en/@a_${suffix}`);
    await page.getByText('Report content',{exact:true}).click();
    await page.getByLabel('Details (optional)').fill(`Synthetic profile report ${suffix}`);
    await page.getByRole('button',{name:'Send report',exact:true}).click();
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('Report received');
    await page.goto(`/en/admin/reports?page=${reportPageFor(`Synthetic profile report ${suffix}`)}`);
    const profileReport=page.locator('[data-report-row]').filter({hasText:`Synthetic profile report ${suffix}`});
    await profileReport.locator('summary').click();
    await profileReport.getByLabel('Decision note (required)').fill('Synthetic profile suspension');
    await profileReport.getByRole('button',{name:'Suspend profile',exact:true}).click();
    await expect(page.getByRole('status').filter({ hasText: 'Report resolved' })).toBeVisible();
    expect((await sellerPage.request.get(`/en/@a_${suffix}`)).status()).toBe(404);
    await page.goto('/en/admin');
    await expect(activityList).toContainText('Suspended reported seller');
    await expect(activityList).toContainText(`@a_${suffix}`);
    await page.getByRole('region', { name: 'Needs attention' }).locator('a[href="/en/admin/reports"]').click();
    await expect(page).toHaveURL(/\/en\/admin\/reports$/);
    await page.goto('/en/account');await page.getByRole('button',{name:'Sign out',exact:true}).click();
    await login(page,email);await page.goto('/en/admin');
    await expect(page.getByLabel('Authenticator code')).toBeVisible();
    await expect(page.getByTestId('mfa-secret')).toHaveCount(0);
    expect((await page.request.get(photoUrl)).status()).not.toBe(200);
    operator(`update private.admin_roles set revoked_at=now() where user_id='${actor}';`);
    expect((await page.goto('/en/admin'))?.status()).toBe(404);
    expect((await page.goto('/en/admin/listings'))?.status()).toBe(404);
    expect((await page.goto(`/en/admin/listings/${id}`))?.status()).toBe(404);
    expect((await page.request.get(photoUrl)).status()).not.toBe(200);
  } finally {
    operator(`update private.admin_roles set revoked_at=now() where user_id='${actor}';`);
    for(const fixtureId of [id,racketId]) {
      const current=await rpc('get_my_listing',{p_listing_id:fixtureId});
      if(['active','pending','reserved'].includes(current.status))await rpc('withdraw_listing',{p_listing_id:fixtureId,p_expected_version:current.version});
    }
    await sellerContext.close();
  }
});
