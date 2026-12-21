import { loadFinderInventory } from '@/features/marketplace/finder-inventory';
import { searchPublic, searchValues } from '@/features/marketplace/public-data';

export async function GET(request: Request) {
  try {
    const items = await loadFinderInventory((page) => {
      request.signal.throwIfAborted();
      return searchPublic(searchValues({ category: 'rackets', page: String(page) }));
    });
    return Response.json(items, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30' } });
  } catch {
    return Response.json({ error: 'unavailable' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
