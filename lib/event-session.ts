import type { NextResponse } from "next/server";
import { getAccountKey } from "@/lib/account-key";
import { getDataSource, isDatabaseConfigured } from "@/lib/database";
import type { GitHubIdentity } from "@/lib/github-auth";
import { setSessionCookie } from "@/lib/session-cookie";
import { getEventMemberRole, getEventsJoinedBy, getEventsOwnedBy, getMembershipInEvent, isEventAdmin } from "@/lib/store";
import type { UserRole } from "@/lib/types";

type EventSelection = { eventId: string; role: UserRole };

/** Resolve current access. A stale JWT or saved selection never grants membership by itself. */
export async function getEventSessionAccess(githubUsername: string, selection: EventSelection) {
  const { eventId, role } = selection;
  const input = { eventId, githubUsername };
  if (role === "admin") {
    // 主催者本人と、運営招待で登録された共同主催者の両方を通す。
    return (await isEventAdmin(input)) ? { team: null } : null;
  }
  if ((await getEventMemberRole(input)) !== role) return null;
  if (role !== "participant") return { team: null };

  const team = await getMembershipInEvent(input);
  return team ? { team } : null;
}

/** Save the last event only after an explicit, authorized selection or join. */
export async function setEventSession(
  response: NextResponse,
  identity: GitHubIdentity,
  selection: EventSelection
) {
  setSessionCookie(response, { ...identity, ...selection });
  const accountKey = getAccountKey(identity);
  if (!accountKey) return;

  try {
    if (!isDatabaseConfigured()) return;
    const db = await getDataSource();
    await db.query(
      `INSERT INTO last_event_selections (account_key, event_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (account_key) DO UPDATE SET event_id = EXCLUDED.event_id, role = EXCLUDED.role`,
      [accountKey, selection.eventId, selection.role]
    );
  } catch (error) {
    // Joining or switching has already succeeded, so the current signed session stays usable.
    console.error("Could not remember the active event.", error);
  }
}

async function getSavedSelection(accountKey: string): Promise<EventSelection | undefined> {
  if (!isDatabaseConfigured()) return undefined;
  const db = await getDataSource();
  const [selection]: EventSelection[] = await db.query(
    'SELECT event_id AS "eventId", role FROM last_event_selections WHERE account_key = $1',
    [accountKey]
  );
  return selection;
}

/** Use a remembered event after fresh OAuth, or the one available event for pre-existing users. */
export async function resolveResumeSelection(
  identity: GitHubIdentity,
  previousIdentity: GitHubIdentity | null
): Promise<EventSelection | null> {
  const accountKey = getAccountKey(identity);
  if (!accountKey) return null;

  try {
    const saved = await getSavedSelection(accountKey);
    if (saved) return (await getEventSessionAccess(identity.login, saved)) ? saved : null;

    if (previousIdentity?.eventId && getAccountKey(previousIdentity) === accountKey) {
      const previous = { eventId: previousIdentity.eventId, role: previousIdentity.role };
      if (await getEventSessionAccess(identity.login, previous)) return previous;
    }

    const [owned, joined] = await Promise.all([
      getEventsOwnedBy(identity.login),
      getEventsJoinedBy(identity.login)
    ]);
    const choices = new Map<string, EventSelection>();
    for (const event of joined) choices.set(event.id, { eventId: event.id, role: event.role });
    for (const event of owned) choices.set(event.id, { eventId: event.id, role: "admin" });
    if (choices.size !== 1) return null;

    const [only] = choices.values();
    return (await getEventSessionAccess(identity.login, only)) ? only : null;
  } catch (error) {
    console.error("Could not restore the last event.", error);
    return null;
  }
}
