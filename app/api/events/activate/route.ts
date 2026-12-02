import { NextResponse } from "next/server";
import { isEventRole } from "@/lib/entry-routing";
import { getEventSessionAccess, setEventSession } from "@/lib/event-session";
import { getCurrentIdentity } from "@/lib/session";
import { getEvent } from "@/lib/store";

export const dynamic = "force-dynamic";

/** 権限を確認し、以降の画面・APIを開いたイベントに固定する。 */
export async function POST(request: Request) {
  const identity = await getCurrentIdentity();
  if (!identity) {
    return NextResponse.json({ error: "イベントを開くにはログインが必要です。" }, { status: 401 });
  }

  const { eventId, role = "admin" } = ((await request.json().catch(() => null)) ?? {}) as {
    eventId?: unknown;
    role?: unknown;
  };
  if (typeof eventId !== "string" || !eventId.trim() || !isEventRole(role)) {
    return NextResponse.json({ error: "イベントと役割を選択してください。" }, { status: 400 });
  }

  const selection = { eventId, role };
  const access = await getEventSessionAccess(identity.login, selection);
  if (!access) {
    return NextResponse.json({ error: "このイベントを開く権限がありません。" }, { status: 403 });
  }

  const event = await getEvent(eventId);
  if (!event) return NextResponse.json({ error: "Event not found." }, { status: 404 });
  const response = NextResponse.json({
    event,
    session: {
      role,
      displayName: identity.displayName,
      githubUsername: identity.login,
      eventId: event.id,
      eventName: event.name,
      teamId: access.team?.teamId,
      teamName: access.team?.teamName
    }
  });
  await setEventSession(response, identity, selection);
  return response;
}
