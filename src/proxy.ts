import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';
import type { NextRequest } from 'next/server';
import { hasSupabaseAuthCookie } from './features/auth/validation';
import { refreshSession } from './server/supabase/proxy';

const internationalize = createMiddleware(routing);
export default function proxy(request: NextRequest) {
  const isProtectedPath = /^\/(en|ar)\/(auth|account|admin)(\/|$)/.test(
    request.nextUrl.pathname,
  );
  const isPrefetch =
    request.headers.get('next-router-prefetch') === '1' ||
    request.headers.get('purpose') === 'prefetch';

  if (
    isProtectedPath ||
    (!isPrefetch && hasSupabaseAuthCookie(request.cookies.getAll()))
  ) {
    return refreshSession(request, () => internationalize(request));
  }
  return internationalize(request);
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
