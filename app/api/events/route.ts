import { NextResponse } from "next/server";
import { setEventSession } from "@/lib/event-session";
import { getCurrentIdentity } from "@/lib/session";
import { createMentorInviteCode } from "@/lib/mentor-invite";
import { createEvent } from "@/lib/store";

export const dynamic = "force-dynamic";

/** ログイン済みの人が、自分だけが管理できる新規イベントを作成する。 */
export async function POST(request: Request) {
  const identity = await getCurrentIdentity();
  if (!identity || identity.githubId <= 0) {
    return NextResponse.json({ error: "主催するにはGitHubでログインしてください。" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    startsAt?: string;
    endsAt?: string;
  };
  try {
    const event = await createEvent({
      name: body.name ?? "",
      ownerGithubUsername: identity.login,
      startsAt: body.startsAt,
      endsAt: body.endsAt
    });
    const response = NextResponse.json({ event: { ...event, mentor_invite_code: createMentorInviteCode(event) } });
    await setEventSession(response, identity, { role: "admin", eventId: event.id });
    return response;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "イベントを作成できませんでした。" },
      { status: 400 }
    );
  }
}
