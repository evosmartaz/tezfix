import { legalMetadata, renderLegal, type LegalRouteProps } from '@/features/legal/route';

/** How to delete a TezFiks account and its data, with or without the app (Google Play: Data safety -> delete account URL). */
export const dynamic = 'force-dynamic';

export const generateMetadata = (props: LegalRouteProps) => legalMetadata('deleteAccount', props);

export default function DeleteAccountPage(props: LegalRouteProps) {
  return renderLegal('deleteAccount', props);
}
