import type { Profile, UpdateProfileInput } from '@memoratag/contracts';
import { NotFoundError } from '../../../shared/errors';
import type { CurrentUser } from '../domain/current-user';
import type { UserDirectory } from './ports';

/** The signed-in user's own account: read it and change the name shown to other people. */
export class ProfileService {
  constructor(private readonly users: UserDirectory) {}

  async get(user: CurrentUser): Promise<Profile> {
    const [found] = await this.users.findByIds([user.id]);
    return { id: user.id, email: found?.email ?? user.email, display_name: found?.display_name ?? null };
  }

  async update(user: CurrentUser, input: UpdateProfileInput): Promise<Profile> {
    const updated = await this.users.setDisplayName(user.id, input.display_name);
    if (!updated) throw new NotFoundError('Profile not found');
    return { id: updated.id, email: updated.email, display_name: updated.display_name };
  }
}
