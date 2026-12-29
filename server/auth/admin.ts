/** Who runs this server: the Discord accounts named in ADMIN_DISCORD_ID. */
import type { Identity } from '../../shared/types.ts';

/** `admins` is `Config.admins`. A guest is never an admin, whatever their id looks like. */
export function isAdmin(identity: Identity | null | undefined, admins: ReadonlySet<string>): boolean {
  return identity?.kind === 'discord' && admins.has(identity.id);
}
