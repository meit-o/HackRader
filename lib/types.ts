export type ActivityType =
  | "push"
  | "pull_request_opened"
  | "pull_request_merged"
  | "issue_closed"
  | "review";

export type HelpStatus = "open" | "helping" | "solved";

/** 相談チャットは「チーム ↔ 運営」の1本だけ。 */
export type ChatChannel = "staff";

/**
 * 参加者・メンター・運営・審査員で、ダッシュボード上の権限と表示を分ける。
 * 審査員は閲覧専用で、開発状況とお知らせだけを見る。
 */
export type UserRole = "participant" | "mentor" | "admin" | "judge";
export type StateView = "dashboard" | "help" | "announcements";

export type User = {
  id: string;
  github_username: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  specialty?: string | null;
  created_at: string;
};

export type Team = {
  id: string;
  event_id: string;
  name: string;
  /** 参加者があとから紐づけるため、未設定（null）を許す。 */
  github_repo: string | null;
  github_repo_managed?: boolean;
  score: number;
  commit_count: number;
  house_level: number;
  created_at: string;
};

export type TeamMember = {
  id: string;
  team_id: string;
  user_id: string;
};

/** ハッカソン1回分。参加コードはこのイベント全体で共通。 */
export type HackEvent = {
  id: string;
  name: string;
  join_code: string;
  /** 主催者へのレスポンスだけに含める署名付きメンター招待。DBには保存しない。 */
  mentor_invite_code?: string;
  /** 主催者本人へのレスポンスだけに含める署名付き運営招待。DBには保存しない。 */
  admin_invite_code?: string;
  /** 主催者へのレスポンスだけに含める署名付き審査員招待。DBには保存しない。 */
  judge_invite_code?: string;
  owner_github_username: string;
  /** 開催日時はUTCで保存し、画面側で利用者のタイムゾーンに表示する。 */
  starts_at: string | null;
  ends_at: string | null;
  /** 未設定なら既定の配点を使う。 */
  score_config?: Record<string, number> | null;
  /** 運営が設定したイベントロゴ（data URL）。未設定なら HackRadar ロゴを表示する。 */
  logo_data_url?: string | null;
  created_at: string;
};

export type TeamInvite = {
  id: string;
  code: string;
  team_id: string;
  invited_by: string;
  created_at: string;
};

export type AppSession = {
  role: UserRole;
  displayName: string;
  githubUsername?: string;
  eventId?: string;
  eventName?: string;
  teamId?: string;
  teamName?: string;
  inviteCode?: string;
  specialty?: string;
};

export type Activity = {
  id: string;
  team_id: string;
  type: ActivityType;
  message: string;
  score_delta: number;
  /** 操作した人のGitHubアカウント名。古い記録や取得できなかった場合は null。 */
  actor_login: string | null;
  actor_avatar_url: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

/** チーム内で誰がどれだけ動いたか。メンバー別の貢献表に使う。 */
export type ContributorView = {
  team_id: string;
  github_username: string;
  display_name: string;
  avatar_url: string | null;
  score: number;
  activity_count: number;
  commit_count: number;
  last_active_at: string;
};

export type HelpPost = {
  id: string;
  user_id: string;
  team_id: string;
  title: string;
  body: string;
  category: string;
  /** trueなら画面上の投稿者名を匿名にする。内部のuser_idは保持する。 */
  is_anonymous?: boolean;
  status: HelpStatus;
  created_at: string;
};

export type ChatMessage = {
  id: string;
  channel: ChatChannel;
  event_id: string;
  team_id: string | null;
  author_name: string;
  author_role: UserRole;
  body: string;
  created_at: string;
};

/** 個人DMの宛先として表示する、公開してよいプロフィール情報。 */
export type DirectMessageContact = {
  github_username: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  specialty: string | null;
};

/** 送信者・受信者のどちらか本人だけが取得できる個人メッセージ。 */
export type DirectMessage = {
  id: string;
  event_id: string;
  sender_login: string;
  recipient_login: string;
  sender_name: string;
  sender_role: UserRole;
  body: string;
  /** PostgreSQL Storage 内の非公開パス。ブラウザにはそのまま渡さない。 */
  attachment_path?: string | null;
  attachment_name?: string | null;
  attachment_mime_type?: string | null;
  attachment_size?: number | null;
  /** APIが当事者向けに発行する、期限付きの画像URL。 */
  attachment_url?: string | null;
  created_at: string;
};

/** 掲示板の回答。参加している人なら誰でも投稿できる。 */
export type HelpReply = {
  id: string;
  help_post_id: string;
  author_name: string;
  author_github: string | null;
  author_role: UserRole;
  body: string;
  is_accepted: boolean;
  created_at: string;
};

export type HelpPostView = Omit<HelpPost, "user_id"> & {
  author_name: string;
  author_github: string | null;
  team_name: string;
  replies: HelpReply[];
  /** 匿名投稿でも投稿者本人と運営だけにtrueを返し、本人IDは公開しない。 */
  can_accept: boolean;
};

/** チームに誰が入っているか。同じ部屋番号で複数人が参加するため一覧で見せる。 */
export type TeamMemberView = {
  team_id: string;
  github_username: string;
  display_name: string;
  avatar_url: string | null;
};

export type ActivityView = Activity & {
  team_name: string;
};

export type HackVerseState = {
  teams: Team[];
  activities: ActivityView[];
  helpPosts: HelpPostView[];
  members: TeamMemberView[];
  contributors: ContributorView[];
  messages: ChatMessage[];
  updatedAt: string;
};

/** イベントごとの配点。運営画面から編集する。 */
export type ScoreConfig = Record<ActivityType, number>;

export type TeamInviteView = TeamInvite & {
  team_name: string;
  github_repo: string | null;
};

export type DemoEventInput = {
  teamId?: string;
  type: ActivityType;
};
