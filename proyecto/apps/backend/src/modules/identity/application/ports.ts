import type { CurrentUser } from '../domain/current-user';

export const TOKEN_VERIFIER = Symbol('TOKEN_VERIFIER');
export const USER_DIRECTORY = Symbol('USER_DIRECTORY');

/** Verifies an access token and returns its user; throws when invalid. */
export interface TokenVerifier {
  verify(token: string): Promise<CurrentUser>;
}

/** A known account: its email and, when set, the name shown to other people. */
export type KnownUser = CurrentUser & { display_name: string | null };

export interface UserDirectory {
  /** Makes an authenticated user known (no-op for Postgres, where a trigger fills profiles). */
  remember(user: CurrentUser): Promise<void>;
  findByEmail(email: string): Promise<KnownUser | null>;
  findByIds(ids: string[]): Promise<KnownUser[]>;
  /** Sets the display name of an account and returns it. */
  setDisplayName(id: string, name: string): Promise<KnownUser | null>;
}
