import 'server-only';
import { DEFAULT_SITE_ORIGIN, getSiteOrigin, isIndexableEnvironment } from '@/lib/seo';

// Public tag ID authorized for the canonical production marketplace.
const raketnaProjectId = 'zthhwditvi';

export function getClaritySettings() {
  if (!isIndexableEnvironment()) return null;
  const allowedOrigin = getSiteOrigin();
  const override = process.env.CLARITY_PROJECT_ID?.trim();
  const production = process.env.VERCEL_ENV === 'production' && allowedOrigin === DEFAULT_SITE_ORIGIN;
  const projectId = override ?? (production ? raketnaProjectId : '');
  if (!projectId || projectId === 'off' || !/^[a-z0-9]{4,32}$/i.test(projectId)) return null;
  return { projectId, allowedOrigin };
}
