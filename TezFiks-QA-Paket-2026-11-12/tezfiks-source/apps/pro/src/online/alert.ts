import { Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import { NOTIFICATION_CHANNELS } from '@tezfiks/mobile';

/** Marks the local notification that only plays the offer sound (the modal shows the offer itself). */
export const OFFER_ALERT_KIND = 'offer-alert';
export const OFFER_VIBRATION = [0, 400, 200, 400, 200, 400];

const shown = new Map<string, string>();

/**
 * New offer: vibrate and play the offers channel sound (max importance) through a local notification on
 * `offers_v1`. Never throws.
 */
export async function playOfferAlert(offerId: string, content: { title: string; body: string }): Promise<void> {
  try {
    Vibration.vibrate(OFFER_VIBRATION);
  } catch {
    // no vibrator
  }
  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: { title: content.title, body: content.body, sound: 'default', data: { kind: OFFER_ALERT_KIND, offerId } },
      trigger: { channelId: NOTIFICATION_CHANNELS.offers },
    });
    shown.set(offerId, id);
  } catch {
    // notifications unavailable
  }
}

/** Removes the alert notification once the offer is answered or gone. */
export async function clearOfferAlert(offerId: string): Promise<void> {
  try {
    Vibration.cancel();
  } catch {
    // ignore
  }
  const id = shown.get(offerId);
  if (!id) return;
  shown.delete(offerId);
  try {
    await Notifications.dismissNotificationAsync(id);
  } catch {
    // already gone
  }
}

/** Server push type of a new offer (apps/api notifications: data.type). */
export const OFFER_NEW_PUSH_TYPE = 'OFFER_NEW';

/** Screens that currently show an offer card: the solo offer sheet, the company dispatch list. */
const visibleOfferCards = new Set<string>();

/** Marks an offer card source (e.g. 'solo', 'company') as on screen or gone. */
export function setOfferCardVisible(source: string, visible: boolean): void {
  if (visible) visibleOfferCards.add(source);
  else visibleOfferCards.delete(source);
}

export function isOfferCardVisible(): boolean {
  return visibleOfferCards.size > 0;
}

/**
 * Foreground presentation: offer alerts go to the tray with sound but without a heads-up banner (the modal is on
 * screen); the server's OFFER_NEW push gets no banner either while an offer card is shown (UX-P19: the card already
 * shows the offer). Every other notification is shown normally.
 */
export function installNotificationHandler(): void {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (n) => {
        const data = n.request.content.data as { kind?: string; type?: string } | null;
        const offerAlert = data?.kind === OFFER_ALERT_KIND;
        const offerPushOverCard = data?.type === OFFER_NEW_PUSH_TYPE && isOfferCardVisible();
        return { shouldShowBanner: !offerAlert && !offerPushOverCard, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
      },
    });
  } catch {
    // not available
  }
}
