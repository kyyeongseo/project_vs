"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

/* ── Types ─────────────────────────────────────────── */
interface EntryDraft {
  id: string;
  title: string;
  imageUrl: string | null;
  imageOptions: string[];
  description: string;
  isBye: boolean;
  loadStatus: "loading" | "done" | "error";
}

type Step = "paste" | "review";
type ConfirmStatus = "idle" | "saving" | "error";

const BRACKET_SIZES = [8, 16, 32, 64] as const;
type BracketSize = (typeof BRACKET_SIZES)[number];

/* ── Helpers ────────────────────────────────────────── */
let _seq = 0;
const genId = () => `d${++_seq}`;

const CATEGORY_KEYWORDS = [
  "영화", "애니메이션", "애니", "드라마", "만화책", "만화", "웹툰",
  "소설", "웹소설", "게임", "음악", "앨범", "뮤지컬", "공연", "책",
];

function extractCategoryKeyword(eventTitle: string): string {
  for (const kw of CATEGORY_KEYWORDS) {
    if (eventTitle.includes(kw)) return kw;
  }
  return "";
}

function makeHttpError(status: number): Error {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

async function fetchImages(query: string, context: string): Promise<string[]> {
  const params = new URLSearchParams({ type: "image", q: query });
  if (context) params.set("context", context);
  const res = await fetch(`/api/naver-search?${params}`);
  if (!res.ok) throw makeHttpError(res.status);
  const data = await res.json();
  return (data.images as string[]) ?? [];
}


function getStatus(reason: unknown): number {
  return (reason as Error & { status?: number })?.status ?? 0;
}

/* ── Shared style ────────────────────────────────────── */
const cardStyle: React.CSSProperties = {
  backgroundColor: "#2E2622",
  border: "4px solid #C6C2B5",
  borderRadius: "16px",
  overflow: "hidden",
};

/* ── Page ────────────────────────────────────────────── */
export default function EntriesPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  /* Event data from Supabase */
  const [bracketSize, setBracketSize] = useState<BracketSize>(16);
  const [participants, setParticipants] = useState(4);
  const [eventTitle, setEventTitle] = useState("이벤트");
  const [eventLoading, setEventLoading] = useState(true);

  useEffect(() => {
    async function init() {
      const [{ data: event }, { data: existing }] = await Promise.all([
        supabase
          .from("events")
          .select("title, bracket_size, participant_count")
          .eq("id", Number(id))
          .single(),
        supabase
          .from("entries")
          .select("title, description, image_url")
          .eq("event_id", Number(id))
          .order("id", { ascending: true }),
      ]);

      if (event) {
        setBracketSize(event.bracket_size as BracketSize);
        setParticipants(event.participant_count);
        setEventTitle(event.title);
      }

      if (existing && existing.length > 0) {
        setEntries(
          existing.map((e) => ({
            id: genId(),
            title: e.title,
            imageUrl: e.image_url,
            imageOptions: e.image_url ? [e.image_url] : [],
            description: e.description ?? "",
            isBye: e.title === "부전승" && !e.image_url,
            loadStatus: "done" as const,
          }))
        );
        setStep("review");
      }

      setEventLoading(false);
    }
    init();
  }, [id]);

  const requiredEntries = bracketSize;

  /* Step */
  const [step, setStep] = useState<Step>("paste");

  /* Step 1 */
  const [pasteText, setPasteText] = useState("");

  /* Step 2 */
  const [entries, setEntries] = useState<EntryDraft[]>([]);
  const [confirmStatus, setConfirmStatus] = useState<ConfirmStatus>("idle");

  /* Body background */
  useEffect(() => {
    const s = document.body.style;
    s.backgroundColor = "#F0EFE6";
    s.backgroundImage =
      "radial-gradient(circle, #CBCABB 0.4px, transparent 0.4px)";
    s.backgroundSize = "4px 4px";
    return () => {
      s.backgroundColor = "";
      s.backgroundImage = "";
      s.backgroundSize = "";
    };
  }, []);

  /* Parse textarea lines */
  const parsedTitles = pasteText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  /* ── Transition to review step ── */
  function goToReview() {
    if (parsedTitles.length === 0) return;
    const drafts: EntryDraft[] = parsedTitles.map((t) => ({
      id: genId(),
      title: t,
      imageUrl: null,
      imageOptions: [],
      description: "",
      isBye: false,
      loadStatus: "loading",
    }));
    setEntries(drafts);
    setStep("review");

    const context = extractCategoryKeyword(eventTitle);
    const BATCH_SIZE = 3;
    const BATCH_DELAY = 280; // ms between batches

    void (async () => {
      for (let start = 0; start < parsedTitles.length; start += BATCH_SIZE) {
        const slice = parsedTitles.slice(start, start + BATCH_SIZE);
        await Promise.allSettled(
          slice.map((title, i) => loadEntry(start + i, title, context))
        );
        if (start + BATCH_SIZE < parsedTitles.length) {
          await new Promise((r) => setTimeout(r, BATCH_DELAY));
        }
      }
    })();
  }

  /* ── Load image for one entry (with retry) ── */
  async function loadEntry(idx: number, title: string, context: string, attempt = 0) {
    const MAX_ATTEMPTS = 3;
    const RETRY_DELAY = 700;

    const imgResult = await fetchImages(title, context).then(
      (v) => ({ status: "fulfilled" as const, value: v }),
      (r) => ({ status: "rejected" as const, reason: r }),
    );

    const images = imgResult.status === "fulfilled" ? imgResult.value : [];

    if (imgResult.status === "rejected" && attempt < MAX_ATTEMPTS - 1) {
      const status = getStatus(imgResult.reason);
      console.warn(
        `[entries] "${title}" 이미지 검색 실패 (HTTP ${status || "?"}) — 재시도 ${attempt + 1}/${MAX_ATTEMPTS - 1}`
      );
      await new Promise((r) => setTimeout(r, RETRY_DELAY));
      return loadEntry(idx, title, context, attempt + 1);
    }

    setEntries((prev) => {
      const next = [...prev];
      if (!next[idx]) return prev;
      next[idx] = {
        ...next[idx],
        imageUrl: images[0] ?? null,
        imageOptions: images,
        loadStatus: images.length === 0 ? "error" : "done",
      };
      return next;
    });
  }

  /* ── Re-search one entry ── */
  async function reloadEntry(idx: number) {
    const title = entries[idx]?.title;
    if (!title) return;
    setEntries((prev) => {
      const next = [...prev];
      next[idx] = {
        ...next[idx],
        loadStatus: "loading",
        imageUrl: null,
        imageOptions: [],
      };
      return next;
    });
    const context = extractCategoryKeyword(eventTitle);
    await loadEntry(idx, title, context);
  }

  /* ── Update one entry field ── */
  function updateEntry(idx: number, patch: Partial<EntryDraft>) {
    setEntries((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  }

  /* ── Remove one entry ── */
  function removeEntry(idx: number) {
    setEntries((prev) => prev.filter((_, i) => i !== idx));
  }

  /* ── Add bye slots ── */
  function addByeSlots() {
    const need = requiredEntries - entries.length;
    if (need <= 0) return;
    const byes: EntryDraft[] = Array.from({ length: need }, () => ({
      id: genId(),
      title: "부전승",
      imageUrl: null,
      imageOptions: [],
      description: "",
      isBye: true,
      loadStatus: "done" as const,
    }));
    setEntries((prev) => [...prev, ...byes]);
  }

  /* ── Trim excess entries ── */
  function trimToRequired() {
    setEntries((prev) => prev.slice(0, requiredEntries));
  }

  /* ── Upload image to Supabase Storage ── */
  async function uploadImage(file: File): Promise<string | null> {
    const ext = file.name.split(".").pop() ?? "jpg";
    const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabase.storage
      .from("entry-images")
      .upload(path, file, { contentType: file.type });
    if (error) {
      console.error("[upload]", error.message);
      return null;
    }
    const { data } = supabase.storage.from("entry-images").getPublicUrl(path);
    return data.publicUrl;
  }

  /* ── Confirm ── */
  async function handleConfirm() {
    if (entries.length !== requiredEntries) return;
    setConfirmStatus("saving");
    try {
      // shuffle helpers
      function shuffle<T>(arr: T[]): T[] {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
      }

      // 1. Shuffle entry order for pairing
      const shuffledIndices = shuffle(entries.map((_, i) => i));
      const orderedEntries = shuffledIndices.map((i) => entries[i]);

      function logErr(step: string, err: unknown) {
        const e = err as Record<string, unknown>;
        console.error(`[confirm:${step}]`, {
          message: e?.message,
          code: e?.code,
          details: e?.details,
          hint: e?.hint,
          raw: JSON.stringify(err, Object.getOwnPropertyNames(err as object)),
        });
      }

      // 2. Insert entries to DB
      const { data: dbEntries, error: entryErr } = await supabase
        .from("entries")
        .insert(
          orderedEntries.map((e) => ({
            event_id: Number(id),
            title: e.isBye ? "부전승" : e.title,
            description: e.isBye ? null : e.description || null,
            image_url: e.isBye ? null : e.imageUrl,
          }))
        )
        .select("id");
      if (entryErr) {
        logErr("entries_insert", entryErr);
        throw entryErr;
      }

      // 3. Create round-1 matches
      const matchInserts = [];
      for (let i = 0; i < dbEntries.length; i += 2) {
        const left = orderedEntries[i];
        const right = orderedEntries[i + 1];
        const leftId = dbEntries[i].id;
        const rightId = dbEntries[i + 1]?.id ?? null;
        let winnerId: number | null = null;
        if (left.isBye && rightId) winnerId = rightId;
        if (right?.isBye) winnerId = leftId;
        matchInserts.push({
          event_id: Number(id),
          round: 1,
          entry1_id: leftId,
          entry2_id: rightId,
          winner_id: winnerId,
        });
      }
      const { error: matchErr } = await supabase.from("matches").insert(matchInserts);
      if (matchErr) {
        logErr("matches_insert", matchErr);
        throw matchErr;
      }

      // 4. Update event status to live
      const { error: evtErr } = await supabase
        .from("events")
        .update({ status: "live" })
        .eq("id", Number(id));
      if (evtErr) {
        logErr("events_update", evtErr);
        throw evtErr;
      }

      router.push(`/events/${id}/live`);
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err)) {
        // 위 단계에서 이미 logErr로 찍히지 않은 예외만 여기서 출력
        console.error("[confirm:unexpected]", JSON.stringify(err, Object.getOwnPropertyNames(err as object)));
      }
      setConfirmStatus("error");
    }
  }

  /* Derived counts */
  const countDiff = entries.length - requiredEntries;
  const anyLoading = entries.some((e) => e.loadStatus === "loading");

  /* Suggest bracket upgrade when too many entries */
  const suggestedUpgrade: BracketSize | null =
    ([...BRACKET_SIZES] as BracketSize[]).find(
      (b) => b >= entries.length && b > bracketSize
    ) ?? null;

  /* ═══════════════════════════════════════════════════
     Loading state
  ═══════════════════════════════════════════════════ */
  if (eventLoading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="font-hanna text-[#2E2622]">불러오는 중…</p>
      </main>
    );
  }

  /* ═══════════════════════════════════════════════════
     STEP 1 — paste
  ═══════════════════════════════════════════════════ */
  if (step === "paste") {
    return (
      <main className="min-h-screen px-4 pt-10 pb-48 md:px-8 md:pt-12 md:pb-56 lg:px-16 lg:pt-14 lg:pb-64">
        <div className="max-w-lg mx-auto">
          {/* Back */}
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-hanna text-sm px-4 py-2.5 min-h-[44px] mb-8 text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] active:text-[#2E2622] transition-colors"
            style={{ borderRadius: "10px" }}
          >
            ← 대시보드로 돌아가기
          </Link>

          {/* Title */}
          <div className="mb-8">
            <h1
              className="font-kkuburim text-[#15110D] text-4xl md:text-5xl leading-tight"
              style={{ transform: "rotate(-1.5deg)", display: "inline-block" }}
            >
              작품 목록 입력
            </h1>
          </div>

          {/* Card */}
          <div
            className="p-6 md:p-8"
            style={{
              backgroundColor: "#2E2622",
              border: "4px solid #C6C2B5",
              borderRadius: "22px",
            }}
          >
            {/* Event meta badges */}
            <div className="flex flex-wrap gap-2 mb-6">
              <span className="font-hanna text-xs px-3 py-1.5 rounded-full bg-[#E8622C] text-white">
                {eventTitle}
              </span>
              <span className="font-hanna text-xs px-3 py-1.5 rounded-full border border-[#C6C2B5] text-[#83816F]">
                {bracketSize}강
              </span>
              <span className="font-hanna text-xs px-3 py-1.5 rounded-full border border-[#4A3A34] text-[#83816F]">
                {participants}명
              </span>
            </div>

            {/* Required count notice */}
            <div
              className="mb-6 px-4 py-3"
              style={{
                backgroundColor: "#1C1714",
                borderRadius: "10px",
                border: "1.5px solid #4A3A34",
              }}
            >
              <p className="font-hanna text-[#F4ECDD] text-sm">
                총{" "}
                <span className="text-[#E8622C] font-bold">
                  {requiredEntries}작품
                </span>
                이 필요해요.
              </p>
              <p className="font-hanna text-[#83816F] text-xs mt-1">
                한 줄에 작품명 하나씩 입력하거나 붙여넣기 해주세요.
              </p>
            </div>

            {/* Textarea */}
            <div className="mb-3">
              <label className="block font-hanna text-[#F4ECDD] text-sm mb-2">
                작품 목록
              </label>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"이상한 나라의 앨리스\n인사이드 아웃\n코코\n..."}
                rows={9}
                className="w-full font-hanna text-[#F4ECDD] placeholder:text-[#5A4A44] text-sm px-4 py-3 outline-none focus:border-[#C6C2B5] resize-y"
                style={{
                  backgroundColor: "#241E1B",
                  borderRadius: "10px",
                  border: "1.5px solid #4A3A34",
                }}
              />
            </div>

            {/* Live count */}
            <div className="flex items-center justify-between mb-6">
              <span className="font-hanna text-xs text-[#83816F]">
                {parsedTitles.length > 0
                  ? `${parsedTitles.length}작품 입력됨`
                  : "아직 작품이 없어요"}
              </span>
              <span
                className="font-hanna text-xs"
                style={{
                  color:
                    parsedTitles.length === requiredEntries
                      ? "#E8622C"
                      : parsedTitles.length > requiredEntries
                      ? "#E24B4A"
                      : "#83816F",
                }}
              >
                목표 {requiredEntries}작품
              </span>
            </div>

            <div className="border-t border-[#4A3A34] mb-6" />

            {/* Actions */}
            <div className="flex gap-3">
              <Link
                href="/"
                className="font-hanna text-sm px-5 py-3 min-h-[52px] flex items-center justify-center text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] transition-colors"
                style={{ borderRadius: "10px" }}
              >
                ← 돌아가기
              </Link>
              <button
                onClick={goToReview}
                disabled={parsedTitles.length === 0}
                className="flex-1 font-hanna text-sm py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-30"
                style={{ backgroundColor: "#E8622C", borderRadius: "10px" }}
              >
                검토하기 →
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  /* ═══════════════════════════════════════════════════
     STEP 2 — review
  ═══════════════════════════════════════════════════ */
  return (
    <main className="min-h-screen px-4 pt-10 pb-48 md:px-8 md:pt-12 md:pb-56 lg:px-16 lg:pt-14 lg:pb-64">
      <div className="max-w-5xl mx-auto">
        {/* Back to step 1 */}
        <button
          onClick={() => setStep("paste")}
          className="inline-flex items-center gap-2 font-hanna text-sm px-4 py-2.5 min-h-[44px] mb-8 text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] active:text-[#2E2622] transition-colors"
          style={{ borderRadius: "10px" }}
        >
          ← 다시 입력하기
        </button>

        {/* Title + count */}
        <div className="mb-8 flex items-end justify-between flex-wrap gap-4">
          <h1
            className="font-kkuburim text-[#15110D] text-4xl md:text-5xl leading-tight"
            style={{ transform: "rotate(-1.5deg)", display: "inline-block" }}
          >
            후보 검토
          </h1>
          <p className="font-hanna text-sm text-[#83816F]">
            {anyLoading ? (
              "검색 중…"
            ) : (
              <>
                <span
                  style={{
                    color: countDiff === 0 ? "#E8622C" : "#E24B4A",
                  }}
                >
                  {entries.length}
                </span>
                &nbsp;/ {requiredEntries}작품
              </>
            )}
          </p>
        </div>

        {/* ── Count mismatch warning ── */}
        {!anyLoading && countDiff !== 0 && (
          <div
            className="mb-8 p-5"
            style={{
              backgroundColor: "#2E2622",
              border: `4px solid ${countDiff < 0 ? "#C6C2B5" : "#E24B4A"}`,
              borderRadius: "16px",
            }}
          >
            {countDiff < 0 ? (
              /* Too few */
              <div className="flex items-center justify-between flex-wrap gap-3">
                <p className="font-hanna text-[#F4ECDD] text-sm">
                  작품이{" "}
                  <span className="text-[#E8622C]">
                    {Math.abs(countDiff)}개
                  </span>{" "}
                  부족해요.
                  <span className="text-[#83816F] text-xs ml-2">
                    부전승을 추가하거나 작품을 더 가져오세요.
                  </span>
                </p>
                <button
                  onClick={addByeSlots}
                  className="shrink-0 font-hanna text-sm px-4 py-2 min-h-[40px] text-[#2E2622] bg-[#C6C2B5] hover:bg-[#D6D2C5] active:bg-[#B6B2A5] transition-colors"
                  style={{ borderRadius: "8px" }}
                >
                  부전승 {Math.abs(countDiff)}개 추가
                </button>
              </div>
            ) : (
              /* Too many */
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <p className="font-hanna text-[#F4ECDD] text-sm mb-1">
                    작품이{" "}
                    <span className="text-[#E24B4A]">{countDiff}개</span>{" "}
                    초과예요.
                  </p>
                  {suggestedUpgrade && (
                    <p className="font-hanna text-[#83816F] text-xs">
                      이벤트 설정에서{" "}
                      <span className="text-[#C6C2B5]">
                        {suggestedUpgrade}강
                      </span>
                      으로 변경하면 모두 포함돼요.
                    </p>
                  )}
                </div>
                <button
                  onClick={trimToRequired}
                  className="shrink-0 font-hanna text-sm px-4 py-2 min-h-[40px] text-white transition-colors hover:opacity-90"
                  style={{ backgroundColor: "#E24B4A", borderRadius: "8px" }}
                >
                  뒤에서 {countDiff}개 제외
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Entry grid ── */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mb-10">
          {entries.map((entry, idx) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              onReload={() => reloadEntry(idx)}
              onUpdate={(patch) => updateEntry(idx, patch)}
              onRemove={() => removeEntry(idx)}
              onFileUpload={uploadImage}
            />
          ))}
        </div>

        {/* ── Bottom actions ── */}
        <div className="space-y-3">
          {confirmStatus === "error" && (
            <p className="font-hanna text-sm text-center text-[#E24B4A]">
              저장 중 오류가 발생했어요. 다시 시도해주세요.
            </p>
          )}
          <div className="flex gap-3 justify-end">
            <button
              onClick={() => setStep("paste")}
              className="font-hanna text-sm px-5 py-3 min-h-[52px] text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] transition-colors"
              style={{ borderRadius: "10px" }}
            >
              ← 다시 입력하기
            </button>
            <button
              onClick={handleConfirm}
              disabled={
                anyLoading || countDiff !== 0 || confirmStatus === "saving"
              }
              className="font-hanna text-sm px-8 py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-30"
              style={{ backgroundColor: "#E8622C", borderRadius: "10px" }}
            >
              {confirmStatus === "saving" ? "저장 중…" : "확정하기 →"}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

/* ── EntryCard ────────────────────────────────────── */
function EntryCard({
  entry,
  onReload,
  onUpdate,
  onRemove,
  onFileUpload,
}: {
  entry: EntryDraft;
  onReload: () => void;
  onUpdate: (patch: Partial<EntryDraft>) => void;
  onRemove: () => void;
  onFileUpload: (file: File) => Promise<string | null>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  // textarea 자동 높이 — description이 바뀔 때마다 scrollHeight에 맞춤
  useEffect(() => {
    const el = descRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [entry.description]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await onFileUpload(file);
    if (url) onUpdate({ imageUrl: url });
    e.target.value = "";
  }

  /* Loading skeleton */
  if (entry.loadStatus === "loading") {
    return (
      <div
        className="animate-pulse"
        style={{
          backgroundColor: "#2E2622",
          border: "4px solid #4A3A34",
          borderRadius: "16px",
          overflow: "hidden",
        }}
      >
        <div style={{ aspectRatio: "1/1", backgroundColor: "#241E1B" }} />
        <div className="p-3 space-y-2">
          <div
            className="h-4 rounded"
            style={{ backgroundColor: "#3A2E2A", width: "60%" }}
          />
          <div
            className="h-3 rounded"
            style={{ backgroundColor: "#3A2E2A", width: "85%" }}
          />
          <div
            className="h-3 rounded"
            style={{ backgroundColor: "#3A2E2A", width: "70%" }}
          />
        </div>
      </div>
    );
  }

  /* Error state */
  if (entry.loadStatus === "error") {
    return (
      <div
        style={{
          backgroundColor: "#2E2622",
          border: "4px solid #E24B4A",
          borderRadius: "16px",
          overflow: "hidden",
        }}
      >
        <div
          className="flex flex-col items-center justify-center gap-3"
          style={{ aspectRatio: "1/1", backgroundColor: "#1C1714" }}
        >
          <span className="font-hanna text-[#E24B4A] text-xs">검색 실패</span>
          <button
            onClick={onReload}
            className="font-hanna text-xs px-3 py-1.5 min-h-[36px] text-[#E24B4A] border border-[#E24B4A] hover:bg-[#E24B4A] hover:text-white transition-colors"
            style={{ borderRadius: "6px" }}
          >
            재시도
          </button>
        </div>
        <div className="p-3">
          <p className="font-kkuburim text-[#5A4A44] text-sm truncate">{entry.title}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        ...cardStyle,
        border: entry.isBye
          ? "4px dashed #4A3A34"
          : "4px solid #C6C2B5",
      }}
    >
      {/* Image area */}
      <div
        className="relative group"
        style={{
          aspectRatio: "1/1",
          backgroundColor: "#1C1714",
          overflow: "hidden",
        }}
      >
        {entry.imageUrl ? (
          <img
            src={entry.imageUrl}
            alt={entry.title}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3">
            <span className="font-kkuburim text-[#3A2E2A] text-3xl">?</span>
            {!entry.isBye && (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="font-hanna text-[10px] px-2 py-1 text-[#83816F] border border-[#4A3A34] hover:border-[#C6C2B5] hover:text-[#C6C2B5] transition-colors"
                style={{ borderRadius: "6px" }}
              >
                이미지 업로드
              </button>
            )}
          </div>
        )}

        {/* Overlay buttons on hover */}
        {!entry.isBye && (
          <div className="absolute inset-0 flex items-start justify-between p-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto">
            <button
              onClick={onRemove}
              className="font-hanna text-[10px] px-2 py-1 text-[#E24B4A] bg-[#1C1714] border border-[#E24B4A] hover:bg-[#E24B4A] hover:text-white transition-colors"
              style={{ borderRadius: "6px" }}
            >
              삭제
            </button>
            <button
              onClick={onReload}
              className="font-hanna text-[10px] px-2 py-1 text-[#83816F] bg-[#1C1714] border border-[#4A3A34] hover:border-[#C6C2B5] hover:text-[#C6C2B5] transition-colors"
              style={{ borderRadius: "6px" }}
            >
              재검색
            </button>
          </div>
        )}

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>

      {/* Image option thumbnails */}
      {!entry.isBye && entry.imageOptions.length > 1 && (
        <div
          className="flex gap-1 p-2 overflow-x-auto"
          style={{ backgroundColor: "#1C1714" }}
        >
          {entry.imageOptions.map((opt, i) => (
            <button
              key={i}
              onClick={() => onUpdate({ imageUrl: opt })}
              className="shrink-0 transition-opacity hover:opacity-100"
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "4px",
                overflow: "hidden",
                border:
                  entry.imageUrl === opt
                    ? "2px solid #E8622C"
                    : "2px solid transparent",
                opacity: entry.imageUrl === opt ? 1 : 0.55,
              }}
            >
              <img src={opt} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
          {/* Add custom image button */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 font-hanna text-[10px] text-[#4A3A34] hover:text-[#83816F] transition-colors flex items-center justify-center"
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "4px",
              border: "2px dashed #4A3A34",
            }}
          >
            +
          </button>
        </div>
      )}

      {/* Card body */}
      <div className="p-3">
        {entry.isBye ? (
          /* Bye slot — non-editable */
          <p className="font-kkuburim text-[#4A3A34] text-lg leading-tight">
            부전승
          </p>
        ) : (
          <>
            {/* Editable title */}
            <input
              type="text"
              value={entry.title}
              onChange={(e) => onUpdate({ title: e.target.value })}
              className="w-full font-kkuburim text-[#F4ECDD] text-base bg-transparent border-b border-[#4A3A34] focus:border-[#C6C2B5] outline-none pb-1 mb-2 leading-tight"
            />
            {/* Editable description — 내용만큼 높이 자동 확장 */}
            <textarea
              ref={descRef}
              value={entry.description}
              onChange={(e) => {
                e.currentTarget.style.height = "auto";
                e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                onUpdate({ description: e.target.value });
              }}
              placeholder="설명을 입력하세요"
              rows={2}
              className="w-full font-hanna text-[#83816F] placeholder:text-[#4A3A34] text-xs bg-transparent outline-none resize-none leading-relaxed"
            />
          </>
        )}
      </div>
    </div>
  );
}
