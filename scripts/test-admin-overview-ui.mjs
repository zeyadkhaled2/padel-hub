import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

// Run after npm run build. All data, identity and URLs are synthetic and loopback-only.
const origin = 'http://127.0.0.1:3198';
const uuid = '11111111-1111-4111-8111-111111111111';
const listingId = '22222222-2222-4222-8222-222222222222';
const now = Math.floor(Date.now() / 1000);
const user = { id: uuid, aud: 'authenticated', role: 'authenticated', email: 'preview@example.test',
  email_confirmed_at: new Date().toISOString(), factors: [] };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: uuid, aud: 'authenticated', role: 'authenticated', aal: 'aal2',
  amr: [{ method: 'password', timestamp: now }, { method: 'totp', timestamp: now }],
  iat: now, exp: now + 3600, session_id: listingId,
})}.c2ln`;
const period7 = { views: 760, contacts: 44, whatsapp_clicks: 20, new_sellers: 5, new_listings: 12, submitted_listings: 9, new_reports: 2 };
const period30 = { views: 2470, contacts: 138, whatsapp_clicks: 31, new_sellers: 18, new_listings: 48, submitted_listings: 41, new_reports: 7 };
const points = [[74,4],[110,6],[81,3],[165,11],[134,7],[91,5],[105,8]].map(([views, contacts], i) => ({
  day: `2026-12-${String(i + 8).padStart(2,'0')}`, views, contacts, whatsapp_clicks: Math.floor(contacts / 2)
}));
const sample = {
  generated_at: '2026-12-14T16:00:00Z', window_end_utc: '2026-12-14',
  kpis: { sellers_total: 36, sellers_active: 32, sellers_suspended: 1, sellers_hidden: 3,
    listings_total: 64, listings_active: 37, listings_pending: 7, listings_rejected: 4,
    listings_draft: 5, listings_sold: 7, listings_traded: 1, listings_archived: 2, listings_removed: 1,
    open_reports: 2, views_30d: period30.views, contacts_30d: period30.contacts, views_7d: period7.views, contacts_7d: period7.contacts },
  needs_attention: { pending_listings: 7, oldest_pending_submitted_at: '2026-12-14T12:42:00Z',
    open_reports: 2, oldest_open_report_at: '2026-12-14T13:24:00Z', suspended_sellers: 1 },
  trends: { period_7d: period7, period_30d: period30, daily_engagement: points },
  recent_activity: [{ id: 1, actor_role: 'admin', action: 'listing.approved', target_type: 'listing',
    target_id: listingId, target_label: 'Synthetic sample listing', target_status: 'active', reason: null,
    created_at: '2026-12-14T14:00:00Z' }],
};
let metricMode = 'populated';
let overviewReads = 0;
let scopedReads = 0;
let sellerReads = 0;
let gateMode = 'allowed';
let trackUnexpectedRpcs = false;
const unexpectedRpcs = [];
const mock = http.createServer(async (req, res) => {
  res.setHeader('content-type','application/json');
  let requestBody = '';
  for await (const chunk of req) requestBody += chunk;
  const send = (body) => res.end(JSON.stringify(body));
  const path = new URL(req.url, origin).pathname;
  if(path === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true } });
  if(path === '/auth/v1/user') return send(user);
  if(path === '/auth/v1/token') return send({ access_token: token, refresh_token: 'fixture_only', token_type: 'bearer',
    expires_in: 3600, expires_at: now + 3600, user });
  if(path === '/rest/v1/rpc/get_my_admin_access') return send({ is_admin: gateMode !== 'nonAdmin', mfa_verified: gateMode === 'allowed' });
  if(path === '/rest/v1/rpc/admin_seller_inventory') {
    sellerReads++;
    if (metricMode === 'unavailable') { res.statusCode=503; return send(null); }
    return send({ defaults: { individual: 3, business: 24 } });
  }
  const scopedOverviewPaths = ['admin_dashboard_overview','admin_analytics_summary','admin_operations_summary','admin_audit_page'];
  const rpcName = path.split('/').at(-1);
  if(scopedOverviewPaths.includes(rpcName) && path.startsWith('/rest/v1/rpc/')) {
    if (rpcName === 'admin_dashboard_overview') overviewReads++;
    else scopedReads++;
    if (metricMode === 'unavailable') { res.statusCode=503; return send(null); }
    let response = sample;
    if (metricMode === 'legacy') {
      const withoutClicks = (metrics) => Object.fromEntries(Object.entries(metrics).filter(([key]) => key !== 'whatsapp_clicks'));
      response = { ...sample, trends: { period_7d: withoutClicks(period7),
        period_30d: withoutClicks(period30), daily_engagement: points.map(withoutClicks) } };
    }
    if (metricMode === 'empty') response = { ...sample,
      kpis: Object.fromEntries(Object.keys(sample.kpis).map(k => [k,0])),
      needs_attention: { pending_listings: 0, oldest_pending_submitted_at: null, open_reports: 0,
        oldest_open_report_at: null, suspended_sellers: 0 },
      trends: { period_7d: Object.fromEntries(Object.keys(period7).map(k => [k,0])),
        period_30d: Object.fromEntries(Object.keys(period30).map(k => [k,0])), daily_engagement: [] },
      recent_activity: [] };
    if (rpcName === 'admin_analytics_summary') return send({
      window_end_utc:response.window_end_utc, kpis:response.kpis,trends:response.trends,
    });
    if (rpcName === 'admin_operations_summary') return send(response.needs_attention);
    if (rpcName === 'admin_audit_page') {
      const {p_target,p_before_id,p_before_at} = JSON.parse(requestBody || '{}');
      const rows = metricMode === 'audit-pagination'
        ? Array.from({length:14}, (_, i) => ({...sample.recent_activity[0], id:14-i,
          target_label:'Synthetic audit event '+(14-i), created_at:'2026-12-14T14:00:00.123456+00:00'}))
        : response.recent_activity;
      if (p_before_id!==null) assert.equal(p_before_at,'2026-12-14T14:00:00.123456+00:00');
      return send(rows.filter(row => (p_target==='all'||row.target_type===p_target)
        && (p_before_id===null||row.id<p_before_id)).slice(0,13));
    }
    return send(response);
  }

  if(path === '/rest/v1/rpc/admin_growth_intelligence') {
    scopedReads++;
    if(metricMode === 'unavailable') { res.statusCode=503; return send(null); }
    const { p_category='' } = JSON.parse(requestBody || '{}');
    const today = Date.now();
    const day = offset => new Date(today - offset*86400000).toISOString().slice(0,10);
    const categories = ['rackets','balls','shoes','accessories'];
    return send({generated_at:new Date(today).toISOString(),window_start_utc:day(7),window_end_utc:day(1),
      category:p_category,high_views:[],stale:[],supply:categories.map(category => ({category,active_count:0}))});
  }

  if(path === '/rest/v1/rpc/admin_pending_listings') return send(metricMode === 'empty' ? { total:0, items:[] } : { total:7, items:[
    { id: listingId, title: 'Synthetic sample racket', category:'rackets', submitted_at:'2026-12-14T12:42:00Z', display_name:'Sample seller' },
  ] });
  if(path === '/rest/v1/rpc/search_public_listings') return send({items:[],total:0});
  if(path === '/rest/v1/rpc/get_my_profile_bundle') return send(null);
  if(trackUnexpectedRpcs && path.startsWith('/rest/v1/rpc/')) unexpectedRpcs.push(path);
  res.statusCode=404;
  return send(null);
});
await new Promise(resolve=>mock.listen(3197,'127.0.0.1',resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3198'], {
  stdio:'inherit', env:{...process.env, PADELHUB_APP_ORIGIN:origin,
    PADELHUB_SUPABASE_URL:'http://127.0.0.1:3197', PADELHUB_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture_only',
    PADELHUB_SUPABASE_SERVICE_ROLE_KEY:'' },
});
let browser;
try {
  await expect.poll(async()=> { try {return (await fetch(origin+'/en/auth/signin')).status;}catch{return 0;} }, {timeout:30000}).toBe(200);
  browser=await chromium.launch({ executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const page=await browser.newPage();
  const errors=[];page.on('pageerror', e=>errors.push(e.message));
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin
    ? route.continue()
    : route.abort());
  await page.goto(origin+'/en/admin');
  await page.waitForURL(/auth\/signin/);
  assert.equal(overviewReads,0);
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('SyntheticFixtureOnly123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL(/\/en\/account/);
  const triage=page.locator('[data-admin-triage]:visible');
  const series=page.locator('[data-engagement-series]:visible');
  const bars=page.locator('[data-inventory-status-bars]:visible');
  for(const [width,height] of [[320,860],[390,880],[768,1024],[1440,1100]]){
    for(const locale of ['en','ar']){
      await page.setViewportSize({width,height});
      for(const theme of ['dark','light']) {
        await page.goto(origin+'/'+locale+'/admin');
        await expect(triage).toBeVisible();
        const workspace=page.locator('[data-admin-workspace]:visible');
        const heading=workspace.locator('[data-admin-page-header="overview"]');
        await expect(heading.getByRole('heading', {level:1})).toBeVisible();
        const tabs=workspace.locator('[data-admin-primary-nav]').getByRole('link');
        await expect(tabs).toHaveCount(4);
        await expect(tabs.first()).toHaveAttribute('aria-current','page');
        for (const tab of await tabs.all()) assert((await tab.boundingBox()).height >= 44);
        if (width >= 1024) assert(Math.abs((await workspace.locator('aside').boundingBox()).width-220) <= 1);
        else {
          const ys=await Promise.all((await tabs.all()).map(async tab=>(await tab.boundingBox()).y));
          assert(ys.every(y=>Math.abs(y-ys[0]) < 1), 'All four mobile tabs share one row');
        }
        await expect(page.locator('html')).toHaveAttribute('dir',locale==='ar'?'rtl':'ltr');
        await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; }, theme);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(series).toHaveCount(0);
        await expect(page.locator('#admin-kpi-heading:visible')).toBeVisible();
        const main = await triage.boundingBox();
        if (width <= 390) {
          assert(main.y < 290, 'The phone overview opens directly on operational work');
          await expect(workspace.locator('[data-admin-tools]:visible')).toHaveCount(0);
        }
        if (process.env.ADMIN_CAPTURE_DIR && theme==='dark' && (width===390 || width===1440)) {
          await mkdir(process.env.ADMIN_CAPTURE_DIR,{recursive:true});
          await page.screenshot({path:join(process.env.ADMIN_CAPTURE_DIR,`overview-${locale}-${width}.png`),animations:'disabled'});
        }

        await page.goto(origin+'/'+locale+'/admin/analytics');
        await page.evaluate(mode=>{document.documentElement.dataset.theme=mode;},theme);
        await expect(series).toHaveCount(3);
        const trends = page.locator('[aria-labelledby="admin-trends-heading"]:visible');
        await expect(trends.getByText('UTC', { exact: true })).toHaveCount(1);
        await expect(trends.getByText(/Each chart has its own scale|Total across the seven days/)).toHaveCount(0);
        if (theme === 'dark') {
          const visibleTrends = page.locator('[aria-labelledby="admin-trends-heading"]:visible');
          const contrast = await visibleTrends.evaluate(el => {
            const luminance = color => color.match(/[\d.]+/g).slice(0,3)
              .map(channel => Number(channel)/255)
              .map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
              .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i], 0);
            const a = luminance(getComputedStyle(el.querySelector('h3')).color);
            const b = luminance(getComputedStyle(el).backgroundColor);
            return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
          });
          assert(contrast >= 4.5, 'Chart headings have at least 4.5:1 contrast in Dark');
        }
        await expect(bars.locator('li')).toHaveCount(5);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        const a=await series.first().locator('..').boundingBox(), b=await series.last().locator('..').boundingBox();
        assert(width<1280 ? b.y>a.y+a.height : Math.abs(a.y-b.y)<1, `Charts wrap below desktop: ${width}px ${locale} ${theme} (${a.y}, ${b.y})`);
        const axis=await series.first().locator('polyline').getAttribute('points');
        const xs=axis.split(' ').map(coord=>Number(coord.split(',')[0]));
        assert(locale==='ar'?xs[0]>xs.at(-1):xs[0]<xs.at(-1),'Direction matches the page labels');
        const summary=page.locator('details:visible').filter({has:page.locator('table')}).locator('summary').first();
        if(!(await summary.evaluate(el=>el.parentElement.open))) await summary.click();
        await expect(summary.locator('..').locator('tbody tr')).toHaveCount(7);
        assert.equal((await summary.locator('..').locator('tbody tr').last().locator('td').last().textContent())?.trim(), (4).toLocaleString(locale));
        await summary.click();
        if (process.env.ADMIN_CAPTURE_DIR && theme==='dark' && (width===390 || width===1440) && locale==='en') {
          await mkdir(process.env.ADMIN_CAPTURE_DIR,{recursive:true});
          await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
          await page.screenshot({path:join(process.env.ADMIN_CAPTURE_DIR,width===390?'Raketna Analytics - Mobile.png':'Raketna Analytics - Desktop.png'),animations:'disabled'});
          if(width===390) {
            await page.locator('#admin-trends-heading:visible').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
            await page.screenshot({path:join(process.env.ADMIN_CAPTURE_DIR,'Raketna Analytics - Mobile Charts.png'),animations:'disabled'});
          }
        }
      }
    }
  }
  metricMode='empty';
  await page.goto(origin+'/en/admin/analytics');
  await expect(page.getByText('No engagement in the last 7 days.', {exact:false}).filter({visible:true})).toBeVisible();
  await expect(series).toHaveCount(0);
  await expect(bars).toHaveCount(0);
  metricMode='populated';
  const toolPaths = ['analytics', 'audit', 'settings', 'operations'];
  const overviewReadsBeforeTools = overviewReads;
  trackUnexpectedRpcs = true;
  for(const [width,height] of [[320,860],[390,880],[768,1024],[1440,1100]]){
    await page.setViewportSize({width,height});
    for(const locale of ['en','ar']){
      for(const tool of toolPaths){
        await page.goto(`${origin}/${locale}/admin/${tool}`);
        const workspace=page.locator('[data-admin-workspace]:visible');
        await expect(workspace.locator(`[data-admin-page-header="${tool}"] h1`)).toBeVisible();
        const menu = workspace.locator('aside details').filter({has:page.locator('[data-admin-tools]')});
        if (width < 1024) {
          const summary = menu.locator('summary');
          await expect(menu).toHaveAttribute('data-current-tool', /./);
          await expect(summary).toHaveAccessibleName(/.+:.+/);
          await summary.click();
          if (width === 320) {
            await page.setViewportSize({width,height:240});
            const panel = menu.locator('[data-admin-tools]').locator('..').locator('..');
            assert(await panel.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight + 1), 'Tools panel fits a short viewport');
            assert(await panel.evaluate(node => node.getBoundingClientRect().top >= -1), 'Tools panel starts inside the viewport');
            assert(await panel.evaluate(node => {
              if (node.scrollHeight <= node.clientHeight || getComputedStyle(node).overflowY !== 'auto') return false;
              node.scrollTop = node.scrollHeight;
              const scrollsInternally = node.scrollTop > 0;
              node.scrollTop = 0;
              return scrollsInternally;
            }), 'Tools remain reachable through internal scrolling at short viewport height');
            await page.setViewportSize({width,height});
          }
        }
        const links=workspace.locator('[data-admin-tools]:visible').getByRole('link');
        await expect(links).toHaveCount(4);
        await expect(workspace.locator(`[data-admin-tools]:visible a[href="/${locale}/admin/${tool}"]`)).toHaveAttribute('aria-current','page');
        for(const link of await links.all()) assert((await link.boundingBox()).height>=44);
        if (width < 1024) {
          await page.keyboard.press('Escape');
          await expect(menu).not.toHaveAttribute('open');
          await expect(menu.locator('summary')).toBeFocused();
        }
        if(tool==='analytics'){
          for(const [key,value] of [['views',2470],['clicks',31],['redirects',138]]){
            await expect(workspace.locator(`[data-admin-analytics-metric="${key}"]`)).toHaveText(value.toLocaleString(locale));
          }
        }
        if(tool==='audit'){
          await expect(workspace.locator(`main a[href="/${locale}/admin/listings/${listingId}"]`)).toBeVisible();
        }
        if(tool==='settings'){
          await expect(workspace.locator('[data-admin-allowance="individual"]')).toHaveText((3).toLocaleString(locale));
          await expect(workspace.locator('[data-admin-allowance="business"]')).toHaveText((24).toLocaleString(locale));
          await expect(workspace.locator('main input,main button')).toHaveCount(0);
        }
        if(tool==='operations'){
          await expect(workspace.locator(`main a[href="/${locale}/admin/listings?status=pending&sort=pending"]`)).toBeVisible();
          await expect(workspace.locator(`main a[href="/${locale}/admin/reports"]`)).toBeVisible();
        }
        for (const theme of ['light','dark']){
          await page.evaluate(mode=>{document.documentElement.dataset.theme=mode;},theme);
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1), `Overflow on ${tool} ${width} ${locale} ${theme}`);
        }
        if(process.env.ADMIN_CAPTURE_DIR && [390,1440].includes(width) && locale==='en')
          await page.screenshot({path:join(process.env.ADMIN_CAPTURE_DIR,`admin-${tool}-${width}.png`),animations:'disabled'});
      }
    }
  }
  assert.equal(overviewReads,overviewReadsBeforeTools,'Tools must not request the broad overview');
  await page.setViewportSize({width:390,height:880});
  await page.goto(origin+'/en/admin');
  assert.equal(overviewReads,overviewReadsBeforeTools+1,'Explicit overview navigation requests exactly one broad overview');
  const overviewReadsAfterOverview = overviewReads;
  const toolDisclosure=page.locator('[data-admin-workspace]:visible aside details').filter({has:page.locator('[data-admin-tools]')});
  await expect(toolDisclosure).not.toHaveAttribute('open');
  await toolDisclosure.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(toolDisclosure).toHaveAttribute('open', '');
  await page.mouse.click(4, 170);
  await expect(toolDisclosure).not.toHaveAttribute('open');
  await toolDisclosure.locator('summary').click();
  await toolDisclosure.getByRole('link',{name:'Audit log'}).click();
  await page.waitForURL('**/admin/audit');
  await page.locator('main').getByRole('link',{name:'Sellers',exact:true}).click();
  await expect(page.getByText('No activity for this filter.')).toBeVisible();
  await page.locator('main').getByRole('link',{name:'Ads',exact:true}).click();
  await expect(page.locator('main').getByRole('link',{name:'Synthetic sample listing'})).toBeVisible();
  // Real UI sends a bounded cursor; verify its raw microsecond timestamp survives
  // URL encoding, pagination doesn't duplicate rows, and filter changes reset it.
  metricMode='audit-pagination';
  await page.goto(origin+'/en/admin/audit');
  await expect(page.locator('main').getByRole('link',{name:'Synthetic audit event 14',exact:true})).toBeVisible();
  await expect(page.locator('main').getByRole('link',{name:'Synthetic audit event 3',exact:true})).toBeVisible();
  await expect(page.locator('main').getByRole('link',{name:'Synthetic audit event 2',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Older activity',exact:true}).click();
  await expect(page.locator('main').getByRole('link',{name:'Synthetic audit event 2',exact:true})).toBeVisible();
  await expect(page.locator('main').getByRole('link',{name:'Synthetic audit event 3',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Older activity',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Newest',exact:true}).click();
  await expect(page.locator('main').getByRole('link',{name:'Synthetic audit event 14',exact:true})).toBeVisible();
  metricMode='populated';

  metricMode='legacy';
  await page.goto(origin+'/en/admin/analytics');
  await expect(page.locator('[data-admin-analytics-metric="clicks"]')).toHaveText('Not available');
  await expect(page.locator('[data-admin-analytics-metric="redirects"]')).toHaveText('138');
  metricMode='unavailable';
  for(const tool of toolPaths) {
    await page.goto(origin+'/en/admin/'+tool);
    await expect(page.locator('[data-admin-workspace]:visible main [role="alert"]')).toBeVisible();
  }
  assert.equal(overviewReads,overviewReadsAfterOverview,'Tools must not request the broad overview after intentional overview navigation');
  const reads = () => overviewReads + sellerReads + scopedReads;
  const baseline = reads();
  gateMode='nonAdmin';
  for(const tool of toolPaths) {
    await page.goto(origin+'/en/admin/'+tool);
    await expect(page.locator('[data-admin-page-header]:visible')).toHaveCount(0);
  }
  assert.equal(reads(),baseline,'Non-admin must never read admin tool data');
  gateMode='mfa';
  for(const tool of toolPaths) {
    await page.goto(origin+'/en/admin/'+tool);
    await page.waitForURL('**/en/admin');
  }
  assert.equal(reads(),baseline,'Unverified admin must never read admin tool data');
  assert.deepEqual(unexpectedRpcs,[]);
  console.log('PASS 64 tool width/language/theme combinations, navigation, filters, live data shape, error states, non-admin and MFA gates.');
  assert.deepEqual(errors,[]);
  console.log('PASS 16 width/language/theme pairs across Overview and Analytics, native daily values, chart scales and direction, actionable queue, no overflow, empty state and guest gate.');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve=>mock.close(resolve));
}
