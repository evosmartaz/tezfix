import { legalMetadata, renderLegal, type LegalRouteProps } from '@/features/legal/route';

/** Terms of use of TezFiks and TezFiks Usta (linked from the apps' login screens). */
export const dynamic = 'force-dynamic';

export const generateMetadata = (props: LegalRouteProps) => legalMetadata('terms', props);

export default function TermsPage(props: LegalRouteProps) {
  return renderLegal('terms', props);
}
