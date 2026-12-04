import type { Pool } from 'pg';
import type { KnownUser, UserDirectory } from '../../../application/ports';

const COLS = 'id, email, display_name';

export class PgUserDirectory implements UserDirectory {
  constructor(private readonly pool: Pool) {}

  async remember() {}
  async findByEmail(email: string): Promise<KnownUser | null> {
    const r = await this.pool.query(`select ${COLS} from profiles where lower(email) = lower($1) and deleted_at is null`, [email]);
    return r.rows[0] ?? null;
  }
  async findByIds(ids: string[]): Promise<KnownUser[]> {
    if (!ids.length) return [];
    const r = await this.pool.query(`select ${COLS} from profiles where id = any($1::uuid[])`, [ids]);
    return r.rows;
  }
  async setDisplayName(id: string, name: string): Promise<KnownUser | null> {
    const r = await this.pool.query(`update profiles set display_name = $2 where id = $1 and deleted_at is null returning ${COLS}`, [id, name]);
    return r.rows[0] ?? null;
  }
}
