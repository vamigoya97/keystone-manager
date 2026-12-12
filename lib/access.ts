import type { AuthedUser } from "./auth";
import { unlinkedChip, type Keystone, type Member } from "./keystones";
import { holdingWallet, holdsToken } from "./chain";
import { findMember, upsertMember } from "./store";

export type AccessResult = { holder: boolean; revoked: boolean };

/** The user's claim record for an keystone, by Privy account or any linked wallet. */
export async function findUserMember(slug: string, user: AuthedUser): Promise<Member | undefined> {
  return (
    (await findMember(slug, { privyUserId: user.userId })) ??
    (await Promise.all(user.wallets.map((address) => findMember(slug, { address })))).find(Boolean)
  );
}

/**
 * Does this user have access to the keystone's gallery?
 *  - revoked by an operator → no, whatever they hold
 *  - demo mode (no token) → they claimed through the tap flow
 *  - otherwise → any linked wallet holds the keystone
 */
export async function checkAccess(exp: Keystone, user: AuthedUser): Promise<AccessResult> {
  const member = await findUserMember(exp.slug, user);

  if (member?.revoked) return { holder: false, revoked: true };
  if (!exp.token.address) return { holder: !!member, revoked: false };
  return { holder: await holdsToken(exp.token, user.wallets), revoked: false };
}

/**
 * Access follows the token, the console's Members list follows records: when a
 * holder has no record (released before Release burned, or sent the token by
 * someone), save one so the console lists everyone who can open the vault.
 * Returns the record, saved or found.
 */
export async function listHolder(exp: Keystone, user: AuthedUser): Promise<Member | undefined> {
  const found = await findUserMember(exp.slug, user);
  if (found || !exp.token.address) return found;
  const address = await holdingWallet(exp.token, user.wallets);
  if (!address) return undefined;
  const record: Member = { slug: exp.slug, address, privyUserId: user.userId, chipId: unlinkedChip(address), claimedAt: new Date().toISOString() };
  await upsertMember(record);
  return record;
}
