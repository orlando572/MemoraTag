import { lookupCompanyByCode } from './company/api';
import { lookupMessages, scanTarget } from './company/scan';
import { companyConfigured } from './company/supabase';
import { findObjectByCode } from './storage';
import { LEGACY_QR_MESSAGE, readTag } from './tag';

export type TagResolution =
  | { kind: 'local'; id: string }
  | { kind: 'company'; id: string }
  | { kind: 'problem'; text: string; archived?: boolean };

export const ARCHIVED_MESSAGE = 'Este objeto está archivado. Restáuralo para ver su historia.';
export const FOREIGN_QR_MESSAGE = 'Este código no es de MemoraTag.';

/**
 * Finds the object of a short code: the phone first (instant, offline), then the company when there is
 * a company session. `onSearching` is called before asking the company, which may take a few seconds.
 */
export async function resolveCode(code: string, onSearching?: () => void): Promise<TagResolution> {
  const local = await findObjectByCode(code);
  if (local && !local.archived) return { kind: 'local', id: local.id };
  const target = scanTarget(local ? 'archived' : 'missing', companyConfigured);
  if (target === 'archived') return { kind: 'problem', text: ARCHIVED_MESSAGE, archived: true };
  if (target !== 'company-lookup') return { kind: 'problem', text: lookupMessages.missing };
  onSearching?.();
  const { outcome, id } = await lookupCompanyByCode(code);
  if (outcome === 'company' && id) return { kind: 'company', id };
  return { kind: 'problem', text: lookupMessages[outcome === 'company' ? 'error' : outcome] };
}

/** Same as resolveCode for the raw content of a QR code, explaining legacy and foreign codes. */
export async function resolveQr(value: string, onSearching?: () => void): Promise<TagResolution> {
  const content = readTag(value);
  if (content.kind === 'legacy') return { kind: 'problem', text: LEGACY_QR_MESSAGE };
  if (content.kind === 'foreign') return { kind: 'problem', text: FOREIGN_QR_MESSAGE };
  return resolveCode(content.code, onSearching);
}

/** Route that shows the object found. */
export const resolutionPath = (r: Extract<TagResolution, { kind: 'local' | 'company' }>) => (r.kind === 'local' ? `/object/${r.id}` : `/empresa/objeto/${r.id}`);
