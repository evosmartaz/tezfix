import { legalMetadata, renderLegal, type LegalRouteProps } from '@/features/legal/route';

/** Privacy policy of TezFiks and TezFiks Usta (Google Play: App content -> Privacy policy). */
export const dynamic = 'force-dynamic';

export const generateMetadata = (props: LegalRouteProps) => legalMetadata('privacy', props);

export default function PrivacyPage(props: LegalRouteProps) {
  return renderLegal('privacy', props);
}
