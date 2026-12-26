import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { pickPrivateClientMessages } from '@/i18n/client-messages';

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const allMessages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={pickPrivateClientMessages(allMessages as Record<string, unknown>, 'account')}
    >
      {children}
    </NextIntlClientProvider>
  );
}
