"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useRouter, useSearchParams } from "next/navigation";

/* ── 계산 헬퍼 ──────────────────────────────────── */
function calcEntriesPerPerson(participants: number, bracketSize: number): string {
  if (participants <= 0) return "-";
  const exact = bracketSize / participants;
  if (Number.isInteger(exact)) return String(exact);
  return `${Math.floor(exact)}~${Math.ceil(exact)}`;
}

/* ── 공용 입력 스타일 ────────────────────────────── */
const inputStyle: React.CSSProperties = {
  backgroundColor: "#241E1B",
  borderRadius: "10px",
  border: "1.5px solid #4A3A34",
};

const VALID_BRACKETS = [8, 16, 32, 64] as const;

/* ── 폼 ─────────────────────────────────────────── */
function NewEventForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  /* edit 모드: ?edit=ID 가 있으면 기존 이벤트 수정 */
  const qEdit = parseInt(searchParams.get("edit") ?? "");
  const editId = isNaN(qEdit) ? null : qEdit;

  /* 새 이벤트 모드에서만 쓰는 query param 초기값 */
  const qTitle = searchParams.get("title") ?? "";
  const qParticipants = parseInt(searchParams.get("participants") ?? "");
  const qBracket = parseInt(searchParams.get("bracket") ?? "");
  const initialBracket: 8 | 16 | 32 | 64 =
    (VALID_BRACKETS as readonly number[]).includes(qBracket)
      ? (qBracket as 8 | 16 | 32 | 64)
      : 16;

  /* body 배경 */
  useEffect(() => {
    const s = document.body.style;
    s.backgroundColor = "#F0EFE6";
    s.backgroundImage = "radial-gradient(circle, #CBCABB 0.4px, transparent 0.4px)";
    s.backgroundSize = "4px 4px";
    return () => {
      s.backgroundColor = "";
      s.backgroundImage = "";
      s.backgroundSize = "";
    };
  }, []);

  /* 폼 상태 */
  const [title, setTitle] = useState(editId ? "" : qTitle);
  const [participantCount, setParticipantCount] = useState<number | "">(
    editId ? "" : (isNaN(qParticipants) || qParticipants <= 0 ? "" : qParticipants)
  );
  const [bracketSize, setBracketSize] = useState<8 | 16 | 32 | 64>(
    editId ? 16 : initialBracket
  );
  const [memo, setMemo] = useState("");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedEventId, setSavedEventId] = useState<number | null>(editId);
  const [formLoading, setFormLoading] = useState(!!editId);
  const fetchedRef = useRef(false);

  /* edit 모드: Supabase에서 기존 이벤트 값 불러와 폼 채우기 */
  useEffect(() => {
    if (!editId || fetchedRef.current) return;
    fetchedRef.current = true;
    supabase
      .from("events")
      .select("title, participant_count, bracket_size, memo")
      .eq("id", editId)
      .single()
      .then(({ data }) => {
        if (data) {
          setTitle(data.title);
          setParticipantCount(data.participant_count);
          setBracketSize(data.bracket_size as 8 | 16 | 32 | 64);
          setMemo(data.memo ?? "");
        }
        setFormLoading(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isReady = Boolean(participantCount) && (participantCount as number) > 0;
  const isValid = title.trim().length > 0 && isReady;
  const perPerson = isReady
    ? calcEntriesPerPerson(participantCount as number, bracketSize)
    : null;

  /* 저장 */
  async function save(): Promise<number | null> {
    setSaveStatus("saving");
    try {
      const entriesPerPerson = calcEntriesPerPerson(participantCount as number, bracketSize);
      const payload = {
        title: title.trim(),
        participant_count: participantCount as number,
        bracket_size: bracketSize,
        required_entries: bracketSize,
        entries_per_person: entriesPerPerson,
        memo: memo.trim() || null,
        status: "draft" as const,
      };

      if (savedEventId) {
        const { error: updateErr } = await supabase
          .from("events")
          .update(payload)
          .eq("id", savedEventId);
        if (updateErr) throw updateErr;
        setSaveStatus("saved");
        return savedEventId;
      } else {
        const { data, error } = await supabase
          .from("events")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;
        setSavedEventId(data.id);
        setSaveStatus("saved");
        return data.id;
      }
    } catch (err) {
      console.error("[save] Supabase error:", JSON.stringify(err, null, 2));
      setSaveStatus("error");
      return null;
    }
  }

  async function handleSaveOnly() {
    if (!isValid) return;
    await save();
  }

  async function handleSaveAndNext() {
    if (!isValid) return;
    const id = await save();
    if (id) router.push(`/events/${id}/entries`);
  }

  if (formLoading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="font-hanna text-[#2E2622]">불러오는 중…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen px-4 pt-10 pb-48 md:px-8 md:pt-12 md:pb-56 lg:px-16 lg:pt-14 lg:pb-64">
      <div className="max-w-lg mx-auto">

        {/* 뒤로가기 */}
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-hanna text-sm px-4 py-2.5 min-h-[44px] mb-8 text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] active:text-[#2E2622] transition-colors"
          style={{ borderRadius: "10px" }}
        >
          ← 대시보드로 돌아가기
        </Link>

        {/* 페이지 타이틀 */}
        <div className="mb-8">
          <h1
            className="font-kkuburim text-[#15110D] text-4xl md:text-5xl leading-tight"
            style={{ transform: "rotate(-1.5deg)", display: "inline-block" }}
          >
            {editId ? "이벤트 수정하기" : "새 월드컵 만들기"}
          </h1>
        </div>

        {/* ── 폼 카드 ── */}
        <div
          className="p-6 md:p-8"
          style={{
            backgroundColor: "#2E2622",
            border: "4px solid #C6C2B5",
            borderRadius: "22px",
          }}
        >
          {/* 이벤트 제목 */}
          <div className="mb-6">
            <label className="block font-hanna text-[#F4ECDD] text-base mb-2">
              이벤트 제목
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (saveStatus === "saved") setSaveStatus("idle");
              }}
              placeholder="예: 2024 여름 영화 월드컵"
              className="w-full font-hanna text-[#F4ECDD] placeholder:text-[#5A4A44] text-lg px-4 py-3 min-h-[56px] outline-none focus:border-[#C6C2B5]"
              style={inputStyle}
            />
          </div>

          {/* 인원 + 강수 */}
          <div className="grid grid-cols-2 gap-4 mb-2">
            <div>
              <label className="block font-hanna text-[#F4ECDD] text-base mb-2">
                참여 인원
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={participantCount}
                  onChange={(e) => {
                    const v = parseInt(e.target.value);
                    setParticipantCount(isNaN(v) ? "" : Math.max(1, v));
                    if (saveStatus === "saved") setSaveStatus("idle");
                  }}
                  placeholder="8"
                  className="w-full font-hanna text-[#F4ECDD] placeholder:text-[#5A4A44] text-lg pl-4 pr-12 py-3 min-h-[56px] outline-none focus:border-[#C6C2B5] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                  style={inputStyle}
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 font-hanna text-[#83816F] text-base pointer-events-none">
                  명
                </span>
              </div>
            </div>

            <div>
              <label className="block font-hanna text-[#F4ECDD] text-base mb-2">
                강 수
              </label>
              <div className="relative">
                <select
                  value={bracketSize}
                  onChange={(e) => {
                    setBracketSize(Number(e.target.value) as 8 | 16 | 32 | 64);
                    if (saveStatus === "saved") setSaveStatus("idle");
                  }}
                  className="w-full font-hanna text-[#F4ECDD] text-lg pl-4 pr-10 py-3 min-h-[56px] outline-none focus:border-[#C6C2B5] appearance-none cursor-pointer"
                  style={inputStyle}
                >
                  <option value={8}>8강</option>
                  <option value={16}>16강</option>
                  <option value={32}>32강</option>
                  <option value={64}>64강</option>
                </select>
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#83816F] text-base pointer-events-none">
                  ▾
                </span>
              </div>
            </div>
          </div>

          {/* 인당 개수 힌트 */}
          <div className="mb-6 h-5">
            {perPerson && (
              <p className="font-hanna text-[#83816F] text-sm">
                인당 {perPerson}개씩 준비해주세요
              </p>
            )}
          </div>

          {/* 구분선 */}
          <div className="border-t border-[#4A3A34] mb-6" />

          {/* 메모 */}
          <div>
            <label className="block font-hanna text-[#F4ECDD] text-base mb-2">
              메모{" "}
              <span className="text-[#83816F] text-sm font-hanna">(선택)</span>
            </label>
            <textarea
              value={memo}
              onChange={(e) => {
                setMemo(e.target.value);
                if (saveStatus === "saved") setSaveStatus("idle");
              }}
              placeholder="참여자 이름이나 기타 메모를 적어주세요"
              rows={3}
              className="w-full font-hanna text-[#F4ECDD] placeholder:text-[#5A4A44] text-base px-4 py-3 outline-none focus:border-[#C6C2B5] resize-none"
              style={inputStyle}
            />
          </div>
        </div>

        {/* ── 액션 버튼 ── */}
        <div className="mt-6 space-y-3">
          {saveStatus === "saved" && (
            <p className="font-hanna text-base text-center text-[#15110D]">
              {editId ? "✓ 저장됐어요" : "✓ 초안으로 저장됐어요"}
            </p>
          )}
          {saveStatus === "error" && (
            <p className="font-hanna text-base text-center text-[#E24B4A]">
              저장 중 오류가 발생했어요. 다시 시도해주세요.
            </p>
          )}

          <div className="flex gap-3">
            <Link
              href="/"
              className="font-hanna text-base px-5 py-3 min-h-[52px] flex items-center justify-center text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] active:text-[#2E2622] transition-colors"
              style={{ borderRadius: "10px" }}
            >
              ← 돌아가기
            </Link>

            <button
              onClick={handleSaveOnly}
              disabled={!isValid || saveStatus === "saving"}
              className="flex-1 font-hanna text-base py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-30"
              style={{ backgroundColor: "#E8622C", borderRadius: "10px" }}
            >
              {saveStatus === "saving" ? "저장 중…" : "초안 저장"}
            </button>

            <button
              onClick={handleSaveAndNext}
              disabled={!isValid || saveStatus === "saving"}
              className="flex-1 font-hanna text-base py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-30"
              style={{ backgroundColor: "#E8622C", borderRadius: "10px" }}
            >
              {saveStatus === "saving" ? "…" : "다음 단계 →"}
            </button>
          </div>
        </div>

      </div>
    </main>
  );
}

/* ── 페이지 ─────────────────────────────────────── */
export default function NewEventPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center">
          <p className="font-hanna text-[#2E2622]">불러오는 중…</p>
        </main>
      }
    >
      <NewEventForm />
    </Suspense>
  );
}
