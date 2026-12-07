import { NextResponse } from "next/server";
import { isDemoModeEnabled } from "@/lib/env";
import { isOpenDemo } from "@/lib/demo-access";
import { getActiveEventOwner } from "@/lib/event-access";
import { getTeamById, recordActivity } from "@/lib/store";
import type { ActivityType } from "@/lib/types";

export const dynamic = "force-dynamic";

const allowedTypes: ActivityType[] = [
  "push",
  "pull_request_opened",
  "pull_request_merged",
  "issue_closed"
];

function demoMetadata(type: ActivityType): Record<string, unknown> {
  if (type === "push") {
    return { commitCount: 1, source: "demo" };
  }

  if (type === "pull_request_opened") {
    return { number: Math.floor(Math.random() * 20) + 1, source: "demo" };
  }

  if (type === "pull_request_merged") {
    return { number: Math.floor(Math.random() * 20) + 1, source: "demo" };
  }

  return { number: Math.floor(Math.random() * 12) + 1, source: "demo" };
}

export async function POST(request: Request) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      { error: "Demo Mode is disabled." },
      { status: 403 }
    );
  }

  // ログイン設定のある環境では、開いているイベントの主催者だけが使える。
  // 以前は役割が admin なら別イベントのチームにも得点を付けられた。
  const access = isOpenDemo() ? null : await getActiveEventOwner();
  if (!isOpenDemo() && !access) {
    return NextResponse.json(
      { error: "デモイベントを実行できるのは運営だけです。" },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    teamId?: string;
    type?: ActivityType;
  };

  if (!body.type || !allowedTypes.includes(body.type)) {
    return NextResponse.json(
      { error: "Unsupported demo event type." },
      { status: 400 }
    );
  }

  if (access) {
    const team = body.teamId ? await getTeamById(body.teamId) : null;
    if (!team || team.event_id !== access.event.id) {
      return NextResponse.json(
        { error: "現在開いているイベントのチームを指定してください。" },
        { status: 403 }
      );
    }
  }

  const activity = await recordActivity({
    type: body.type,
    teamId: body.teamId,
    metadata: demoMetadata(body.type)
  });

  if (!activity) {
    return NextResponse.json(
      { error: "チームが登録されていないため、デモイベントを作れませんでした。" },
      { status: 400 }
    );
  }

  return NextResponse.json({ activity });
}
