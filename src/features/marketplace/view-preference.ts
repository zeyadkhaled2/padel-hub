export type MarketplaceView = 'feed' | 'grid';

export const MARKETPLACE_VIEW_KEY = 'raketna_marketplace_view';
export const DEFAULT_MARKETPLACE_VIEW: MarketplaceView = 'grid';

export function parseMarketplaceView(value: string | null | undefined): MarketplaceView | null {
  return value === 'feed' || value === 'grid' ? value : null;
}

export function marketplaceViewCookie(view: MarketplaceView, secure: boolean): string {
  return `${MARKETPLACE_VIEW_KEY}=${view}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? '; Secure' : ''}`;
}

// Run before streamed results can paint. Old versions only stored the preference
// in localStorage. Suppress a stale SSR layout once, until React selects the
// stored layout, while making that preference available to future requests.
export const marketplaceViewBootstrap = (initialView: MarketplaceView) => `(()=>{try{
  const key=${JSON.stringify(MARKETPLACE_VIEW_KEY)};
  const stored=localStorage.getItem(key);
  if(stored!=="feed"&&stored!=="grid")return;
  const cookie=document.cookie.split(";").map(entry=>entry.trim()).find(entry=>entry.startsWith(key+"="))?.slice(key.length+1);
  const server=${JSON.stringify(initialView)};
  if(stored!==server)document.documentElement.dataset.marketplaceViewBoot=stored;
  if(stored!==cookie)document.cookie=key+"="+stored+"; Path=/; Max-Age=31536000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");
}catch{}})();`;
