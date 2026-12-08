"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, CircleHelp, Github, LayoutDashboard, LogOut } from "lucide-react";
import { AnnouncementBadge } from "@/components/announcement-badge";
import { HackRadarLogo } from "@/components/hackradar-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { EVENT_PICKER_PATH } from "@/lib/entry-routing";
import type { UserRole } from "@/lib/types";

type Viewer = {
  login: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
};

const roleLabels: Record<UserRole, string> = {
  participant: "参加者",
  mentor: "メンター",
  admin: "運営",
  judge: "審査員"
};

// 連絡（運営から）と質問（参加者どうし）を分けて、書く場所を迷わせない。
const navItems = [
  { href: "/dashboard", label: "開発状況", shortLabel: "開発", icon: LayoutDashboard },
  { href: "/announcements", label: "お知らせ", shortLabel: "お知らせ", icon: Bell },
  { href: "/help", label: "質問", shortLabel: "質問", icon: CircleHelp }
];

export function Nav({
  authConfigured = false,
  viewer = null,
  eventBrand = null
}: {
  authConfigured?: boolean;
  viewer?: Viewer | null;
  /** 運営がイベントロゴを設定している場合だけ渡る。ヘッダーはそのロゴに差し替わる。 */
  eventBrand?: { logoDataUrl: string; eventName: string } | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [brandFailed, setBrandFailed] = useState(false);
  const showEventLogo = Boolean(eventBrand && !brandFailed);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.localStorage.removeItem("hackverse-session");
    router.push("/");
    router.refresh();
  }

  return (
    <nav className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex min-w-0 max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href={viewer ? EVENT_PICKER_PATH : "/"}
          aria-label={viewer ? "イベント一覧・切り替え" : "HackRadar トップ"}
          title={viewer ? "イベント一覧・切り替え" : undefined}
          className="flex shrink-0 items-center gap-2.5"
        >
          {showEventLogo && eventBrand ? (
            // イベントロゴは data URL のため next/image を通さず、そのまま表示する。
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={eventBrand.logoDataUrl}
              alt={eventBrand.eventName}
              className="h-9 max-w-[160px] object-contain"
              onError={() => setBrandFailed(true)}
            />
          ) : (
            <>
              <HackRadarLogo className="size-9" />
              <span className="hidden text-sm font-bold tracking-tight text-ink sm:block">
                HackRadar
              </span>
            </>
          )}
        </Link>

        <div className="flex items-center gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition-[box-shadow,background-color,color] ${
                  isActive
                    ? "bg-ink text-white shadow-btn"
                    : "text-ink2 hover:bg-paper2 hover:text-ink"
                }`}
              >
                <Icon className="size-4" />
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
                {/* 運営のお知らせに気づかないまま進むのを防ぐ。 */}
                {item.href === "/announcements" && <AnnouncementBadge />}
              </Link>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          {viewer ? (
            <>
            <span className="hidden items-center gap-2 rounded-xl border border-line/70 bg-surface py-1 pl-1.5 pr-3 shadow-soft sm:flex">
              {viewer.avatarUrl ? (
                <Image
                  src={viewer.avatarUrl}
                  alt=""
                  width={24}
                  height={24}
                  className="size-6 rounded-full"
                />
              ) : (
                <span className="grid size-6 place-items-center rounded-full bg-paper2 text-xs text-muted">
                  {viewer.displayName.slice(0, 1)}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium text-ink">
                  {viewer.displayName}
                </span>
                <span className="block truncate text-[11px] text-muted">
                  {roleLabels[viewer.role]}
                </span>
              </span>
            </span>
            <button
              type="button"
              onClick={logout}
              aria-label="ログアウト"
              className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-surface text-muted shadow-soft transition-[box-shadow,color,transform] hover:text-ink active:translate-y-px active:shadow-pressed"
            >
              <LogOut className="size-4" />
            </button>
            </>
          ) : authConfigured ? (
            <a
              href="/api/auth/github"
              className="flex h-9 shrink-0 items-center gap-2 rounded-xl bg-ink px-3 text-sm font-medium text-white shadow-btn transition-[box-shadow,background-color,transform] hover:bg-ink2 active:translate-y-px active:shadow-pressed"
            >
              <Github className="size-4" />
              <span className="hidden sm:inline">ログイン</span>
            </a>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
