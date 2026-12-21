import { z } from 'zod';
import { meetsListingPhotoRules } from '@/lib/domain/equipment';
import { uuidSchema } from '@/lib/validation/shared';

const routes = new Set(['localhost','127.0.0.1','[::1]']);

export function isolatedMobileOrigin(value: string | undefined): boolean {
  try {
    const url = new URL(value ?? '');
    return /^https?:$/.test(url.protocol) && routes.has(url.hostname) && !url.username &&
      !url.password && url.pathname === '/' && !url.search && !url.hash;
  } catch { return false; }
}

export const productionOrigins = {
  api: 'https://raketna.com',
  supabase: 'https://ernfqdooxvopxslotebs.supabase.co',
} as const;

export type NativeBridgeMode = 'loopback' | 'production';

export function nativeBridgeMode(input: {
  enabled?: string;
  staging?: string;
  deployment?: string;
  appOrigin?: string;
  supabaseOrigin?: string;
}): NativeBridgeMode | null {
  if (input.staging !== undefined && input.staging !== '0') return null;
  if (input.deployment === 'production') {
    return input.appOrigin === productionOrigins.api &&
      input.supabaseOrigin === productionOrigins.supabase ? 'production' : null;
  }
  return input.enabled === '1' && isolatedMobileOrigin(input.appOrigin) &&
    isolatedMobileOrigin(input.supabaseOrigin) ? 'loopback' : null;
}

export function nativeBridgeRequest(
  request: Request,
  expectedOrigin: string,
  mode: NativeBridgeMode,
): boolean {
  if (mode === 'loopback') return true; // Preserve the existing local contract.
  try {
    // Trust the canonical public Request URL supplied by the explicitly configured
    // production ingress, not arbitrary forwarded headers. Require an exact Origin too.
    return new URL(request.url).origin === expectedOrigin &&
      request.headers.get('origin') === expectedOrigin;
  } catch {
    return false;
  }
}

export function scopedNativeFetch(origin: string, timeoutMs: number): typeof fetch {
  return (input, init) => {
    const raw = input instanceof Request ? input.url : String(input);
    if (new URL(raw).origin !== origin) throw new Error('Unexpected native upstream origin');
    const signal = AbortSignal.timeout(timeoutMs);
    return fetch(input, { ...init, credentials: 'omit', cache: 'no-store', redirect: 'error',
      signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal });
  };
}

export function nativeBearer(request: Request, expectedOrigin: string): string | null {
  if (request.headers.has('cookie')) return null;
  const origin=request.headers.get('origin');
  if (origin!==null && origin!==expectedOrigin) return null;
  const header=request.headers.get('authorization') ?? '';
  const match=header.length<=8192? /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header):null;
  return match?.[1]??null;
}

export const nativeSubmitSchema=z.strictObject({
  version:z.number().int().min(1).max(2147483647),intent:z.enum(['submit','relist']),
});
export const nativeSubmitPhotoCount=(n:number)=>Number.isInteger(n)&&meetsListingPhotoRules(n);

export function mandatoryUploadIntent(request:Request) {
  if(request.method==='POST') return uuidSchema.safeParse(request.headers.get('x-upload-key')).success &&
    /^image\/(jpeg|png|webp)$/i.test(request.headers.get('content-type')??'');
  const url=new URL(request.url);
  const ids=url.searchParams.getAll('uploadKey');
  return ids.length===1 && uuidSchema.safeParse(ids[0]).success &&
    [...url.searchParams.keys()].every(key=>key==='uploadKey');
}

export async function readNativeSubmit(request:Request) {
  if (!/^application\/json(?:; ?charset=utf-8)?$/i.test(request.headers.get('content-type')??'')) return null;
  if (!request.body) return null;
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];
  let count=0;
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;void reader.cancel().catch(()=>{});},2500);
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done) break;
      count+=value.byteLength;
      if(count>512){await reader.cancel();return null;}
      chunks.push(value);
    }
    if(timedOut)return null;
    const parsed=nativeSubmitSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    return parsed.success?parsed.data:null;
  }catch{return null;}
  finally{clearTimeout(timer);reader.releaseLock();}
}
