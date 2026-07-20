import { type NextRequest } from "next/server";

function stripHtml(text: string): string {
  return text
    .replace(/<\/?b>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/* ── Description parser ───────────────────────────────
   스니펫을 정리해 2~3문장 분량의 짧고 일관된 설명을 반환한다.
   ". " / "! " / "? " 기준으로 자르고, 없으면 100자 하드컷.
──────────────────────────────────────────────────────── */
function parseDescription(rawSnippet: string): string {
  const cleaned = stripHtml(rawSnippet).replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (cleaned.length <= 100) return cleaned;

  const window = cleaned.slice(0, 120);
  const cut = Math.max(
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
  );
  if (cut >= 50) return cleaned.slice(0, cut + 1).trimEnd();

  return cleaned.slice(0, 100).trimEnd() + "…";
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const type = request.nextUrl.searchParams.get("type") ?? "image";
  // context: 카테고리 키워드 (e.g. "영화") — 검색 정확도 향상용
  const context = request.nextUrl.searchParams.get("context") ?? "";

  if (!q) {
    return Response.json({ error: "Missing query" }, { status: 400 });
  }

  const clientId = process.env.NAVER_CLIENT_ID;
  const clientSecret = process.env.NAVER_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return Response.json({ error: "API keys not configured" }, { status: 500 });
  }

  const searchQuery = context ? `${q} ${context}` : q;

  const rawCount = parseInt(request.nextUrl.searchParams.get("count") ?? "");
  const displayCount = isNaN(rawCount) ? 4 : Math.min(Math.max(rawCount, 1), 10);

  const url =
    type === "image"
      ? `https://openapi.naver.com/v1/search/image?query=${encodeURIComponent(searchQuery)}&display=${displayCount}&sort=sim`
      : `https://openapi.naver.com/v1/search/webkr?query=${encodeURIComponent(searchQuery)}&display=1`;

  try {
    const res = await fetch(url, {
      headers: {
        "X-Naver-Client-Id": clientId,
        "X-Naver-Client-Secret": clientSecret,
      },
    });

    if (!res.ok) {
      console.error(
        `[naver-search] FAIL type=${type} query="${searchQuery}" status=${res.status}`
      );
      return Response.json(
        { error: `Naver API error: ${res.status}` },
        { status: res.status }
      );
    }

    const data = await res.json();

    if (type === "image") {
      const images: string[] = (data.items ?? [])
        .sort((a: { sizewidth?: string; sizeheight?: string }, b: { sizewidth?: string; sizeheight?: string }) => {
          const aPixels = Number(a.sizewidth ?? 0) * Number(a.sizeheight ?? 0);
          const bPixels = Number(b.sizewidth ?? 0) * Number(b.sizeheight ?? 0);
          return bPixels - aPixels;
        })
        .map(
          (item: { thumbnail?: string; link?: string }) =>
            item.thumbnail || item.link
        )
        .filter(Boolean);
      return Response.json({ images });
    } else {
      const item = data.items?.[0];
      const description = item ? parseDescription(item.description ?? "") : "";
      return Response.json({ description });
    }
  } catch {
    return Response.json({ error: "Network error" }, { status: 500 });
  }
}
