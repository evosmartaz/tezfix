import React from 'react';
import { router } from 'expo-router';
import { EmailScreen, type EmailFeatureIcon } from '@tezfiks/mobile';

/** Flat platform fee, price agreed on site, solo or company (TZ-006: the customer app's shield/clock/wallet did not fit). */
const PRO_FEATURE_ICONS: readonly [EmailFeatureIcon, EmailFeatureIcon, EmailFeatureIcon] = ['pricetag-outline', 'chatbubbles-outline', 'people-outline'];

/** Board 02 A1: welcome + email (the 6-digit code is emailed). */
export default function LoginRoute() {
  return <EmailScreen onCodeSent={() => router.push('/otp')} featureIcons={PRO_FEATURE_ICONS} />;
}
