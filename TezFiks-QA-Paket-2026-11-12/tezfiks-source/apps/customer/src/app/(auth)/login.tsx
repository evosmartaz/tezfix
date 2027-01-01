import React from 'react';
import { router } from 'expo-router';
import { EmailScreen } from '@tezfiks/mobile';
import { isCashOnly, usePublicConfig } from '../../data/queries';

/**
 * Board 02 A1: welcome + email (the 6-digit code is emailed). The third promise names the ways to pay, which depend on
 * the server (GET /config/public needs no sign-in): cash or card with the guarantee, or cash alone on a cash-only
 * server. It is left out until the config has answered, so a cash-only launch never flashes the card promise; a config
 * that cannot be loaded keeps the usual text.
 */
export default function LoginRoute() {
  const config = usePublicConfig();
  const feature3 = config.isPending ? null : isCashOnly(config.data) ? 'feature3Cash' : 'feature3';
  return <EmailScreen onCodeSent={() => router.push('/otp')} features={{ feature3 }} />;
}
