import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/database", () => ({ isDatabaseConfigured: () => false }));
import { validateLogoDataUrl } from "@/lib/event-logo";
import { createEvent, getEvent, saveEvent, updateEventLogo } from "@/lib/store";

// 1x1 の透明 PNG。
const PNG_1X1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

// 1x1 の WebP（lossy / VP8）。
const WEBP_1X1 =
  "data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=";

/** IHDR の寸法だけを指定した PNG ヘッダーを作る（中身の完全性は検証対象外）。 */
function pngWithSize(width: number, height: number): string {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

/** VP8X ヘッダーだけの WebP を作る。 */
function webpVp8x(width: number, height: number, animated = false): string {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "ascii");
  bytes.writeUInt32LE(22, 4);
  bytes.write("WEBP", 8, "ascii");
  bytes.write("VP8X", 12, "ascii");
  bytes.writeUInt32LE(10, 16);
  bytes[20] = animated ? 0x02 : 0x00;
  const w = width - 1;
  const h = height - 1;
  bytes[24] = w & 0xff;
  bytes[25] = (w >> 8) & 0xff;
  bytes[26] = (w >> 16) & 0xff;
  bytes[27] = h & 0xff;
  bytes[28] = (h >> 8) & 0xff;
  bytes[29] = (h >> 16) & 0xff;
  return `data:image/webp;base64,${bytes.toString("base64")}`;
}

describe("validateLogoDataUrl", () => {
  it("accepts a small PNG", () => {
    expect(validateLogoDataUrl(PNG_1X1)).toEqual({ ok: true, dataUrl: PNG_1X1 });
  });

  it("accepts a small WebP", () => {
    expect(validateLogoDataUrl(WEBP_1X1).ok).toBe(true);
    expect(validateLogoDataUrl(webpVp8x(320, 80)).ok).toBe(true);
  });

  it("rejects SVG and other media types", () => {
    const svg = `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`;
    const result = validateLogoDataUrl(svg);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(415);
  });

  it("rejects a payload whose bytes do not match the declared type", () => {
    const fake = `data:image/webp;base64,${PNG_1X1.split(",")[1]}`;
    const result = validateLogoDataUrl(fake);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });

  it("rejects images larger than 512px on a side", () => {
    expect(validateLogoDataUrl(pngWithSize(1024, 40)).ok).toBe(false);
    expect(validateLogoDataUrl(webpVp8x(40, 513)).ok).toBe(false);
    expect(validateLogoDataUrl(pngWithSize(512, 512)).ok).toBe(true);
  });

  it("rejects animated WebP", () => {
    expect(validateLogoDataUrl(webpVp8x(100, 100, true)).ok).toBe(false);
  });

  it("rejects broken base64 and non-strings", () => {
    expect(validateLogoDataUrl("data:image/png;base64,AAA").ok).toBe(false);
    expect(validateLogoDataUrl("").ok).toBe(false);
    expect(validateLogoDataUrl(null).ok).toBe(false);
    expect(validateLogoDataUrl(42).ok).toBe(false);
  });
});

describe("postgres store column registry", () => {
  it("includes logo_data_url in the events select columns", () => {
    // select("*") はこの一覧に展開される。一覧に無いカラムは読み取りで
    // 静かに落ちるため、events に logo_data_url が含まれることを固定する。
    const source = readFileSync(join(process.cwd(), "lib/postgres-store.ts"), "utf8");
    const eventsColumns = /events:\[([^\]]*)\]/.exec(source)?.[1] ?? "";
    expect(eventsColumns).toContain('"logo_data_url"');
  });
});

describe("updateEventLogo", () => {
  beforeEach(() => {
    globalThis.hackVerseMemoryStore = undefined;
    globalThis.hackVerseMemoryStoreVersion = undefined;
  });

  it("sets, preserves and clears the event logo", async () => {
    const event = await createEvent({ name: "Logo Event", ownerGithubUsername: "owner" });
    expect((await getEvent(event.id))?.logo_data_url ?? null).toBeNull();

    const updated = await updateEventLogo(event.id, PNG_1X1);
    expect(updated.logo_data_url).toBe(PNG_1X1);
    expect((await getEvent(event.id))?.logo_data_url).toBe(PNG_1X1);

    // イベント名の再保存でロゴが消えないこと。
    await saveEvent({ name: "Renamed", eventId: event.id });
    expect((await getEvent(event.id))?.logo_data_url).toBe(PNG_1X1);

    await updateEventLogo(event.id, null);
    expect((await getEvent(event.id))?.logo_data_url ?? null).toBeNull();
  });
});
