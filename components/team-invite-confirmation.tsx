import Link from "next/link";

export function TeamInviteConfirmation({
  teamName,
  onConfirm,
  onCancel
}: {
  teamName: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const secondaryAction =
    "rounded-xl border border-line px-3 py-3 text-center text-sm font-medium text-ink";

  return (
    <div className="mb-4 rounded-2xl border border-line bg-paper p-4 shadow-soft">
      <h2 className="text-lg font-bold text-ink">
        「{teamName || "このチーム"}」で参加しますか？
      </h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        はいを押すと、参加者としてログイン・参加手続きに進みます。
      </p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <button type="button" onClick={onConfirm} className="rounded-xl bg-ink px-3 py-3 text-sm font-bold text-white">
          はい
        </button>
        <button type="button" onClick={onCancel} className={secondaryAction}>キャンセル</button>
        <Link href="/help" prefetch={false} className={secondaryAction}>運営に連絡</Link>
      </div>
    </div>
  );
}
