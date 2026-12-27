import { fetchWelcomeGiftState } from './server';
import { WelcomeGiftModal } from './welcome-gift-modal';

export async function WelcomeGiftSlot({
  forceShow = false,
}: {
  forceShow?: boolean;
}) {
  const state = await fetchWelcomeGiftState();
  if (!state.enabled) return null;

  return <WelcomeGiftModal state={state} forceShow={forceShow} />;
}
