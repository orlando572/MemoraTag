import { routeForLink } from '../src/tag';

// QR codes and NFC tags contain mtg://<short code>. Android opens the app with that link (system camera,
// tag tap with the app closed) and Expo Router hands it here; /codigo/<code> finds the object.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    return routeForLink(path);
  } catch {
    return '/';
  }
}
