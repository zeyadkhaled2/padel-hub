import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  isolatedMobileOrigin,mandatoryUploadIntent,nativeBearer,nativeBridgeMode,nativeBridgeRequest,productionOrigins,nativeSubmitPhotoCount,readNativeSubmit,scopedNativeFetch,
} from '@/features/mobile-seller/validation';
const origin='http://127.0.0.1:3000';
const token='synthetic.header.signature';
const upload='dc06db7f-71dc-48eb-9106-fedb5e242ade';

test('native API environments accept only an explicit loopback origin',()=>{
  for(const accepted of [origin,'http://localhost:54321','http://[::1]:54321'])assert.equal(isolatedMobileOrigin(accepted),true);
  for(const denied of [undefined,'https://raketna.com','http://localhost:3000/api','http://localhost:3000/#fragment','http://someone@localhost:3000','http://localhost.test:3000'])assert.equal(isolatedMobileOrigin(denied),false);
});

test('mobile bearer parser excludes cookies and mixed credentials',()=>{
  assert.equal(nativeBearer(new Request(origin,{headers:{authorization:'Bearer '+token,origin}}),origin),token);
  assert.equal(nativeBearer(new Request(origin,{headers:{cookie:'session=synthetic'}}),origin),null);
  assert.equal(nativeBearer(new Request(origin,{headers:{authorization:'Bearer '+token,cookie:'session=synthetic'}}),origin),null);
  assert.equal(nativeBearer(new Request(origin,{headers:{authorization:'Bearer '+token,origin:'https://example.test'}}),origin),null);
  assert.equal(nativeBearer(new Request(origin,{headers:{authorization:'Bearer unstructured'}}),origin),null);
});

test('mobile photo upload and reconciliation require one idempotency key',()=>{
  assert.equal(mandatoryUploadIntent(new Request(origin,{method:'POST',headers:{'x-upload-key':upload,'content-type':'image/jpeg'}})),true);
  assert.equal(mandatoryUploadIntent(new Request(origin,{method:'POST',headers:{'content-type':'image/jpeg'}})),false);
  assert.equal(mandatoryUploadIntent(new Request(origin,{method:'POST',headers:{'x-upload-key':upload,'content-type':'application/octet-stream'}})),false);
  assert.equal(mandatoryUploadIntent(new Request(origin+'/?uploadKey='+upload)),true);
  assert.equal(mandatoryUploadIntent(new Request(origin+'/?uploadKey='+upload+'&uploadKey='+upload)),false);
  assert.equal(mandatoryUploadIntent(new Request(origin+'/?uploadKey='+upload+'&other=1')),false);
});

test('mobile submission accepts only versioned submit or relist, with bounded body and 1–4 photos',async()=>{
  const request=(value:unknown)=>new Request(origin,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)});
  assert.deepEqual(await readNativeSubmit(request({version:2,intent:'relist'})),{version:2,intent:'relist'});
  assert.equal(await readNativeSubmit(request({version:0,intent:'submit'})),null);
  assert.equal(await readNativeSubmit(request({version:1,intent:'submit',extra:'x'.repeat(600)})),null);
  assert.equal(await readNativeSubmit(request({version:1,intent:'publish'})),null);
  assert.deepEqual([0,1,2,3,4,5,1.5].map(nativeSubmitPhotoCount),[false,true,true,true,true,false,false]);
});

test('native bridge is disabled unless the exact deployment and same-environment origin pair are present',()=>{
  const pair={deployment:'production',appOrigin:productionOrigins.api,supabaseOrigin:productionOrigins.supabase};
  assert.equal(nativeBridgeMode(pair),'production');
  assert.equal(nativeBridgeMode({...pair,deployment:undefined}),null);
  assert.equal(nativeBridgeMode({...pair,deployment:'preview'}),null);
  assert.equal(nativeBridgeMode({...pair,staging:'true'}),null);
  for(const appOrigin of ['https://preview.raketna.com','https://www.raketna.com','http://staging-api.raketna.com',
    'https://preview.staging-api.raketna.com','https://staging-api.raketna.com:8443','https://staging-api.raketna.com/',
    'https://staging-api.raketna.com/?q=1',origin])assert.equal(nativeBridgeMode({...pair,appOrigin}),null);
  for(const supabaseOrigin of ['https://another-project.supabase.co','http://other-project.supabase.co',origin])
    assert.equal(nativeBridgeMode({...pair,supabaseOrigin}),null);
  const local={enabled:'1',appOrigin:origin,supabaseOrigin:'http://127.0.0.1:54321'};
  assert.equal(nativeBridgeMode(local),'loopback');
  assert.equal(nativeBridgeMode({...local,staging:'0'}),'loopback');
  assert.equal(nativeBridgeMode({...local,staging:'1'}),null);
});

test('every production native handler can reject wrong ingress/Origin before auth or storage',()=>{
  const api=productionOrigins.api;
  const request=(url:string,site?:string)=>new Request(url+'/api/mobile/listings/x/photos',
    {headers:site?{origin:site,authorization:'Bearer '+token}:{authorization:'Bearer '+token}});
  assert.equal(nativeBridgeRequest(request(api,api),api,'production'),true);
  assert.equal(nativeBridgeRequest(request(api),api,'production'),false);
  assert.equal(nativeBridgeRequest(request(api,origin),api,'production'),false);
  assert.equal(nativeBridgeRequest(request('https://preview.raketna.com',api),api,'production'),false);
  assert.equal(nativeBridgeRequest(request(origin),origin,'loopback'),true);
});

test('native upstream stays origin-pinned and cannot follow redirects or send cookies implicitly',async(t)=>{
  const calls:{input:RequestInfo|URL;init?:RequestInit}[]=[];
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
    calls.push({input,init});return Response.json({ok:true});
  });
  const send=scopedNativeFetch(productionOrigins.supabase,1000);
  const abort=new AbortController();
  const request=new Request(productionOrigins.supabase+'/auth/v1/user');
  assert.deepEqual(await (await send(request,{redirect:'follow',credentials:'include',signal:abort.signal})).json(),{ok:true});
  assert.throws(()=>send('https://raketna.com/rest/v1/rpc/probe'),/Unexpected/);
  assert.equal(calls.length,1);
  assert.equal(calls[0]?.init?.redirect,'error');
  assert.equal(calls[0]?.init?.credentials,'omit');
  assert.equal(calls[0]?.init?.cache,'no-store');
  abort.abort();
  assert.equal(calls[0]?.init?.signal?.aborted,true);
});
