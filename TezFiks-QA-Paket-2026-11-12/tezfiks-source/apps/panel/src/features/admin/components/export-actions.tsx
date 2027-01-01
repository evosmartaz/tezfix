import type { ReactNode } from 'react';
import { canExport, type AdminExportKind, type AdminRole } from '@tezfiks/shared';
import type { ExportFilters } from '../exports';
import { ExportButton } from './export-button';

export interface ExportItem {
  kind: AdminExportKind;
  /** The contract query the page sent to its list endpoint. */
  filters?: ExportFilters;
  /** Button text when a page offers more than one file. */
  label?: string;
}

/**
 * Excel download buttons for a page header: only the files the admin's role may download (the API enforces the same
 * rule from the database), `null` when there is none, so the header keeps its plain layout.
 */
export function exportActions(role: AdminRole, items: ExportItem[]): ReactNode {
  const allowed = items.filter((item) => canExport(role, item.kind));
  if (allowed.length === 0) return null;
  return allowed.map((item) => (
    <ExportButton key={item.kind} kind={item.kind} filters={item.filters} label={item.label} />
  ));
}
