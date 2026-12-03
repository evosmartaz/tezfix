import { notFound } from 'next/navigation';

/**
 * Any unknown path under a company (e.g. /company/{id}/typo) renders the company 404 inside the panel frame (UX-W17)
 * instead of the bare root 404. The layout above has already checked the manager session.
 */
export default function CompanyUnknownPath(): never {
  notFound();
}
