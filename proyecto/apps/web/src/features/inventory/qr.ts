import { tagUri } from '@memoratag/contracts';
import QRCode from 'qrcode';

// Content of QR codes and NFC tags, read by the mobile app (apps/mobile/src/tag.ts): `mtg://<short_code>`.
// 14 characters, which fit the smallest QR (21×21) with error correction M.
export const tagLink = (shortCode: string) => tagUri(shortCode);

const options = { errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#FFFFFF' } } as const;

/** SVG of the code alone (no quiet zone: the label adds the white margin), always black on white. */
export async function qrSvgUrl(text: string) {
  const svg = await QRCode.toString(text, { ...options, type: 'svg', margin: 0 });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** PNG to download, with its quiet zone. */
export const qrPngUrl = (text: string) => QRCode.toDataURL(text, { ...options, width: 1024, margin: 4 });
