import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { pickPrivateClientMessages } from '@/i18n/client-messages';

export default async function CommunityLayout({ children }: { children: ReactNode }) {
  const allMessages = (await getMessages()) as Record<string, unknown>;
  return (
    <NextIntlClientProvider
      messages={pickPrivateClientMessages(allMessages, 'community')}
    >
      {children}
    </NextIntlClientProvider>
  );
}
