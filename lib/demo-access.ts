import { isDemoModeEnabled } from "@/lib/env";
import { isGitHubAuthConfigured } from "@/lib/github-auth";

/**
 * ログイン無しで操作を通してよいのは、OAuth未設定かつデモモードが有効なローカル環境だけ。
 *
 * 以前は各APIが「OAuth未設定なら素通し」と個別に判定しており、本番での安全性は
 * proxy.ts が先に503を返すことだけに頼っていた。ここで条件を一つにまとめ、
 * proxy を通らない経路ができてもAPI側で必ず認証を要求する。
 */
export function isOpenDemo(): boolean {
  return !isGitHubAuthConfigured() && isDemoModeEnabled();
}
