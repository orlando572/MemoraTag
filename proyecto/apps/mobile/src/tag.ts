import { SHORT_CODE_ALPHABET, SHORT_CODE_LENGTH, SHORT_CODE_PATTERN, TAG_SCHEME, tagUri } from '@memoratag/contracts';

// QR codes and NFC tags hold one format only: mtg://<short code>, 8 base62 characters (k3J9xQ2a).
// It fits the smallest QR (21×21), so labels read from farther away. The code is case-sensitive.

/** What a scanned QR or a read NFC tag contains. */
export type TagContent =
  | { kind: 'code'; code: string }
  /** memoratag://objeto/<uuid> or memoratag-local:v1:<uuid>: no longer accepted, the label must be redone. */
  | { kind: 'legacy' }
  /** Not a MemoraTag label. */
  | { kind: 'foreign' };

const LEGACY_PREFIXES = ['memoratag://objeto/', 'memoratag-local:v1:'];

export const tagLink = (code: string) => tagUri(code);
export const isShortCode = (value: string) => SHORT_CODE_PATTERN.test(value);

export function readTag(value: string): TagContent {
  const text = value.trim();
  const lower = text.toLowerCase();
  if (lower.startsWith(TAG_SCHEME)) {
    // Only the scheme is case-insensitive; the code keeps its case. A trailing slash is tolerated.
    const code = text.slice(TAG_SCHEME.length).replace(/\/$/, '');
    return isShortCode(code) ? { kind: 'code', code } : { kind: 'foreign' };
  }
  if (LEGACY_PREFIXES.some((prefix) => lower.startsWith(prefix))) return { kind: 'legacy' };
  return { kind: 'foreign' };
}

/** Short code of a MemoraTag label, or null (legacy or foreign). */
export function codeFromTag(value: string) {
  const content = readTag(value);
  return content.kind === 'code' ? content.code : null;
}

export const LEGACY_QR_MESSAGE = 'Etiqueta antigua. Vuelve a imprimir el código QR de este objeto.';
export const LEGACY_NFC_MESSAGE = 'Etiqueta NFC antigua. Vuelve a escribirla desde la ficha del objeto.';

/**
 * New short code from random bytes (expo-crypto on the phone). Bytes of 248 or more are skipped so
 * every character is equally likely (248 = 4 × 62); `randomBytes` is asked again when they run out.
 */
export function newShortCode(randomBytes: (count: number) => Uint8Array) {
  let code = '';
  while (code.length < SHORT_CODE_LENGTH) {
    for (const byte of randomBytes(16)) {
      if (byte >= 248) continue;
      code += SHORT_CODE_ALPHABET[byte % SHORT_CODE_ALPHABET.length];
      if (code.length === SHORT_CODE_LENGTH) break;
    }
  }
  return code;
}

/**
 * Route for a link Android opened the app with (system camera, NFC tag with the app closed):
 * mtg://<code> goes to the screen that finds the object; anything else (the dev client's own links,
 * for instance) is left as it came.
 */
export function routeForLink(url: string) {
  const code = codeFromTag(url);
  return code ? `/codigo/${code}` : url;
}
