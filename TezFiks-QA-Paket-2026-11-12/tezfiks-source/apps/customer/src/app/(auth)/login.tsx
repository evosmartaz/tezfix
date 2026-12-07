import React from 'react';
import { router } from 'expo-router';
import { EmailScreen } from '@tezfiks/mobile';

/** Board 02 A1: welcome + email (the 6-digit code is emailed). */
export default function LoginRoute() {
  return <EmailScreen onCodeSent={() => router.push('/otp')} />;
}
