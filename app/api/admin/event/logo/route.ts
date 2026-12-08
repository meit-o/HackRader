import { NextResponse } from "next/server";
import { isOpenDemo } from "@/lib/demo-access";
import { MAX_LOGO_DATA_URL_LENGTH, validateLogoDataUrl } from "@/lib/event-logo";
import { getCurrentIdentity } from "@/lib/session";
import { getEvent, isEventAdmin, updateEventLogo } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * ロゴを書き換えられるのは、そのイベントの運営（主催者＋共同主催者）だけ。
 * 対象イベントはセッションから決め、リクエストで ID を受け付けない。
 * app/api/admin/event/route.ts の requireEventAdmin と同じ判定。
 */
async function requireEventOwner() {
  const identity = await getCurrentIdentity();

  if (isOpenDemo()) return null; // ローカルデモは素通し

  if (!identity) {
    return NextResponse.json(
      { error: "GitHubでログインしてください。" },
      { status: 401 }
    );
  }

  if (
    identity.role !== "admin" ||
    !(await isEventAdmin({ eventId: identity.eventId, githubUsername: identity.login }))
  ) {
    return NextResponse.json(
      { error: "この操作は運営のみです。" },
      { status: 403 }
    );
  }

  const event = await getEvent(identity.eventId);
  if (!event) {
    return NextResponse.json({ error: "開くイベントを選択してください。" }, { status: 400 });
  }

  return { identity, event };
}

/** イベントロゴを保存・差し替える。 */
export async function PUT(request: Request) {
  const access = await requireEventOwner();
  if (!access || access instanceof NextResponse) {
    return access ?? NextResponse.json({ error: "ログインが必要です。" }, { status: 401 });
  }

  const raw = await request.text().catch(() => "");
  // JSON の枠分を差し引いても data URL の上限を超える本文は読まない。
  if (raw.length > MAX_LOGO_DATA_URL_LENGTH + 64) {
    return NextResponse.json({ error: "ロゴ画像が大きすぎます。" }, { status: 413 });
  }
  let body: { logoDataUrl?: unknown };
  try {
    body = (JSON.parse(raw || "{}") ?? {}) as { logoDataUrl?: unknown };
  } catch {
    return NextResponse.json({ error: "リクエストの形式が正しくありません。" }, { status: 400 });
  }

  const validation = validateLogoDataUrl(body.logoDataUrl);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: validation.status });
  }

  try {
    const updated = await updateEventLogo(access.event.id, validation.dataUrl);
    return NextResponse.json({ logoDataUrl: updated.logo_data_url ?? null });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "ロゴを保存できませんでした。" },
      { status: 400 }
    );
  }
}

/** イベントロゴを削除し、HackRadar ロゴ表示に戻す。未設定でも成功扱い。 */
export async function DELETE() {
  const access = await requireEventOwner();
  if (!access || access instanceof NextResponse) {
    return access ?? NextResponse.json({ error: "ログインが必要です。" }, { status: 401 });
  }

  try {
    await updateEventLogo(access.event.id, null);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "ロゴを削除できませんでした。" },
      { status: 400 }
    );
  }
}
