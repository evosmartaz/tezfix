import React from 'react';
import { router } from 'expo-router';
import { EmailScreen } from '@tezfiks/mobile';

/**
 * Board 02 A1: welcome + email (the 6-digit code is emailed). The first promise (`auth.feature1`, "flat 10 ₼ platform
 * fee per job") is left out: the first public release is a free launch with the fee at 0 (README "Status", Payments),
 * and this screen asks the server nothing before the email is sent, so it cannot read the fee. Show it again when the
 * fee returns.
 *
 * The icons say what the handyman's promises say (QA TZ-006: the customer app's shield, clock and wallet stood next to
 * them): the fee is money, the price is a price tag, "solo or company" is people.
 */
const FEATURE_ICONS = { feature1: 'cash-outline', feature2: 'pricetag-outline', feature3: 'people-outline' } as const;

export default function LoginRoute() {
  return <EmailScreen onCodeSent={() => router.push('/otp')} features={{ feature1: null }} featureIcons={FEATURE_ICONS} />;
}
