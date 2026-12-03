/** シート側と揃える。タブ名が違うと Google は別シートの CSV を返す。 */
export const SNS_SHEET_MARKER = "sapochimu-sns-posts";

export const SNS_SHEET_ID = "15XzrJ7OtwPMzCF9Uta7dcqPI9FIi7Tgfp1J8UXTkcJM";
export const SNS_SHEET_NAME = "SNS掲載";

/** ファイルが壊れているときだけ使う初期値。通常は featured-posts.json が直近。 */
export const SEED_POSTS = {
  x: "https://x.com/sapochimu/status/2065288911526740400",
  instagram: "https://www.instagram.com/p/DW0jLfegRoj/",
};

export function snsSheetCsvUrl() {
  return `https://docs.google.com/spreadsheets/d/${SNS_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(SNS_SHEET_NAME)}`;
}

export function normalizeXPostUrl(input) {
  const text = String(input || "").trim();
  const matched = text.match(
    /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:i\/status\/(\d+)|([A-Za-z0-9_]+)\/status\/(\d+))/i,
  );
  if (!matched) return null;
  if (matched[1]) return `https://x.com/i/status/${matched[1]}`;
  return `https://x.com/${matched[2]}/status/${matched[3]}`;
}

export function normalizeInstagramPostUrl(input) {
  const text = String(input || "").trim();
  const matched = text.match(
    /^https?:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]+)/i,
  );
  if (!matched) return null;
  return `https://www.instagram.com/${matched[1].toLowerCase()}/${matched[2]}/`;
}

export function parseCsv(text) {
  const source = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * @returns {{ ok: true, x: string, instagram: string } | { ok: false, reason: string }}
 */
export function parseSheetCsv(text) {
  const head = String(text || "").slice(0, 300);
  if (!text || /<!doctype html|<html/i.test(head)) {
    return { ok: false, reason: "CSVではない応答" };
  }
  const rows = parseCsv(text);
  const hasMarker = rows.some((cells) =>
    cells.some((cell) => cell.trim() === SNS_SHEET_MARKER),
  );
  if (!hasMarker) {
    return { ok: false, reason: "SNS掲載タブがない" };
  }
  const find = (label) => {
    const row = rows.find((cells) => (cells[0] || "").trim() === label);
    return row ? (row[1] || "").trim() : "";
  };
  return {
    ok: true,
    x: find("Xの投稿URL"),
    instagram: find("Instagramの投稿URL"),
  };
}

export function postsFromCache(data) {
  const x = normalizeXPostUrl(data && data.x) || SEED_POSTS.x;
  const instagram =
    normalizeInstagramPostUrl(data && data.instagram) || SEED_POSTS.instagram;
  return { x, instagram };
}

/**
 * 空欄・投稿URLでない値は直近を残す。読めた投稿URLだけ差し替える。
 */
export function mergeFeaturedPosts(previous, sheet) {
  const warnings = [];
  let x = previous.x;
  let instagram = previous.instagram;

  if (sheet.x) {
    const next = normalizeXPostUrl(sheet.x);
    if (next) x = next;
    else warnings.push("X");
  }
  if (sheet.instagram) {
    const next = normalizeInstagramPostUrl(sheet.instagram);
    if (next) instagram = next;
    else warnings.push("Instagram");
  }

  return { x, instagram, warnings };
}
