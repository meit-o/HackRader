"use client";

import { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { EventDeleteControl } from "@/components/event-delete-control";
import { EventLogoControl } from "@/components/event-logo-control";
import { EntryHeader } from "@/components/entry-header";
import { OrganizerSignIn } from "@/components/organizer-sign-in";
import { EntryRolePicker, type OnboardingRole } from "@/components/entry-role-picker";
import { ScoreConfigEditor } from "@/components/score-config-editor";
import { ShareLinkButton } from "@/components/share-link-button";
import { TeamInviteConfirmation } from "@/components/team-invite-confirmation";
import { WebhookNotice, type WebhookResult } from "@/components/webhook-notice";
import {
  ChevronDown,
  ChevronLeft,
  LoaderCircle,
  DoorOpen,
  Github,
  LayoutDashboard,
  LogOut,
  Plus,
  Pencil,
  Save,
  Trash2,
  X,
  TriangleAlert
} from "lucide-react";
import type {
  AppSession,
  HackEvent,
  Team,
  TeamInviteView,
  TeamMemberView,
  UserRole
} from "@/lib/types";
import type { JoinedEvent } from "@/lib/store";
import { EVENT_PICKER_PATH, isEventRole } from "@/lib/entry-routing";
import { normalizeGitHubOrganization } from "@/lib/github-organization-input";
import styles from "./public-entry.module.css";

type Viewer = {
  login: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
  githubLogin?: string;
  googleLinked?: boolean;
  signInProvider?: "google";
};

/** GitHub の追加認可で画面を離れる間だけ保持する、参加フォームの入力値。 */
type ParticipantDraft = {
  joinCode: string;
  roomCode: string;
  githubRepo: string;
  manualRepo: boolean;
  pickedRole: OnboardingRole | null;
};

const participantDraftStorageKey = "hackverse-participant-draft";

const roleLabels: Record<UserRole, string> = {
  participant: "参加者",
  mentor: "メンター",
  admin: "運営",
  judge: "審査員"
};

const authErrorMessages: Record<string, string> = {
  not_configured: "GitHubログインが未設定です。環境変数を確認してください。",
  denied: "ログインがキャンセルされました。",
  state_mismatch: "認証の検証に失敗しました。もう一度お試しください。",
  exchange_failed: "GitHubとの通信に失敗しました。もう一度お試しください。",
  google_unavailable: "Googleログインはまだ利用できません。",
  google_failed: "Googleでログインできませんでした。もう一度お試しください。",
  link_invalid: "アカウント連携を続けられませんでした。ログインしてやり直してください。",
  link_conflict: "選んだアカウントは別のHackRadarアカウントで使われています。元のアカウントでログインしてください。"
};

function saveSession(session: AppSession) {
  window.localStorage.setItem("hackverse-session", JSON.stringify(session));
}

/** datetime-local とサーバー保存用ISOを相互に変換する。 */
function toDateTimeLocal(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function toIsoDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-paper px-3 text-sm text-ink shadow-inset outline-none transition-colors placeholder:text-muted/70 hover:border-lineStrong focus:border-pulse";

const primaryButtonClass =
  "flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white shadow-btn transition-[box-shadow,background-color,transform] hover:bg-ink2 active:translate-y-px active:shadow-pressed disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink2">{label}</span>
      {children}
    </label>
  );
}

/** 運営向けの操作は普段畳んでおく。 */
function Collapsible({
  title,
  children,
  openByDefault = false
}: {
  title: string;
  children: React.ReactNode;
  /** イベント作成直後など、次に行う操作を迷わせないために開いておく。 */
  openByDefault?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(openByDefault);

  useEffect(() => {
    if (!openByDefault) return;
    const open = window.setTimeout(() => setIsOpen(true), 0);
    return () => window.clearTimeout(open);
  }, [openByDefault]);

  return (
    <div className="rounded-2xl border border-line/70 bg-surface shadow-soft">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-ink2 transition-colors hover:text-ink"
      >
        {title}
        <ChevronDown
          className={`size-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>
      {isOpen && <div className="border-t border-line p-4">{children}</div>}
    </div>
  );
}

export type RepoOption = {
  fullName: string;
  private: boolean;
  owner: string;
  isOwn: boolean;
};

/**
 * リポジトリの選択肢。自分のものと、Organization・共同編集者として見えているものを
 * 分けて表示する。見覚えのない名前が並ぶ理由が一目で分かるようにするため。
 */
export function RepoOptions({ repos }: { repos: RepoOption[] }) {
  const own = repos.filter((repo) => repo.isOwn);
  const shared = repos.filter((repo) => !repo.isOwn);

  const label = (repo: RepoOption) =>
    `${repo.fullName}${repo.private ? "（プライベート）" : ""}`;

  return (
    <>
      {own.length > 0 && (
        <optgroup label="自分のリポジトリ">
          {own.map((repo) => (
            <option key={repo.fullName} value={repo.fullName}>
              {label(repo)}
            </option>
          ))}
        </optgroup>
      )}

      {shared.length > 0 && (
        <optgroup label="参加しているリポジトリ（Organization・共同編集者）">
          {shared.map((repo) => (
            <option key={repo.fullName} value={repo.fullName}>
              {label(repo)}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}

export function OnboardingClient({
  initialInvites,
  initialEvent,
  initialTeams,
  initialMembers = [],
  ownedEvents = [],
  joinedEvents = [],
  authConfigured,
  googleConfigured = false,
  organizationRepository,
  viewer
}: {
  initialInvites: TeamInviteView[];
  initialEvent: HackEvent | null;
  initialTeams: Team[];
  /** 運営がメンバーの所属を直せるように、誰がどのチームにいるかを渡す。 */
  initialMembers?: TeamMemberView[];
  ownedEvents?: HackEvent[];
  joinedEvents?: JoinedEvent[];
  authConfigured: boolean;
  googleConfigured?: boolean;
  organizationRepository: { configured: boolean; installUrl: string | null } | null;
  viewer: Viewer | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkedRole = searchParams.get("role");
  const hasTeamInvite = Boolean(searchParams.get("code") && searchParams.get("room"));
  const isEventPicker = searchParams.get("flow") === "events";
  const defaultRole = isEventPicker || viewer?.role === "admin" ? viewer?.role ?? null : null;
  const [invites, setInvites] = useState(initialInvites);
  const [teams, setTeams] = useState(initialTeams);
  const [members, setMembers] = useState(initialMembers);
  const [hackEvent, setHackEvent] = useState(initialEvent);
  const [myEvents] = useState(ownedEvents);
  const [myJoinedEvents, setMyJoinedEvents] = useState(joinedEvents);
  const [eventName, setEventName] = useState(initialEvent?.name ?? "");
  const [eventStartsAt, setEventStartsAt] = useState(() => toDateTimeLocal(initialEvent?.starts_at));
  const [eventEndsAt, setEventEndsAt] = useState(() => toDateTimeLocal(initialEvent?.ends_at));
  // joinCode はイベントの招待コード、roomCode はチームの部屋番号。
  // 複数のハッカソンを動かしたときに部屋番号が衝突しないよう、参加時は両方もらう。
  const [joinCode, setJoinCode] = useState(() => searchParams.get("code")?.trim().toUpperCase() ?? "");
  const [roomCode, setRoomCode] = useState(() => searchParams.get("room")?.trim().toUpperCase() ?? "");
  const [newTeamName, setNewTeamName] = useState("");
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editingTeamName, setEditingTeamName] = useState("");
  const [editingGithubRepo, setEditingGithubRepo] = useState("");
  const [repositoryTeamId, setRepositoryTeamId] = useState<string | null>(null);
  const [organizationName, setOrganizationName] = useState("");
  const [organizationOptions, setOrganizationOptions] = useState<string[]>([]);
  const [organizationOptionsState, setOrganizationOptionsState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [organizationOptionsError, setOrganizationOptionsError] = useState("");
  const [organizationInstallUrl, setOrganizationInstallUrl] = useState(organizationRepository?.installUrl ?? null);
  const [repositoryName, setRepositoryName] = useState("");
  const [repositoryError, setRepositoryError] = useState("");
  const [createdRepository, setCreatedRepository] = useState<{ team: Team; webhook: WebhookResult } | null>(null);
  const [githubRepo, setGithubRepo] = useState("");
  const [repos, setRepos] = useState<RepoOption[]>([]);
  const [canListPrivate, setCanListPrivate] = useState(false);
  const [reposState, setReposState] = useState<"idle" | "loading" | "ready" | "error">(
    "idle"
  );
  const [manualRepo, setManualRepo] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [participantJoinMode, setParticipantJoinMode] = useState<"code" | "url">(hasTeamInvite ? "url" : "code");
  const [inviteTeamName, setInviteTeamName] = useState(searchParams.get("team") ?? "");
  const [showInviteConfirm, setShowInviteConfirm] = useState(hasTeamInvite);
  const [eventToLeave, setEventToLeave] = useState<JoinedEvent | null>(null);
  // 最初は役割未選択。選ぶまでその役割の入口を出さない。
  // GitHubの認可から戻ったときに選び直しにならないよう、URLの ?role= からも復元する。
  const [pickedRole, setPickedRole] = useState<OnboardingRole | null>(
    isEventRole(linkedRole) ? linkedRole : hasTeamInvite ? "participant" : defaultRole
  );
  const [message, setMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [webhook, setWebhook] = useState<WebhookResult | null>(null);
  const [openAdminSetup, setOpenAdminSetup] = useState(viewer?.role === "admin" && initialTeams.length === 0);

  // GitHubログイン未設定のローカル環境でも、参加者・運営の入口は
  // 常にGitHubログインに統一する。未設定なら認証APIが明示的に案内する。
  const manualEntry = !authConfigured;
  // 運営セクションは運営ロールのときだけ出す。参加者の視界に入れない。
  const isStaff = viewer?.role === "admin";
  const canManage = isStaff;
  // メンターと審査員はGitHubログイン不要。参加者と運営だけログインを求める。
  const needsLogin = (!viewer && pickedRole !== "mentor" && pickedRole !== "judge") ||
    (viewer?.signInProvider === "google" && pickedRole === "participant");

  useEffect(() => {
    const restoreDraft = window.setTimeout(() => {
      // 招待URL（/?code=イベント&room=部屋番号）で来た人は、入力欄を自動で埋める。
      const sharedCode = searchParams.get("code");
      if (sharedCode) setJoinCode(sharedCode.trim().toUpperCase());

      const sharedRoom = searchParams.get("room");
      if (sharedRoom) setRoomCode(sharedRoom.trim().toUpperCase());

      const sharedTeam = searchParams.get("team");
      if (sharedTeam) setInviteTeamName(sharedTeam);
    
    // Discordなどから招待URLで来た場合は、参加者画面を直接開く。
    // 参加確定は認証後の「チームに参加する」で行うため、URLを開いただけでは登録しない。
      if (sharedCode && sharedRoom) {
        setParticipantJoinMode("url");
        setShowInviteConfirm(true);
      }

    // 認可の往復で役割が消えないよう、URLに残しておいたものを戻す。
      const sharedRole = searchParams.get("role");
      if (isEventRole(sharedRole)) {
        setPickedRole(sharedRole);
      } else if (sharedCode && sharedRoom) {
        setPickedRole("participant");
      }

    // 「プライベートも表示する」は GitHub の認可画面を経由する。
    // URL に含めない入力値を、戻ってきたときに一度だけ復元する。
      try {
        const savedDraft = window.sessionStorage.getItem(participantDraftStorageKey);
        if (savedDraft) {
          const draft = JSON.parse(savedDraft) as Partial<ParticipantDraft>;
          if (!sharedCode && typeof draft.joinCode === "string") setJoinCode(draft.joinCode);
          if (!sharedRoom && typeof draft.roomCode === "string") setRoomCode(draft.roomCode);
          if (typeof draft.githubRepo === "string") setGithubRepo(draft.githubRepo);
          if (typeof draft.manualRepo === "boolean") setManualRepo(draft.manualRepo);
          if (!sharedRole && draft.pickedRole === "participant") setPickedRole("participant");
          window.sessionStorage.removeItem(participantDraftStorageKey);
        }
      } catch {
        // 保存領域が使えない場合でも、認可そのものは続ける。
      }

      const authError = searchParams.get("auth_error");
      if (authError) {
        setMessage(authErrorMessages[authError] ?? "ログインに失敗しました。");
      }
    }, 0);

    return () => window.clearTimeout(restoreDraft);
  }, [initialInvites, searchParams]);

  function preserveParticipantDraft() {
    const draft: ParticipantDraft = {
      joinCode,
      roomCode,
      githubRepo,
      manualRepo,
      pickedRole
    };
    window.sessionStorage.setItem(participantDraftStorageKey, JSON.stringify(draft));
  }

  function participantAuthReturnTo() {
    const params = new URLSearchParams({ role: "participant" });
    if (joinCode.trim()) params.set("code", joinCode.trim().toUpperCase());
    if (roomCode.trim()) params.set("room", roomCode.trim().toUpperCase());
    if (inviteTeamName.trim()) params.set("team", inviteTeamName.trim());
    return `/?${params.toString()}`;
  }

  // 運営としてログインしている場合だけ、選択用にリポジトリ一覧を取りに行く。
  useEffect(() => {
    if (!viewer || viewer.signInProvider === "google") return;

    let cancelled = false;
    const markLoading = window.setTimeout(() => setReposState("loading"), 0);

    fetch("/api/github/repos")
      .then(async (response) => {
        const payload = (await response.json().catch(() => ({}))) as {
          repos?: RepoOption[];
          canListPrivate?: boolean;
          error?: string;
        };
        if (cancelled) return;

        if (!response.ok || !payload.repos) {
          setReposState("error");
          setManualRepo(true);
          return;
        }

        setCanListPrivate(Boolean(payload.canListPrivate));
        setRepos(payload.repos);
        setReposState("ready");
        if (payload.repos.length === 0) setManualRepo(true);
      })
      .catch(() => {
        if (cancelled) return;
        setReposState("error");
        setManualRepo(true);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(markLoading);
    };
  }, [viewer]);

  async function issueTeamInvite(teamId: string) {
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/admin/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamId })
      });
      const payload = (await response.json()) as {
        invite: TeamInviteView;
        error?: string;
      };

      if (!response.ok) throw new Error(payload.error ?? "招待コードを作成できませんでした。");

      setInvites((current) => [payload.invite, ...current]);
      setMessage(`「${payload.invite.team_name}」の部屋番号 ${payload.invite.code} を発行しました。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "作成に失敗しました。");
    } finally {
      setIsBusy(false);
    }
  }

  async function saveEventName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/admin/event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: eventName,
          startsAt: toIsoDateTime(eventStartsAt),
          endsAt: toIsoDateTime(eventEndsAt)
        })
      });
      const payload = (await response.json()) as { event?: HackEvent; error?: string };

      if (!response.ok || !payload.event) {
        throw new Error(payload.error ?? "イベントを保存できませんでした。");
      }

      setHackEvent(payload.event);
      setEventStartsAt(toDateTimeLocal(payload.event.starts_at));
      setEventEndsAt(toDateTimeLocal(payload.event.ends_at));
      setMessage(`参加コード ${payload.event.join_code} を発行しました。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存に失敗しました。");
    } finally {
      setIsBusy(false);
    }
  }

  async function createOwnEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: eventName,
          startsAt: toIsoDateTime(eventStartsAt),
          endsAt: toIsoDateTime(eventEndsAt)
        })
      });
      const payload = (await response.json().catch(() => ({}))) as {
        event?: HackEvent;
        error?: string;
      };
      if (!response.ok || !payload.event) {
        throw new Error(payload.error ?? "イベントを作成できませんでした。");
      }
      saveSession({
        role: "admin",
        displayName: viewer?.displayName ?? "主催者",
        githubUsername: viewer?.login,
        eventId: payload.event.id,
        eventName: payload.event.name
      });
      // 主催者は参加者ではない。まずチームを登録できる運営画面を表示する。
      setTeams([]);
      setInvites([]);
      setMembers([]);
      setHackEvent(payload.event);
      setEventStartsAt(toDateTimeLocal(payload.event.starts_at));
      setEventEndsAt(toDateTimeLocal(payload.event.ends_at));
      openOrganizerSetup();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "イベントを作成できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  function openOrganizerSetup() {
    setOpenAdminSetup(true);
    router.replace(EVENT_PICKER_PATH);
    router.refresh();
  }

  async function openEvent(eventId: string, role: UserRole) {
    setIsBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/events/activate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId, role })
      });
      const payload = (await response.json().catch(() => ({}))) as {
        session?: AppSession;
        error?: string;
      };
      if (!response.ok || !payload.session) {
        throw new Error(payload.error ?? "イベントを開けませんでした。");
      }
      saveSession(payload.session);
      if (role === "admin") {
        openOrganizerSetup();
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "イベントを開けませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  async function leaveJoinedEvent() {
    if (!eventToLeave) return;
    setIsBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/events/leave", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId: eventToLeave.id })
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "イベントから退出できませんでした。");

      setMyJoinedEvents((current) => current.filter((event) => event.id !== eventToLeave.id));
      setEventToLeave(null);
      setMessage(`「${eventToLeave.name}」から退出しました。`);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "イベントから退出できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  async function addTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/admin/event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamName: newTeamName })
      });
      const payload = (await response.json()) as {
        team?: Team;
        invite?: TeamInviteView;
        error?: string;
      };

      if (!response.ok || !payload.team) {
        throw new Error(payload.error ?? "チームを登録できませんでした。");
      }

      setTeams((current) => [...current, payload.team as Team]);
      if (payload.invite) {
        setInvites((current) => [payload.invite as TeamInviteView, ...current]);
        setMessage(
          `チーム「${payload.team.name}」を登録しました。部屋番号は ${payload.invite.code} です。`
        );
      } else {
        setMessage(`チーム「${payload.team.name}」を登録しました。`);
      }
      setNewTeamName("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "登録に失敗しました。");
    } finally {
      setIsBusy(false);
    }
  }

  function startEditingTeam(team: Team) {
    setRepositoryTeamId(null);
    setEditingTeamId(team.id);
    setEditingTeamName(team.name);
    setEditingGithubRepo(team.github_repo ?? "");
  }

  function cancelEditingTeam() {
    setEditingTeamId(null);
    setEditingTeamName("");
    setEditingGithubRepo("");
  }

  function startCreatingRepository(team: Team) {
    cancelEditingTeam();
    setRepositoryTeamId(team.id);
    setRepositoryName(team.name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100));
    setRepositoryError("");
    void loadOrganizationTargets();
  }

  async function loadOrganizationTargets() {
    setOrganizationOptionsState("loading");
    setOrganizationOptionsError("");
    try {
      const response = await fetch("/api/github/organizations", { cache: "no-store" });
      const payload = await response.json() as { organizations?: string[]; installUrl?: string | null; error?: string };
      if (!response.ok || !Array.isArray(payload.organizations)) {
        throw new Error(payload.error ?? "連携済みOrganizationを読み込めませんでした。");
      }
      const options = payload.organizations;
      setOrganizationOptions(options);
      setOrganizationName((current) => current.trim() ? current : options.length === 1 ? options[0] : "");
      setOrganizationInstallUrl(payload.installUrl ?? organizationRepository?.installUrl ?? null);
      setOrganizationOptionsState("ready");
    } catch (error) {
      setOrganizationOptionsState("error");
      setOrganizationOptionsError(error instanceof Error ? error.message : "連携先を確認できませんでした。");
    }
  }

  async function createTeamRepository(event: FormEvent<HTMLFormElement>, teamId: string) {
    event.preventDefault();
    if (isBusy) return;
    let organization: string;
    try {
      organization = normalizeGitHubOrganization(organizationName);
    } catch (error) {
      setRepositoryError((error as Error).message);
      return;
    }
    setIsBusy(true);
    setRepositoryError("");

    try {
      const response = await fetch(`/api/admin/teams/${encodeURIComponent(teamId)}/organization-repository`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ organization, name: repositoryName })
      });
      const payload = await response.json().catch(() => ({})) as {
        team?: Team;
        webhook?: WebhookResult;
        error?: string;
      };
      if (!response.ok || !payload.team || !payload.webhook) {
        setRepositoryError(payload.error ?? "作成結果を確認できませんでした。再試行する前にGitHubで作成結果を確認してください。");
        return;
      }

      const updatedTeam = payload.team;
      setTeams((current) => current.map((team) => team.id === teamId ? updatedTeam : team));
      setInvites((current) => current.map((invite) => invite.team_id === teamId
        ? { ...invite, github_repo: updatedTeam.github_repo }
        : invite));
      setCreatedRepository({ team: updatedTeam, webhook: payload.webhook });
      setRepositoryTeamId(null);
    } catch {
      setRepositoryError("作成結果を確認できませんでした。再試行する前にGitHubで作成結果を確認してください。");
    } finally {
      setIsBusy(false);
    }
  }

  async function updateRegisteredTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTeamId) return;

    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch(`/api/admin/teams/${editingTeamId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: editingTeamName,
          githubRepo: editingGithubRepo.trim() || null
        })
      });
      const payload = (await response.json()) as { team?: Team; error?: string };

      if (!response.ok || !payload.team) {
        throw new Error(payload.error ?? "チームを更新できませんでした。");
      }

      const updatedTeam = payload.team;
      setTeams((current) =>
        current.map((team) => (team.id === updatedTeam.id ? updatedTeam : team))
      );
      setInvites((current) =>
        current.map((invite) =>
          invite.team_id === updatedTeam.id
            ? { ...invite, team_name: updatedTeam.name, github_repo: updatedTeam.github_repo }
            : invite
        )
      );
      setMessage(`チーム「${updatedTeam.name}」を更新しました。`);
      cancelEditingTeam();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "チームを更新できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * 部屋番号を間違えて入った人を直す。
   * toTeamId を渡せば移動、渡さなければそのチームから外すだけ。
   */
  async function fixMembership(
    fromTeamId: string,
    githubUsername: string,
    toTeamId?: string
  ) {
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch(`/api/admin/teams/${fromTeamId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          toTeamId
            ? { moveMember: { githubUsername, toTeamId } }
            : { removeMember: githubUsername }
        )
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? "メンバーを変更できませんでした。");
      }

      setMembers((current) =>
        toTeamId
          ? current.map((member) =>
              member.team_id === fromTeamId &&
              member.github_username === githubUsername
                ? { ...member, team_id: toTeamId }
                : member
            )
          : current.filter(
              (member) =>
                !(
                  member.team_id === fromTeamId &&
                  member.github_username === githubUsername
                )
            )
      );

      setMessage(
        toTeamId
          ? `@${githubUsername} を「${
              teams.find((team) => team.id === toTeamId)?.name ?? "別のチーム"
            }」に移しました。`
          : `@${githubUsername} をチームから外しました。`
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "メンバーを変更できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  /** 誤って作ったチームを消す。スコアが動いているときは確認を挟む。 */
  async function removeTeam(team: Team) {
    const warning =
      team.score > 0
        ? `「${team.name}」には ${team.score} ポイントの記録があります。チームと一緒に活動履歴も消えます。削除しますか？`
        : `「${team.name}」を削除しますか？`;
    if (!window.confirm(warning)) return;

    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch(`/api/admin/teams/${team.id}`, {
        method: "DELETE"
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? "チームを削除できませんでした。");
      }

      setTeams((current) => current.filter((candidate) => candidate.id !== team.id));
      setInvites((current) => current.filter((invite) => invite.team_id !== team.id));
      setMembers((current) => current.filter((member) => member.team_id !== team.id));
      setMessage(`チーム「${team.name}」を削除しました。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "チームを削除できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  async function joinTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/teams/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventCode: joinCode,
          joinCode: roomCode,
          githubRepo: githubRepo || undefined,
          displayName: manualEntry ? displayName : undefined
        })
      });
      const payload = (await response.json()) as {
        session: AppSession;
        repoWarning?: string;
        webhook?: WebhookResult;
        error?: string;
      };

      if (!response.ok) throw new Error(payload.error ?? "チームに参加できませんでした。");

      saveSession(payload.session);

      // A repository/Webhook failure is non-fatal: membership and the session
      // were already created. Continue to the dashboard where it can be retried.
      if (payload.repoWarning) {
        router.push(`/dashboard?repoWarning=${encodeURIComponent(payload.repoWarning)}`);
        return;
      }

      // Webhookを自動で張れなかったときは、手順を読ませてから進んでもらう。
      if (payload.webhook && payload.webhook.status === "skipped") {
        setWebhook(payload.webhook);
        setIsBusy(false);
        return;
      }

      router.push("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "参加に失敗しました。");
    } finally {
      setIsBusy(false);
    }
  }

  async function joinMentor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/mentors/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code: joinCode,
          displayName: displayName || viewer?.displayName,
          specialty
        })
      });
      const payload = (await response.json()) as { session?: AppSession; error?: string };

      if (!response.ok || !payload.session) {
        throw new Error(payload.error ?? "メンター登録に失敗しました。");
      }

      saveSession(payload.session);
      router.push("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "メンター登録に失敗しました。");
    } finally {
      setIsBusy(false);
    }
  }

  async function joinJudge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/judges/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code: joinCode,
          displayName: displayName || viewer?.displayName
        })
      });
      const payload = (await response.json()) as { session?: AppSession; error?: string };

      if (!response.ok || !payload.session) {
        throw new Error(payload.error ?? "審査員として入れませんでした。");
      }

      saveSession(payload.session);
      router.push("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "審査員として入れませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  async function joinAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/admins/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: joinCode })
      });
      const payload = (await response.json()) as { session?: AppSession; error?: string };

      if (!response.ok || !payload.session) {
        throw new Error(payload.error ?? "運営として参加できませんでした。");
      }

      saveSession(payload.session);
      router.push("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "運営として参加できませんでした。");
    } finally {
      setIsBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.localStorage.removeItem("hackverse-session");
    router.replace("/");
    router.refresh();
  }

  function cancelTeamInvite() {
    setShowInviteConfirm(false);
    setPickedRole(null);
    setJoinCode("");
    setRoomCode("");
    setInviteTeamName("");
    setParticipantJoinMode("code");
    router.replace(viewer ? EVENT_PICKER_PATH : "/");
  }

  if (pickedRole === "admin" && needsLogin) {
    const authError = searchParams.get("auth_error");
    return (
      <OrganizerSignIn
        googleConfigured={googleConfigured}
        message={message || (authError ? authErrorMessages[authError] ?? "ログインに失敗しました。" : "")}
        returnTo={
          joinCode.trim()
            ? `/?role=admin&code=${encodeURIComponent(joinCode.trim().toUpperCase())}`
            : undefined
        }
      />
    );
  }

  return (
    <div className={`${styles.page} ${styles.onboardingPage}`}>
      <EntryHeader />
      <main className={styles.onboardingMain}>
        <div className={styles.onboardingTitle}>
          <h1>{pickedRole === "admin" ? canManage ? "イベントを管理" : "イベントを作成" : "イベントに参加"}</h1>
        </div>

        <div className={styles.onboardingPanel}>
          {showInviteConfirm && (
            <TeamInviteConfirmation
              teamName={inviteTeamName}
              onConfirm={() => {
                setShowInviteConfirm(false);
                setPickedRole("participant");
              }}
              onCancel={cancelTeamInvite}
            />
          )}
          {viewer && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-line/70 bg-sand/60 p-3 shadow-inset">
              {viewer.avatarUrl ? (
                <Image
                  src={viewer.avatarUrl}
                  alt=""
                  width={36}
                  height={36}
                  className="size-9 rounded-full"
                />
              ) : (
                <span className="grid size-9 place-items-center rounded-full bg-paper2 text-sm text-muted">
                  {viewer.displayName.slice(0, 1)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">
                  {viewer.displayName}
                </p>
                <p className="truncate font-mono text-xs text-muted">
                  {viewer.githubLogin ? `@${viewer.githubLogin}・` : ""}{roleLabels[viewer.role]}
                </p>
              </div>
              {/* 一度入った人がトップに戻ってきたとき、行き先を失わないようにする。 */}
              <Link
                href="/dashboard"
                aria-label="開発状況を見る"
                title="開発状況を見る"
                className="grid size-8 shrink-0 place-items-center rounded-xl border border-line bg-surface text-muted shadow-soft transition-colors hover:text-ink"
              >
                <LayoutDashboard className="size-3.5" />
              </Link>
              <button
                type="button"
                onClick={logout}
                aria-label="ログアウト"
                className="grid size-8 shrink-0 place-items-center rounded-xl border border-line bg-surface text-muted shadow-soft transition-colors hover:text-ink"
              >
                <LogOut className="size-3.5" />
              </button>
            </div>
          )}

          {pickedRole === null ? (
            <>
              <EntryRolePicker onSelect={setPickedRole} includeOrganizer={Boolean(viewer)} />
              {!viewer && (
                <Link href="/" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm text-ink2 hover:underline">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  トップに戻る
                </Link>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!viewer && pickedRole === "admin") {
                    router.push("/");
                    return;
                  }
                  setPickedRole(null);
                  setMessage("");
                  setWebhook(null);
                }}
                className="mb-4 flex items-center gap-1 text-xs text-muted transition-colors hover:text-ink"
              >
                <ChevronLeft className="size-3.5" />
                {!viewer && pickedRole === "admin" ? "トップに戻る" : "役割を選び直す"}
              </button>

              {pickedRole !== "admin" && myJoinedEvents.some((event) => event.role === pickedRole) && (
                <div className="mb-4 rounded-xl border border-line bg-paper p-4 shadow-inset">
                  <p className="text-sm font-bold text-ink">参加中のハッカソン</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    別のイベントに切り替えると、そのイベントでの役割で開きます。
                  </p>
                  <div className="mt-3 space-y-2">
                    {myJoinedEvents.filter((event) => event.role === pickedRole).map((event) => (
                      <div
                        key={event.id}
                        className="flex items-stretch rounded-lg border border-line bg-paper transition hover:bg-surface"
                      >
                        <button
                          type="button"
                          onClick={() => void openEvent(event.id, event.role)}
                          disabled={isBusy}
                          className="flex min-w-0 flex-1 items-center justify-between px-3 py-2 text-left text-sm text-ink2 disabled:opacity-50"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{event.name}</span>
                            <span className="block truncate text-xs text-muted">
                              {event.teamName ?? roleLabels[event.role]}
                            </span>
                            {event.teamGithubRepo && (
                              <span className="mt-0.5 flex items-center gap-1 truncate font-mono text-[11px] text-muted">
                                <Github className="size-3 shrink-0" />
                                {event.teamGithubRepo}
                              </span>
                            )}
                          </span>
                          <span className="ml-3 shrink-0 text-xs font-medium text-pulse">開く</span>
                        </button>
                        {event.role === "participant" && (
                          <button
                            type="button"
                            onClick={() => setEventToLeave(event)}
                            disabled={isBusy}
                            className="grid w-11 shrink-0 place-items-center border-l border-line text-muted transition hover:bg-hot/10 hover:text-hot disabled:opacity-50"
                            aria-label={`${event.name} から退出する`}
                            title="このハッカソンから退出する"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {needsLogin ? (
                <>
                  <p className="mb-4 text-sm leading-6 text-ink2">
                    参加者はGitHubログインが必要です。リポジトリの選択とWebhookの自動設定に使います。
                  </p>
                  <a
                    href={`/api/auth/github?return_to=${encodeURIComponent(
                      pickedRole === "participant"
                        ? participantAuthReturnTo()
                        : `/?role=${pickedRole}`
                    )}`}
                    className={`${styles.providerButton} ${styles.githubButton}`}
                  >
                    <Github className="size-5" />
                    GitHubでログイン
                  </a>
                </>
              ) : pickedRole === "admin" ? (
                <>
                {googleConfigured && viewer && (
                  <div className="mb-3 flex flex-wrap gap-3 text-sm font-medium text-ink">
                    {viewer.signInProvider === "google" && (
                      <a href="/api/auth/github?link=1" className="underline underline-offset-4">
                        {viewer.githubLogin ? "GitHub連携を有効にする" : "GitHubアカウントを連携する"}
                      </a>
                    )}
                    {viewer.githubLogin && !viewer.googleLinked && (
                      <a href="/api/auth/google?link=1" className="underline underline-offset-4">
                        Googleログインを追加する
                      </a>
                    )}
                  </div>
                )}
                {canManage ? (
                  <div className="space-y-3">
                    {/* 運営はチームに参加しないので、自動では画面が切り替わらない。
                        ここに入口を置かないとダッシュボードへ行く手段が無くなる。 */}
                    <Link href="/dashboard" className={primaryButtonClass}>
                      <LayoutDashboard className="size-5" />
                      開発状況を見る
                    </Link>
                    <p className="rounded-xl border border-line bg-paper px-3 py-4 text-xs leading-5 text-muted shadow-inset">
                      イベント作成・チーム登録・配点の変更は、下の「運営の方：…」から操作してください。
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {joinCode.trim().toUpperCase().startsWith("ADMIN-") && (
                      <form onSubmit={joinAdmin} className="space-y-3 rounded-xl border border-line bg-paper p-4 shadow-inset">
                        <p className="text-sm leading-6 text-ink2">
                          運営への招待が届いています。このイベントの共同主催者として参加すると、
                          イベント削除と運営招待の発行以外の運営操作ができるようになります。
                        </p>
                        <Field label="運営招待コード">
                          <input
                            value={joinCode}
                            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                            className={`${inputClass} font-mono`}
                            placeholder="ADMIN-…"
                            required
                          />
                        </Field>
                        <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                          <Plus className="size-4" />
                          運営として参加する
                        </button>
                      </form>
                    )}
                    <form onSubmit={createOwnEvent} className="space-y-3 rounded-xl border border-line bg-paper p-4 shadow-inset">
                      <p className="text-sm leading-6 text-ink2">
                        新しいハッカソンを作成すると、あなたがそのイベントだけの主催者になります。
                      </p>
                      <Field label="イベント名">
                        <input
                          value={eventName}
                          onChange={(event) => setEventName(event.target.value)}
                          className={inputClass}
                          placeholder="例：秋のハッカソン 2026"
                          required
                        />
                      </Field>
                      <Field label="開始日時">
                        <input
                          type="datetime-local"
                          value={eventStartsAt}
                          onChange={(event) => setEventStartsAt(event.target.value)}
                          className={inputClass}
                          required
                        />
                      </Field>
                      <Field label="終了日時">
                        <input
                          type="datetime-local"
                          value={eventEndsAt}
                          onChange={(event) => setEventEndsAt(event.target.value)}
                          className={inputClass}
                          required
                        />
                      </Field>
                      <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                        <Plus className="size-4" />
                        このイベントを主催する
                      </button>
                    </form>

                    {myEvents.length > 0 && (
                      <div className="rounded-xl border border-line bg-paper p-4 shadow-inset">
                        <p className="text-sm font-bold text-ink">自分が主催しているイベント</p>
                        <div className="mt-3 space-y-2">
                          {myEvents.map((event) => (
                            <button
                              key={event.id}
                              type="button"
                              onClick={() => void openEvent(event.id, "admin")}
                              disabled={isBusy}
                              className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-sm text-ink2 transition hover:bg-surface disabled:opacity-50"
                            >
                              <span>{event.name}</span>
                              <span className="font-mono text-xs text-muted">{event.join_code}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {!joinCode.trim().toUpperCase().startsWith("ADMIN-") && (
                      <form onSubmit={joinAdmin} className="space-y-3 rounded-xl border border-line bg-paper p-4 shadow-inset">
                        <p className="text-sm font-bold text-ink">運営に招待されている方</p>
                        <p className="text-xs leading-5 text-muted">
                          主催者から受け取った運営招待コード（ADMIN-…）を入力すると、そのイベントの共同主催者として参加できます。
                        </p>
                        <Field label="運営招待コード">
                          <input
                            value={joinCode}
                            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                            className={`${inputClass} font-mono`}
                            placeholder="ADMIN-…"
                            required
                          />
                        </Field>
                        <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                          <Plus className="size-4" />
                          運営として参加する
                        </button>
                      </form>
                    )}
                  </div>
                )}
                </>
              ) : pickedRole === "judge" ? (
                <form onSubmit={joinJudge} className="space-y-4">
                  <p className="text-xs leading-5 text-muted">
                    審査員はGitHubログイン不要です。開発状況・技術スタック・お知らせ・質問掲示板を閲覧でき、
                    投稿はできません。
                  </p>

                  <Field label="招待コード">
                    <input
                      value={joinCode}
                      onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                      className={inputClass}
                      placeholder="JUDGE-…"
                      required
                    />
                    <p className="mt-1.5 text-xs leading-5 text-muted">
                      運営から届いた審査員専用の招待URLを開くと自動で入ります。参加者用のコードでは入れません。
                    </p>
                  </Field>

                  <Field label="名前">
                    <input
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      className={inputClass}
                      placeholder={viewer?.displayName ?? "表示名"}
                      required
                    />
                  </Field>

                  <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                    <DoorOpen className="size-4" />
                    開発状況を見る
                  </button>
                </form>
              ) : pickedRole === "mentor" ? (
                <form onSubmit={joinMentor} className="space-y-4">
                  <p className="text-xs leading-5 text-muted">
                    メンターはGitHubログイン不要です。運営から配られたコードで入れます。
                  </p>

                  <Field label="招待コード">
                    <input
                      value={joinCode}
                      onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                      className={inputClass}
                      placeholder="ABCD-2345"
                      required
                    />
                    <p className="mt-1.5 text-xs leading-5 text-muted">
                      運営から配られたメンター用の全体コードを入力してください。
                    </p>
                  </Field>

                  <Field label="名前">
                    <input
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      className={inputClass}
                      placeholder={viewer?.displayName ?? "表示名"}
                      required
                    />
                  </Field>

                  <Field label="得意なこと">
                    <input
                      value={specialty}
                      onChange={(event) => setSpecialty(event.target.value)}
                      className={inputClass}
                      placeholder="例）Next.js / UI設計 / Firebase"
                      required
                    />
                  </Field>

                  <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                    <DoorOpen className="size-4" />
                    ダッシュボードに参加する
                  </button>
                </form>
              ) : (
                <form onSubmit={joinTeam} className="space-y-4">
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-paper p-1 shadow-inset">
                    <button
                      type="button"
                      onClick={() => setParticipantJoinMode("code")}
                      className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                        participantJoinMode === "code"
                          ? "bg-ink text-white shadow-soft"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      部屋番号で参加
                    </button>
                    <button
                      type="button"
                      onClick={() => setParticipantJoinMode("url")}
                      className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                        participantJoinMode === "url"
                          ? "bg-ink text-white shadow-soft"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      招待URLで参加
                    </button>
                  </div>

                  {participantJoinMode === "url" && (
                    <p className="rounded-xl border border-pulse/25 bg-pulse/5 px-3 py-2.5 text-xs leading-5 text-ink2">
                      Discordなどで受け取った招待URLから来ると、イベントコードと部屋番号が自動入力されます。
                      認証後に「チームに参加する」を押すと参加が確定します。
                    </p>
                  )}

                  {manualEntry && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-sun/30 bg-sun/10 px-3 py-2.5 text-xs leading-5 text-sun shadow-soft">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        GitHubログインは未設定です。いまは名前を入れて参加できます。
                      </span>
                    </div>
                  )}

                  <Field label="招待コード（イベント）">
                    <input
                      value={joinCode}
                      onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                      className={inputClass}
                      placeholder="ABCD-2345"
                      required
                    />
                    <p className="mt-1.5 text-xs leading-5 text-muted">
                      どのハッカソンに参加するかを決めるコードです。参加者全員で同じものを使います。
                    </p>
                  </Field>

                  <Field label="部屋番号（チーム）">
                    <input
                      value={roomCode}
                      onChange={(event) => setRoomCode(event.target.value.toUpperCase())}
                      className={inputClass}
                      placeholder="WXYZ-6789"
                      required
                    />
                    <p className="mt-1.5 text-xs leading-5 text-muted">
                      自分のチーム専用のコードです。チームごとに違うものが配られます。
                    </p>
                  </Field>

                  {manualEntry && !viewer && (
                    <Field label="表示名">
                      <input
                        value={displayName}
                        onChange={(event) => setDisplayName(event.target.value)}
                        className={inputClass}
                        placeholder="表示名"
                        required
                      />
                    </Field>
                  )}

                  <Field label="チームのGitHubリポジトリ（あとからでも可）">
                    {reposState === "loading" ? (
                      <p className="flex h-11 items-center gap-2 rounded-xl border border-line bg-paper px-3 text-sm text-muted shadow-inset">
                        <LoaderCircle className="size-4 animate-spin" />
                        リポジトリを読み込んでいます...
                      </p>
                    ) : manualRepo ? (
                      <input
                        value={githubRepo}
                        onChange={(event) => setGithubRepo(event.target.value)}
                        className={inputClass}
                        placeholder="https://github.com/owner/repository"
                      />
                    ) : (
                      <select
                        value={githubRepo}
                        onChange={(event) => setGithubRepo(event.target.value)}
                        className={inputClass}
                      >
                        <option value="">あとで設定する</option>
                        <RepoOptions repos={repos} />
                      </select>
                    )}

                    {reposState === "ready" && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            setManualRepo((current) => !current);
                            setGithubRepo("");
                          }}
                          className="text-xs text-muted underline underline-offset-2 transition-colors hover:text-ink"
                        >
                          {manualRepo ? "一覧から選ぶ" : "一覧に無い（URLを貼り付ける）"}
                        </button>

                        {!canListPrivate && (
                          <a
                            href={`/api/auth/github?private=1&return_to=${encodeURIComponent(
                              participantAuthReturnTo()
                            )}`}
                            onClick={preserveParticipantDraft}
                            className="text-xs text-pulse underline underline-offset-2"
                          >
                            プライベートも表示する
                          </a>
                        )}
                      </div>
                    )}

                    {reposState === "ready" && !canListPrivate && (
                      <p className="mt-1.5 text-xs leading-5 text-muted">
                        いまはパブリックリポジトリだけが表示されています。
                      </p>
                    )}

                    {reposState === "error" && (
                      <p className="mt-1.5 text-xs leading-5 text-muted">
                        リポジトリ一覧を取得できませんでした。手入力するか、あとから設定できます。
                      </p>
                    )}
                  </Field>

                  <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                    <DoorOpen className="size-4" />
                    チームに参加する
                  </button>
                </form>
              )}
            </>
          )}

          {webhook && (
            <div className="mt-4 space-y-3">
              <WebhookNotice result={webhook} githubRepo={githubRepo} />
              <button
                type="button"
                onClick={() => router.push("/dashboard")}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-ink px-4 text-sm font-bold text-white shadow-btn transition-[box-shadow,background-color,transform] hover:bg-ink2 active:translate-y-px active:shadow-pressed"
              >
                ダッシュボードへ進む
              </button>
            </div>
          )}

          {message && (
            <p
              role="status"
              className="mt-4 rounded-xl border border-sun/30 bg-sun/10 px-3 py-2.5 text-xs leading-5 text-sun shadow-soft"
            >
              {message}
            </p>
          )}
        </div>

        {canManage && pickedRole === "admin" && (
          <Collapsible
            title="運営の方：イベントとチームを登録する"
            openByDefault={openAdminSetup}
          >
            <form onSubmit={saveEventName} className="space-y-4">
              <Field label="イベント名">
                <input
                  value={eventName}
                  onChange={(event) => setEventName(event.target.value)}
                  className={inputClass}
                  placeholder="例）出雲ハッカソン 2026"
                  required
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="開始日時">
                  <input
                    type="datetime-local"
                    value={eventStartsAt}
                    onChange={(event) => setEventStartsAt(event.target.value)}
                    className={inputClass}
                    required
                  />
                </Field>
                <Field label="終了日時">
                  <input
                    type="datetime-local"
                    value={eventEndsAt}
                    onChange={(event) => setEventEndsAt(event.target.value)}
                    className={inputClass}
                    required
                  />
                </Field>
              </div>
              <p className="-mt-2 text-xs leading-5 text-muted">
                ダッシュボードの残り時間と、終了後のイベント削除の解錠に使います。
              </p>
              <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                <Plus className="size-4" />
                {hackEvent ? "イベント名を更新する" : "イベントを作る"}
              </button>
            </form>

            {hackEvent && (
              <div className="mt-4 rounded-xl border border-line/70 bg-sand/60 p-4 shadow-inset">
                <p className="text-xs font-medium text-ink2">招待コード（イベント共通）</p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-pulse">
                  {hackEvent.join_code}
                </p>
                <p className="mt-1.5 text-xs leading-5 text-muted">
                  どのハッカソンかを表すコードです。参加者にはこれと、下のチームごとの
                  部屋番号の<strong className="font-bold">2つ</strong>を渡します。
                  各チームの「招待URL」を使えば両方が自動で入るので、そちらが確実です。
                  メンターと審査員には、下のそれぞれ専用の招待URLを渡してください。
                </p>
                <div className="mt-3">
                  <ShareLinkButton
                    url={`/?code=${encodeURIComponent(hackEvent.mentor_invite_code ?? hackEvent.join_code)}`}
                    label="メンター用の招待URLを送る"
                    title="HackRadar にメンターとして参加"
                    text="このリンクからメンター登録できます。"
                    onDone={setMessage}
                  />
                </div>
                {hackEvent.judge_invite_code && (
                  <div className="mt-3">
                    <ShareLinkButton
                      url={`/?role=judge&code=${encodeURIComponent(hackEvent.judge_invite_code)}`}
                      label="審査員用の招待URLを送る"
                      title="HackRadar に審査員として参加"
                      text="このリンクから審査員として入れます。"
                      onDone={setMessage}
                    />
                  </div>
                )}
                {hackEvent.admin_invite_code && (
                  <div className="mt-3">
                    <ShareLinkButton
                      url={`/?role=admin&code=${encodeURIComponent(hackEvent.admin_invite_code)}`}
                      label="運営用の招待URLを送る"
                      title="HackRadar に運営として参加"
                      text="このリンクから運営（共同主催者）として参加できます。"
                      onDone={setMessage}
                    />
                    <p className="mt-1.5 text-xs leading-5 text-muted">
                      運営に招待した人は、イベント削除と運営招待の発行以外の運営操作ができます。
                      運営招待の発行は主催者本人だけです。
                    </p>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={addTeam} className="mt-5 space-y-4 border-t border-line pt-5">
              <Field label="チーム名を追加">
                <input
                  value={newTeamName}
                  onChange={(event) => setNewTeamName(event.target.value)}
                  className={inputClass}
                  placeholder="例）Team Aurora"
                  required
                />
                <p className="mt-1.5 text-xs leading-5 text-muted">
                  登録後、参加者が既存のリポジトリを連携するか、運営がOrganizationに新しく作成できます。
                </p>
              </Field>
              <button type="submit" disabled={isBusy} className={primaryButtonClass}>
                <Plus className="size-4" />
                チームを登録する
              </button>
            </form>

            {organizationRepository && (
              <div className="mt-5 border-t border-line pt-5">
                <h3 className="text-sm font-bold text-ink">Organizationのリポジトリ作成</h3>
                {!organizationRepository.configured && (
                  <p id="organization-repository-setup" className="mt-2 text-xs leading-5 text-ink2">
                    GitHub Appの接続設定が必要です。アプリ管理者が設定を完了すると、各チームの作成ボタンが利用できます。
                  </p>
                )}
                {teams.length === 0 && (
                  <>
                    <p id="organization-repository-team" className="mt-2 text-xs leading-5 text-muted">
                      {hackEvent
                        ? "まず上のフォームからチームを登録してください。登録したチームごとにリポジトリを作成できます。"
                        : "まずイベントを作り、チームを登録してください。登録したチームごとにリポジトリを作成できます。"}
                    </p>
                    <button type="button" disabled aria-describedby="organization-repository-team"
                      className="mt-2 min-h-9 text-xs font-medium text-muted disabled:opacity-60">
                      Organizationにリポジトリを作成
                    </button>
                  </>
                )}
              </div>
            )}

            {teams.length > 0 && (
              <ul className="mt-4 space-y-2 border-t border-line pt-4">
                {teams.map((team) => {
                  const invite = invites.find((candidate) => candidate.team_id === team.id);
                  const teamMembers = members.filter(
                    (member) => member.team_id === team.id
                  );

                  return (
                  <li key={team.id} className="rounded-xl border border-line/70 bg-paper p-3">
                    {editingTeamId === team.id ? (
                      <form onSubmit={updateRegisteredTeam} className="space-y-2.5">
                        <input
                          value={editingTeamName}
                          onChange={(event) => setEditingTeamName(event.target.value)}
                          className={inputClass}
                          aria-label={`${team.name}のチーム名`}
                          placeholder="チーム名"
                          required
                        />
                        <input
                          value={editingGithubRepo}
                          onChange={(event) => setEditingGithubRepo(event.target.value)}
                          className={inputClass}
                          aria-label={`${team.name}のGitHubリポジトリ`}
                          placeholder="https://github.com/owner/repository（任意）"
                        />
                        <p className="text-xs leading-5 text-muted">
                          GitHub Organization内の既存リポジトリのURLも入力できます。
                        </p>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={cancelEditingTeam}
                            className="grid size-9 place-items-center rounded-xl border border-line bg-surface text-muted shadow-soft transition-colors hover:text-ink"
                            aria-label="編集をキャンセル"
                            title="キャンセル"
                          >
                            <X className="size-4" />
                          </button>
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="grid size-9 place-items-center rounded-xl bg-ink text-white shadow-btn transition-colors hover:bg-ink2 disabled:opacity-40"
                            aria-label="チームを保存"
                            title="保存"
                          >
                            <Save className="size-4" />
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-ink2">{team.name}</p>
                          <p className="mt-1 truncate font-mono text-[11px] text-muted">
                            {team.github_repo ?? "リポジトリ未設定"}
                          </p>
                          <div className="mt-2 flex items-center gap-2">
                            <span className="text-[11px] text-muted">部屋番号</span>
                            {invite ? (
                              <>
                                <code className="font-mono text-xs font-bold tracking-wide text-pulse">
                                  {invite.code}
                                </code>
                                {hackEvent && (
                                  <ShareLinkButton
                                    variant="quiet"
                                    label="招待URLを送る"
                                    title={`HackRadar「${team.name}」への招待`}
                                    text="このリンクを開くとチームに参加できます。"
                                    url={`/?code=${encodeURIComponent(
                                    hackEvent.join_code
                                    )}&room=${encodeURIComponent(invite.code)}&team=${encodeURIComponent(team.name)}`}
                                    onDone={setMessage}
                                  />
                                )}
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void issueTeamInvite(team.id)}
                                disabled={isBusy}
                                className="text-[11px] font-medium text-pulse underline underline-offset-2 disabled:opacity-40"
                              >
                                発行する
                              </button>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => startEditingTeam(team)}
                          disabled={isBusy}
                          className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-surface text-muted shadow-soft transition-colors hover:text-ink"
                          aria-label={`${team.name}を編集`}
                          title="チームを編集"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeTeam(team)}
                          disabled={isBusy}
                          className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-surface text-muted shadow-soft transition-colors hover:border-hot/40 hover:text-hot disabled:opacity-40"
                          aria-label={`${team.name}を削除`}
                          title="チームを削除"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    )}

                    {!team.github_repo && editingTeamId !== team.id && (
                      <p className="mt-3 text-xs leading-5 text-ink2">
                        GitHub Organization内の既存リポジトリも、このチームに割り当てられます。
                        チーム右上の鉛筆アイコンから、リポジトリのURLを入力してください。
                      </p>
                    )}

                    {organizationRepository && !team.github_repo && editingTeamId !== team.id && (
                      repositoryTeamId === team.id ? (
                        <form onSubmit={(event) => void createTeamRepository(event, team.id)} className="mt-3 space-y-3 border-t border-line/70 pt-3">
                          <p className="text-xs leading-5 text-ink2">
                            非公開リポジトリを作成して、このチームに連携します。参加者のアクセス権は作成後にGitHubで設定してください。
                          </p>
                          {organizationInstallUrl && (
                            <a href={organizationInstallUrl} target="_blank" rel="noreferrer" className="inline-block text-xs font-medium text-pulse underline underline-offset-2">
                              GitHub AppをOrganizationにインストール
                            </a>
                          )}
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Field label="Organization名またはURL">
                              <input value={organizationName} onChange={(event) => setOrganizationName(event.target.value)}
                                list={`organization-targets-${team.id}`} aria-describedby={`organization-hint-${team.id}`}
                                className={inputClass} placeholder="https://github.com/58hackathon"
                                autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={isBusy} required />
                              <datalist id={`organization-targets-${team.id}`}>
                                {organizationOptions.map((name) => <option key={name} value={name} />)}
                              </datalist>
                            </Field>
                            <Field label="リポジトリ名">
                              <input value={repositoryName} onChange={(event) => setRepositoryName(event.target.value)}
                                className={inputClass} placeholder="team-alpha" maxLength={100} autoCapitalize="none" spellCheck={false} disabled={isBusy} required />
                            </Field>
                          </div>
                          <p id={`organization-hint-${team.id}`} className="text-xs leading-5 text-muted">
                            連携済みOrganizationを候補から選ぶか、名前・URLを入力してください。GitHub AppのインストールとOrganizationのオーナー権限が必要です。
                          </p>
                          {organizationOptionsState === "loading" && <p role="status" className="text-xs text-muted">利用できるOrganizationを確認しています…</p>}
                          {organizationOptionsState === "ready" && organizationOptions.length === 0 && (
                            <p role="status" className="text-xs leading-5 text-ink2">GitHub AppをインストールしたOrganizationのオーナーとしてログインし、一覧を再読み込みしてください。</p>
                          )}
                          {organizationOptionsError && <p role="alert" className="text-xs leading-5 text-hot">{organizationOptionsError}</p>}
                          <button type="button" onClick={() => void loadOrganizationTargets()} disabled={isBusy || organizationOptionsState === "loading"}
                            className="text-xs font-medium text-pulse underline underline-offset-2 disabled:opacity-40">連携先の一覧を再読み込み</button>
                          {repositoryError && <p role="alert" className="text-xs leading-5 text-hot">{repositoryError}</p>}
                          <div className="flex flex-col gap-2 sm:flex-row-reverse">
                            <button type="submit" disabled={isBusy || !organizationName.trim() || !repositoryName.trim()} className={`${primaryButtonClass} sm:w-auto`}>
                              {isBusy ? "作成中…" : "非公開リポジトリを作成"}
                            </button>
                            <button type="button" disabled={isBusy} onClick={() => setRepositoryTeamId(null)}
                              className="h-12 rounded-xl border border-line px-4 text-sm font-medium text-ink2 hover:border-lineStrong disabled:opacity-40">
                              キャンセル
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button type="button" disabled={isBusy || !organizationRepository.configured}
                          aria-describedby={!organizationRepository.configured ? "organization-repository-setup" : undefined}
                          onClick={() => startCreatingRepository(team)}
                          className="mt-2 min-h-9 text-xs font-medium text-pulse underline underline-offset-2 disabled:opacity-40">
                          Organizationにリポジトリを作成
                        </button>
                      )
                    )}

                    {createdRepository?.team.id === team.id && team.github_repo && createdRepository.team.github_repo === team.github_repo && (
                      <div role="status" className="mt-3 space-y-2">
                        <p className="text-xs leading-5 text-ink2">
                          リポジトリ <a href={`https://github.com/${team.github_repo}`} target="_blank" rel="noreferrer" className="break-all font-medium text-pulse underline underline-offset-2">{team.github_repo}</a>
                          {" を作成しました。GitHubでチームメンバーにアクセス権を付与してください。"}
                        </p>
                        <WebhookNotice result={createdRepository.webhook} githubRepo={team.github_repo} />
                      </div>
                    )}

                    {/* 部屋番号を間違えて入る事故は必ず起きるので、その場で直せるようにする。 */}
                    {editingTeamId !== team.id && teamMembers.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5 border-t border-line/70 pt-2.5">
                        {teamMembers.map((member) => (
                          <li
                            key={member.github_username}
                            className="flex items-center gap-2"
                          >
                            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink2">
                              @{member.github_username}
                            </span>
                            <label className="shrink-0">
                              <span className="sr-only">
                                @{member.github_username} の移動先
                              </span>
                              <select
                                value=""
                                disabled={isBusy || teams.length < 2}
                                onChange={(event) => {
                                  const toTeamId = event.target.value;
                                  if (!toTeamId) return;
                                  void fixMembership(
                                    team.id,
                                    member.github_username,
                                    toTeamId
                                  );
                                }}
                                className="h-8 max-w-32 rounded-lg border border-line bg-paper px-1.5 text-[11px] text-ink2 shadow-inset outline-none focus:border-pulse disabled:opacity-40"
                              >
                                <option value="">移動先…</option>
                                {teams
                                  .filter((candidate) => candidate.id !== team.id)
                                  .map((candidate) => (
                                    <option key={candidate.id} value={candidate.id}>
                                      {candidate.name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                void fixMembership(team.id, member.github_username)
                              }
                              disabled={isBusy}
                              className="shrink-0 text-[11px] font-medium text-muted underline underline-offset-2 transition-colors hover:text-hot disabled:opacity-40"
                            >
                              外す
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                  );
                })}
              </ul>
            )}

            {hackEvent && (
              <div className="mt-5 grid gap-3 border-t border-line pt-5">
                <EventLogoControl event={hackEvent} />
                <EventDeleteControl event={hackEvent} />
              </div>
            )}
          </Collapsible>
        )}

        {canManage && pickedRole === "admin" && (
          <Collapsible title="運営の方：アクションの配点を決める">
            <ScoreConfigEditor onMessage={setMessage} />
          </Collapsible>
        )}

      </main>
      {eventToLeave && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-ink/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-event-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-paper p-5 shadow-card">
            <div className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-hot/10 text-hot">
                <TriangleAlert className="size-5" />
              </div>
              <div>
                <h2 id="leave-event-title" className="font-bold text-ink">
                  このハッカソンを退出しますか？
                </h2>
                <p className="mt-1 text-sm font-medium text-ink2">{eventToLeave.name}</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-ink2">
              あなたの参加とチーム所属を外します。チームの活動記録・スコア・他の参加者の情報は消えません。
              もう一度参加するには、運営から部屋番号を受け取ってください。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEventToLeave(null)}
                disabled={isBusy}
                className="h-10 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink2 transition hover:text-ink disabled:opacity-50"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void leaveJoinedEvent()}
                disabled={isBusy}
                className="flex h-10 items-center gap-2 rounded-xl bg-hot px-4 text-sm font-bold text-white shadow-btn transition hover:brightness-95 disabled:opacity-50"
              >
                {isBusy ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                退出する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
