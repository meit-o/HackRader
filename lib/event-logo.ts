/**
 * イベントロゴ（data URL）の検証。
 *
 * 保存形式は PNG / WebP の data URL のみ。クライアント側の変換結果は
 * 信頼せず、サーバー側で MIME・実バイト列・寸法を必ず確認する。
 * SVG はスクリプト混入の余地があるため受け付けない。
 */

export const MAX_LOGO_BYTES = 256 * 1024;
export const MAX_LOGO_DIMENSION = 512;
/** data URL 全体の上限（Base64 は元データの約 4/3 倍＋ヘッダー分）。 */
export const MAX_LOGO_DATA_URL_LENGTH = Math.ceil(MAX_LOGO_BYTES * 1.4) + 64;

export type LogoValidation =
  | { ok: true; dataUrl: string }
  | { ok: false; error: string; status: 400 | 413 | 415 };

const DATA_URL_PATTERN = /^data:(image\/png|image\/webp);base64,([A-Za-z0-9+/]+={0,2})$/;

function readWebpDimensions(bytes: Buffer): { width: number; height: number } | "animated" | null {
  // WebP: "RIFF" <size> "WEBP" の後にチャンクが続く。
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    if (bytes.length < 30) return null;
    const flags = bytes[20];
    if (flags & 0x02) return "animated"; // アニメーションフラグ
    const width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
    const height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1;
    return { width, height };
  }
  if (chunk === "VP8L") {
    if (bytes.length < 25 || bytes[20] !== 0x2f) return null;
    const b0 = bytes[21];
    const b1 = bytes[22];
    const b2 = bytes[23];
    const b3 = bytes[24];
    const width = (((b1 & 0x3f) << 8) | b0) + 1;
    const height = (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) + 1;
    return { width, height };
  }
  if (chunk === "VP8 ") {
    if (bytes.length < 30) return null;
    // フレームタグ3バイトの後にスケール開始コード 9d 01 2a が来る。
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
    const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
    return { width, height };
  }
  return null;
}

function readPngDimensions(bytes: Buffer): { width: number; height: number } | null {
  // PNG: シグネチャ8バイト＋IHDR。幅・高さは 16 / 20 バイト目から BE uint32。
  if (bytes.length < 24) return null;
  if (bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** ロゴの data URL を検証し、保存可能な形ならそのまま返す。 */
export function validateLogoDataUrl(input: unknown): LogoValidation {
  if (typeof input !== "string" || input.length === 0) {
    return { ok: false, error: "ロゴ画像のデータがありません。", status: 400 };
  }
  if (input.length > MAX_LOGO_DATA_URL_LENGTH) {
    return { ok: false, error: "ロゴ画像が大きすぎます。", status: 413 };
  }

  const match = DATA_URL_PATTERN.exec(input);
  if (!match) {
    return {
      ok: false,
      error: "ロゴは PNG または WebP 形式で指定してください。",
      status: 415
    };
  }
  const [, mediaType, base64] = match;
  if (base64.length % 4 !== 0) {
    return { ok: false, error: "ロゴ画像のデータが壊れています。", status: 400 };
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.toString("base64") !== base64) {
    return { ok: false, error: "ロゴ画像のデータが壊れています。", status: 400 };
  }
  if (bytes.length > MAX_LOGO_BYTES) {
    return { ok: false, error: "ロゴ画像が大きすぎます。", status: 413 };
  }

  let dimensions: { width: number; height: number } | "animated" | null;
  if (mediaType === "image/png") {
    const isPng =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    if (!isPng) {
      return { ok: false, error: "画像の形式が宣言と一致しません。", status: 400 };
    }
    dimensions = readPngDimensions(bytes);
  } else {
    const isWebp =
      bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP";
    if (!isWebp) {
      return { ok: false, error: "画像の形式が宣言と一致しません。", status: 400 };
    }
    dimensions = readWebpDimensions(bytes);
  }

  if (dimensions === "animated") {
    return { ok: false, error: "アニメーション画像はロゴに使えません。", status: 400 };
  }
  if (!dimensions || dimensions.width < 1 || dimensions.height < 1) {
    return { ok: false, error: "ロゴ画像を読み取れませんでした。", status: 400 };
  }
  if (dimensions.width > MAX_LOGO_DIMENSION || dimensions.height > MAX_LOGO_DIMENSION) {
    return {
      ok: false,
      error: `ロゴ画像は一辺 ${MAX_LOGO_DIMENSION}px 以下にしてください。`,
      status: 400
    };
  }

  return { ok: true, dataUrl: input };
}
