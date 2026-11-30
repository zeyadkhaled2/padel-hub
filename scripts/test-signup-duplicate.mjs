import http from 'node:http';
import {spawn} from 'node:child_process';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
const origin='http://127.0.0.1:3198';let responseKind='duplicate';
const mock=http.createServer((req,res)=>{req.resume();res.setHeader('content-type','application/json');res.setHeader('x-supabase-api-version','2024-01-01');if(req.url==='/auth/v1/settings'){res.end(JSON.stringify({mailer_autoconfirm:false,external:{email:true,google:false}}));return;}if(req.url?.startsWith('/auth/v1/signup')){if(responseKind==='explicit'){res.writeHead(422);res.end(JSON.stringify({code:'user_already_exists',msg:'User already registered'}));return;}if(responseKind==='rate'){res.writeHead(429);res.end(JSON.stringify({code:'over_request_rate_limit',msg:'Too many requests'}));return;}res.end(JSON.stringify({id:'11111111-1111-4111-8111-111111111111',aud:'authenticated',role:'authenticated',email:'player@example.test',created_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{},identities:responseKind==='duplicate'?[]:[{id:'11111111-1111-4111-8111-111111111111',provider:'email'}]}));return;}res.writeHead(404);res.end('{}');});
await new Promise(resolve=>mock.listen(3197,'127.0.0.1',resolve));
const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--port','3198','--hostname','127.0.0.1'],{windowsHide:true,stdio:'inherit',env:{...process.env,PADELHUB_APP_ORIGIN:origin,PADELHUB_SUPABASE_URL:'http://127.0.0.1:3197',PADELHUB_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic_only',PADELHUB_SUPABASE_SERVICE_ROLE_KEY:''}});
let browser;
try{
await expect.poll(async()=>{try{return(await fetch(origin+'/en/auth/signup')).status;}catch{return 0;}},{timeout:30000}).toBe(200);
browser=await chromium.launch({channel:'chrome'});await mkdir('.cache/signup-duplicate',{recursive:true});
for(const [locale,width,theme] of [['en',1440,'light'],['en',390,'dark'],['ar',1440,'dark'],['ar',390,'light']]){
const m=JSON.parse(await readFile(`messages/${locale}.json`,'utf8'));const page=await browser.newPage({viewport:{width,height:900},colorScheme:theme});const errors=[];page.on('pageerror',e=>errors.push(e.message));
for(const kind of ['duplicate','explicit','new','rate']){responseKind=kind;await page.goto(`${origin}/${locale}/auth/signup`);await page.locator('input[name=email]').fill('player@example.test');await page.locator('input[name=password]').fill('ExamplePassword123!');await page.locator('form button[type=submit], form button.button.primary').click();
const key=kind==='new'?'checkEmail':kind==='rate'?'rateLimited':'emailAlreadyRegistered';await expect(page.locator('#auth-feedback')).toContainText(m.account[key]);
if(kind==='duplicate'||kind==='explicit'){await expect(page.locator('#auth-feedback [role=alert]')).toBeVisible();await expect(page.locator('input[name=email]')).toHaveAttribute('aria-invalid','true');await expect(page.locator('#auth-feedback a').first()).toHaveAttribute('href',`/${locale}/auth/signin`);await expect(page.locator('#auth-feedback a').last()).toHaveAttribute('href',`/${locale}/auth/forgot-password`);await expect(page.locator('[role=status].form-notice')).toHaveCount(0);if(kind==='duplicate')await page.screenshot({path:`.cache/signup-duplicate/${locale}-${width}.png`});}
expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);console.log('PASS',locale,width,kind);}
expect(errors).toEqual([]);await page.close();}
}finally{await browser?.close();app.kill();await new Promise(resolve=>mock.close(resolve));}
