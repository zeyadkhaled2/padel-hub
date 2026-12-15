import 'server-only';
import { getSiteOrigin, isIndexableEnvironment } from '@/lib/seo';

export function getClaritySettings() {
  const projectId = process.env.CLARITY_PROJECT_ID?.trim();
  if (!projectId || !/^[a-z0-9]{4,32}$/i.test(projectId) || !isIndexableEnvironment()) return null;
  return { projectId, allowedOrigin: getSiteOrigin() };
}
