import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { pickPrivateClientMessages } from '@/i18n/client-messages';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const allMessages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={pickPrivateClientMessages(allMessages as Record<string, unknown>, 'admin')}
    >
      {children}
    </NextIntlClientProvider>
  );
}
