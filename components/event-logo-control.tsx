"use client";

import { useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { MAX_LOGO_BYTES, MAX_LOGO_DIMENSION } from "@/lib/event-logo";
import type { HackEvent } from "@/lib/types";

/** data URL のデコード後サイズの目安（Base64 は元データの約 4/3 倍）。 */
function dataUrlByteSize(dataUrl: string): number {
  const base64 = dataUrl.split(",")[1] ?? "";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/** 選んだ画像を、長辺 512px 以下・256KiB 以下の WebP data URL に変換する。 */
async function convertToLogoDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_LOGO_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("画像を変換できませんでした。");
    context.drawImage(bitmap, 0, 0, width, height);

    for (const quality of [0.92, 0.85, 0.75, 0.65]) {
      const dataUrl = canvas.toDataURL("image/webp", quality);
      if (!dataUrl.startsWith("data:image/webp")) break; // WebP 非対応環境では PNG で送る
      if (dataUrlByteSize(dataUrl) <= MAX_LOGO_BYTES) return dataUrl;
    }
    const pngDataUrl = canvas.toDataURL("image/png");
    if (dataUrlByteSize(pngDataUrl) <= MAX_LOGO_BYTES) return pngDataUrl;
    throw new Error("画像が大きすぎます。もっと小さい画像か、単純なロゴを選んでください。");
  } finally {
    bitmap.close();
  }
}

/** 運営用：イベントロゴの設定・差し替え・削除。ヘッダーの HackRadar ロゴと差し替わる。 */
export function EventLogoControl({ event }: { event: HackEvent }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [currentLogo, setCurrentLogo] = useState<string | null>(event.logo_data_url ?? null);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setConfirmingDelete(false);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("PNG・JPEG・WebP の画像を選んでください。");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("元の画像は 10MB 以下にしてください。");
      return;
    }
    try {
      setPreview(await convertToLogoDataUrl(file));
    } catch (convertError) {
      setError(
        convertError instanceof Error ? convertError.message : "画像を読み込めませんでした。"
      );
    }
  }

  async function saveLogo() {
    if (!preview) return;
    setIsBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/event/logo", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ logoDataUrl: preview })
      });
      const payload = (await response.json().catch(() => ({}))) as {
        logoDataUrl?: string | null;
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error ?? "ロゴを保存できませんでした。");
      setCurrentLogo(payload.logoDataUrl ?? preview);
      setPreview(null);
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "ロゴを保存できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  async function deleteLogo() {
    setIsBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/event/logo", { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "ロゴを削除できませんでした。");
      }
      setCurrentLogo(null);
      setPreview(null);
      setConfirmingDelete(false);
      router.refresh();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "ロゴを削除できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  const shownLogo = preview ?? currentLogo;

  return (
    <section className="rounded-xl border border-line bg-surface p-3.5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-ink">イベントロゴ</p>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            設定すると、参加者全員の画面ヘッダーが HackRadar ロゴからこのロゴに差し替わります。
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-bold text-ink shadow-soft transition hover:bg-paper2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ImagePlus className="size-4" />
            {currentLogo ? "ロゴを差し替える" : "ロゴを設定"}
          </button>
          {currentLogo && !preview && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setConfirmingDelete(true)}
              className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-medium text-muted transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="size-4" />
              削除
            </button>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="ロゴ画像を選ぶ"
        onChange={(input) => {
          void handleFile(input.target.files?.[0]);
          input.target.value = "";
        }}
      />

      {/* ヘッダーでの見え方をそのまま確認できるプレビュー。 */}
      <div className="mt-3 flex h-14 items-center rounded-xl border border-line/70 bg-paper px-4">
        {shownLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shownLogo} alt={event.name} className="h-9 max-w-[160px] object-contain" />
        ) : (
          <span className="text-xs text-muted">未設定（HackRadar ロゴが表示されます）</span>
        )}
        {preview && <span className="ml-3 text-xs font-medium text-muted">プレビュー（未保存）</span>}
      </div>

      {preview && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setPreview(null)}
            disabled={isBusy}
            className="h-10 flex-1 rounded-xl border border-line bg-surface text-sm font-medium text-ink2 disabled:opacity-50"
          >
            やめる
          </button>
          <button
            type="button"
            onClick={() => void saveLogo()}
            disabled={isBusy}
            className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-ink text-sm font-bold text-white shadow-btn disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isBusy && <LoaderCircle className="size-4 animate-spin" />}
            このロゴで保存
          </button>
        </div>
      )}

      {confirmingDelete && (
        <div className="mt-3 border-t border-line/70 pt-3">
          <p className="text-xs leading-5 text-ink2">
            ロゴを削除すると、ヘッダーは HackRadar ロゴに戻ります。
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={isBusy}
              className="h-10 flex-1 rounded-xl border border-line bg-surface text-sm font-medium text-ink2 disabled:opacity-50"
            >
              やめる
            </button>
            <button
              type="button"
              onClick={() => void deleteLogo()}
              disabled={isBusy}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-hot text-sm font-bold text-white shadow-btn disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isBusy && <LoaderCircle className="size-4 animate-spin" />}
              削除する
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-2 text-xs font-medium text-hot">{error}</p>}
    </section>
  );
}
