import { createMobileRuntime } from '@tezfiks/mobile';
import { clearLastAddress } from './lib/lastAddress';

/** One runtime per process: API client, auth store (SecureStore refresh token), query client. */
export const runtime = createMobileRuntime({ app: 'CUSTOMER' });

// The remembered order address belongs to the session: every sign-out (logout, deleted account, revoked session) drops it.
runtime.auth.subscribe((state, prev) => {
  if (state.status === 'signedOut' && prev.status !== 'signedOut') void clearLastAddress(runtime.storage);
});
