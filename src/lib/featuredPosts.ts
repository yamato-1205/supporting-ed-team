import fs from "node:fs";
import path from "node:path";
import {
  mergeFeaturedPosts,
  parseSheetCsv,
  postsFromCache,
  snsSheetCsvUrl,
} from "./featuredPostSheet.mjs";

const CACHE_PATH = path.join(process.cwd(), "src", "data", "featured-posts.json");
const REPO = "yamato-1205/supporting-ed-team";
const CACHE_REPO_PATH = "src/data/featured-posts.json";

export type FeaturedPosts = {
  x: string;
  instagram: string;
};

function readEnv(name: string): string {
  return process.env[name]?.trim() || "";
}

function readCache(): FeaturedPosts {
  try {
    return postsFromCache(JSON.parse(fs.readFileSync(CACHE_PATH, "utf8")));
  } catch (error) {
    console.warn("[featuredPosts] 直近URLの読み込みに失敗したので初期値を使います:", error);
    return postsFromCache(null);
  }
}

function serialize(posts: FeaturedPosts): string {
  return `${JSON.stringify(
    {
      x: posts.x,
      instagram: posts.instagram,
      updatedAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`;
}

function writeCache(posts: FeaturedPosts): string {
  const body = serialize(posts);
  fs.writeFileSync(CACHE_PATH, body, "utf8");
  return body;
}

async function pushCache(body: string): Promise<void> {
  const token = readEnv("FEATURED_POSTS_GITHUB_TOKEN");
  const onCi = readEnv("CI") === "true" || readEnv("CF_PAGES") === "1";
  if (!token || !onCi) return;

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "sapochimu-hp",
    "Content-Type": "application/json",
  };
  const endpoint = `https://api.github.com/repos/${REPO}/contents/${CACHE_REPO_PATH}`;

  try {
    const current = await fetch(`${endpoint}?ref=main`, { headers });
    let sha: string | undefined;
    if (current.ok) {
      const meta = (await current.json()) as { sha?: string; content?: string };
      sha = meta.sha;
      const remote = Buffer.from(meta.content || "", "base64").toString("utf8");
      const remotePosts = postsFromCache(JSON.parse(remote));
      const nextPosts = postsFromCache(JSON.parse(body));
      if (remotePosts.x === nextPosts.x && remotePosts.instagram === nextPosts.instagram) {
        return;
      }
    } else if (current.status !== 404) {
      console.warn(
        "[featuredPosts] 直近URLの保存先を確認できませんでした:",
        current.status,
      );
      return;
    }

    const saved = await fetch(endpoint, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: "SNS掲載の投稿URLを更新",
        content: Buffer.from(body).toString("base64"),
        branch: "main",
        ...(sha ? { sha } : {}),
      }),
    });
    if (!saved.ok) {
      console.warn("[featuredPosts] 直近URLをGitHubへ保存できませんでした:", saved.status);
    }
  } catch (error) {
    console.warn("[featuredPosts] 直近URLをGitHubへ保存できませんでした:", error);
  }
}

async function fetchSheetCsv(): Promise<string> {
  const response = await fetch(snsSheetCsvUrl(), {
    headers: { "User-Agent": "sapochimu-hp" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`status ${response.status}`);
  }
  return response.text();
}

/**
 * シートの投稿URLを読む。読めない・投稿URLでない値は featured-posts.json の直近を使う。
 * 読めたURLが直近と違うときは、そのファイルを新しい直近として残す。
 */
export async function loadFeaturedPosts(): Promise<FeaturedPosts> {
  const previous = readCache();

  try {
    const parsed = parseSheetCsv(await fetchSheetCsv());
    if (!parsed.ok) {
      console.warn(
        `[featuredPosts] シートを読めなかったので直近のURLを使います（${parsed.reason}）`,
      );
      return previous;
    }

    const merged = mergeFeaturedPosts(previous, parsed);
    if (merged.warnings.length > 0) {
      console.warn(
        `[featuredPosts] ${merged.warnings.join("・")} のURLが投稿リンクではなかったので直近のままにします`,
      );
    }

    if (merged.x !== previous.x || merged.instagram !== previous.instagram) {
      try {
        const body = writeCache(merged);
        await pushCache(body);
      } catch (error) {
        console.warn("[featuredPosts] 直近URLのファイルを更新できませんでした:", error);
      }
    }

    return { x: merged.x, instagram: merged.instagram };
  } catch (error) {
    console.warn("[featuredPosts] シートを読めなかったので直近のURLを使います:", error);
    return previous;
  }
}
