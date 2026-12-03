export const SNS_SHEET_MARKER: string;
export const SNS_SHEET_ID: string;
export const SNS_SHEET_NAME: string;
export const SEED_POSTS: { x: string; instagram: string };

export function snsSheetCsvUrl(): string;
export function normalizeXPostUrl(input: unknown): string | null;
export function normalizeInstagramPostUrl(input: unknown): string | null;
export function parseCsv(text: string): string[][];
export function parseSheetCsv(
  text: string,
):
  | { ok: true; x: string; instagram: string }
  | { ok: false; reason: string };
export function postsFromCache(data: { x?: string; instagram?: string } | null): {
  x: string;
  instagram: string;
};
export function mergeFeaturedPosts(
  previous: { x: string; instagram: string },
  sheet: { x: string; instagram: string },
): { x: string; instagram: string; warnings: string[] };
