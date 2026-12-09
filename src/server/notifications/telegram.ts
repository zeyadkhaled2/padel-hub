import 'server-only';
import { after } from 'next/server';
import { parseTelegramConfig } from './telegram-format';

export async function sendAdminTelegramAlert(
  htmlMessage: string,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const config = parseTelegramConfig(env);
  if (!config) return false;

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${config.botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: config.chatId,
          text: htmlMessage,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      },
    );
    return response.ok;
  } catch {
    return false;
  }
}

export function scheduleAdminTelegramAlert(htmlMessage: string): void {
  after(() => sendAdminTelegramAlert(htmlMessage));
}
