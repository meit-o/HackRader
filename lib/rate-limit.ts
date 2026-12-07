import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { NextResponse } from "next/server";

/**
 * 招待コードの総当たりを止めるための失敗回数制限。
 *
 * 成功した参加は数えない。会場の全員が同じIPから一斉に参加しても止まらないようにするため。
 * Upstash Redis があればインスタンス間で共有し、無ければプロセス内のMapで数える。
 */
type Bucket = { count: number; resetAt: number };

const WINDOW_SECONDS = 10 * 60;
const MAX_FAILURES_PER_ADDRESS = 30;
const MAX_FAILURES_PER_ACCOUNT = 10;
const MAX_TRACKED_KEYS = 10_000;

const memoryBuckets = new Map<string, Bucket>();

function redis(): Redis | null {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  try {
    return Redis.fromEnv();
  } catch {
    return null;
  }
}

function hashed(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

function memoryBucket(key: string, now: number): Bucket | undefined {
  const bucket = memoryBuckets.get(key);
  if (bucket && bucket.resetAt <= now) {
    memoryBuckets.delete(key);
    return undefined;
  }
  return bucket;
}

function pruneMemory(now: number) {
  if (memoryBuckets.size < MAX_TRACKED_KEYS) return;
  for (const [key, bucket] of memoryBuckets) {
    if (bucket.resetAt <= now) memoryBuckets.delete(key);
  }
  // 期限切れを消しても溢れるなら、古い順に落として上限を守る。
  for (const key of memoryBuckets.keys()) {
    if (memoryBuckets.size < MAX_TRACKED_KEYS) break;
    memoryBuckets.delete(key);
  }
}

async function readCount(key: string): Promise<{ count: number; retryAfter: number }> {
  const client = redis();
  if (client) {
    try {
      const [count, ttl] = await Promise.all([client.get<number>(key), client.ttl(key)]);
      return { count: Number(count ?? 0), retryAfter: ttl > 0 ? ttl : WINDOW_SECONDS };
    } catch (error) {
      console.error("[rate-limit] Redis read failed; using in-process counters.", error);
    }
  }
  const now = Date.now();
  const bucket = memoryBucket(key, now);
  return bucket
    ? { count: bucket.count, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) }
    : { count: 0, retryAfter: WINDOW_SECONDS };
}

async function increment(key: string): Promise<void> {
  const client = redis();
  if (client) {
    try {
      const count = await client.incr(key);
      if (count === 1) await client.expire(key, WINDOW_SECONDS);
      return;
    } catch (error) {
      console.error("[rate-limit] Redis write failed; using in-process counters.", error);
    }
  }
  const now = Date.now();
  const bucket = memoryBucket(key, now);
  if (bucket) {
    bucket.count += 1;
    return;
  }
  pruneMemory(now);
  memoryBuckets.set(key, { count: 1, resetAt: now + WINDOW_SECONDS * 1000 });
}

/** 接続元のアドレス。分からなければ null（アドレス単位の制限は掛けない）。 */
export function clientAddress(request: Request): string | null {
  const fromPlatform = ipAddress(request);
  if (fromPlatform) return fromPlatform;
  // 手前のプロキシが付け足す末尾の値だけを使う。先頭はクライアントが自由に書ける。
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  return forwarded || null;
}

export type AttemptGuard = {
  /** 制限中ならその応答。通してよければ null。 */
  blocked: NextResponse | null;
  /** コードが違ったときに呼ぶ。 */
  recordFailure: () => Promise<void>;
};

/**
 * 招待コードを受け取るAPIの入口で呼ぶ。
 * `scope` はAPIごとに分け、`account` はログイン中の利用者を識別できる値を渡す。
 */
export async function guardCodeAttempts(input: {
  request: Request;
  scope: string;
  account?: string | null;
}): Promise<AttemptGuard> {
  const address = clientAddress(input.request);
  const keys: Array<{ key: string; limit: number }> = [];
  if (address) {
    keys.push({
      key: `hackradar:attempts:${input.scope}:ip:${hashed(address)}`,
      limit: MAX_FAILURES_PER_ADDRESS
    });
  }
  if (input.account) {
    keys.push({
      key: `hackradar:attempts:${input.scope}:account:${hashed(input.account.toLowerCase())}`,
      limit: MAX_FAILURES_PER_ACCOUNT
    });
  }

  let retryAfter = 0;
  for (const { key, limit } of keys) {
    const state = await readCount(key);
    if (state.count >= limit) retryAfter = Math.max(retryAfter, state.retryAfter);
  }

  return {
    blocked: retryAfter
      ? NextResponse.json(
          { error: "試行回数が多すぎます。しばらく待ってからもう一度お試しください。" },
          { status: 429, headers: { "retry-after": String(retryAfter) } }
        )
      : null,
    recordFailure: async () => {
      await Promise.all(keys.map(({ key }) => increment(key)));
    }
  };
}

/** テスト用。プロセス内のカウンターを空にする。 */
export function resetRateLimitsForTests() {
  memoryBuckets.clear();
}
