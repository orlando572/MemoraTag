import type { CurrentUser } from '../../../domain/current-user';
import type { KnownUser, UserDirectory } from '../../../application/ports';

export class MemoryUserDirectory implements UserDirectory {
  private readonly users = new Map<string, KnownUser>();

  async remember(user: CurrentUser) {
    // Keeps the display name already set for the account.
    this.users.set(user.id, { display_name: null, ...this.users.get(user.id), ...user });
  }
  async findByEmail(email: string) {
    return [...this.users.values()].find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null;
  }
  async findByIds(ids: string[]) {
    return ids.flatMap((id) => this.users.get(id) ?? []);
  }
  async setDisplayName(id: string, name: string) {
    const user = this.users.get(id);
    if (!user) return null;
    const updated = { ...user, display_name: name };
    this.users.set(id, updated);
    return updated;
  }
}
