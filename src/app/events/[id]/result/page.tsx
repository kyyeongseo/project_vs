"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import confetti from "canvas-confetti";
import { supabase } from "@/lib/supabase";
import type { Entry } from "@/types";

/* ── Types ─────────────────────────────────────────── */
interface ResultData {
  champion: Entry;
  eventTitle: string;
  participantCount: number;
  bracketSize: number;
  entriesPerPerson: string;
}

type RetryStep = "edit" | "start";

/* ── Helpers ────────────────────────────────────────── */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isBye(e: { title: string; image_url: string | null }): boolean {
  return e.title === "부전승" && !e.image_url;
}

/* ── Page ─────────────────────────────────────────── */
export default function ResultPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<ResultData | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [retrying, setRetrying] = useState<RetryStep | null>(null);

  useEffect(() => {
    async function load() {
      const { data: finalMatch } = await supabase
        .from("matches")
        .select("winner_id, round")
        .eq("event_id", Number(id))
        .not("winner_id", "is", null)
        .order("round", { ascending: false })
        .limit(1)
        .single();

      if (!finalMatch?.winner_id) return;

      const [{ data: entry }, { data: event }] = await Promise.all([
        supabase.from("entries").select("*").eq("id", Number(finalMatch.winner_id)).single(),
        supabase
          .from("events")
          .select("title, participant_count, bracket_size, entries_per_person")
          .eq("id", Number(id))
          .single(),
      ]);

      if (entry && event) {
        setData({
          champion: entry as Entry,
          eventTitle: event.title,
          participantCount: event.participant_count,
          bracketSize: event.bracket_size,
          entriesPerPerson: event.entries_per_person,
        });
      }
    }
    load();
  }, [id]);

  /* Confetti burst */
  useEffect(() => {
    if (!data) return;
    const colors = ["#E8622C", "#F4ECDD", "#C6C2B5", "#F0EFE6", "#E8622C", "#ffffff"];

    function burst(origin: { x: number; y: number }, delay: number, count = 90) {
      setTimeout(() => {
        confetti({
          particleCount: count,
          spread: 100,
          origin,
          colors,
          shapes: ["square", "circle"],
          scalar: 0.9,
          gravity: 1.0,
          drift: 0.5,
          ticks: 340,
        });
      }, delay);
    }

    burst({ x: 0.5,  y: 0.0 }, 0,   120);
    burst({ x: 0.15, y: 0.1 }, 80,  90);
    burst({ x: 0.85, y: 0.1 }, 160, 90);
    burst({ x: 0.3,  y: 0.05 }, 500, 80);
    burst({ x: 0.7,  y: 0.05 }, 600, 80);
    burst({ x: 0.5,  y: 0.0  }, 700, 70);
    burst({ x: 0.2,  y: 0.15 }, 1200, 60);
    burst({ x: 0.8,  y: 0.15 }, 1350, 60);
    burst({ x: 0.5,  y: 0.0  }, 1800, 50);
    burst({ x: 0.35, y: 0.1  }, 2400, 40);
    burst({ x: 0.65, y: 0.1  }, 2550, 40);
  }, [data]);

  /* Body background */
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

  /* ── Clone helpers ─────────────────────────────────── */
  async function cloneEvent(): Promise<number | null> {
    if (!data) return null;
    const { data: newEvent, error } = await supabase
      .from("events")
      .insert({
        title: data.eventTitle,
        participant_count: data.participantCount,
        bracket_size: data.bracketSize,
        required_entries: data.bracketSize,
        entries_per_person: data.entriesPerPerson,
        status: "draft",
      })
      .select("id")
      .single();
    if (error || !newEvent) return null;
    return newEvent.id;
  }

  async function cloneEntries(newEventId: number) {
    const { data: oldEntries } = await supabase
      .from("entries")
      .select("title, description, image_url")
      .eq("event_id", Number(id))
      .order("id", { ascending: true });
    if (!oldEntries?.length) return [];

    const { data: newEntries } = await supabase
      .from("entries")
      .insert(oldEntries.map((e) => ({
        event_id: newEventId,
        title: e.title,
        description: e.description,
        image_url: e.image_url,
      })))
      .select("id, title, description, image_url");
    return newEntries ?? [];
  }

  /* ── Retry handlers ────────────────────────────────── */
  async function handleEdit() {
    setRetrying("edit");
    const newId = await cloneEvent();
    if (!newId) { setRetrying(null); return; }
    await cloneEntries(newId);
    router.push(`/events/${newId}/entries`);
  }

  async function handleStart() {
    setRetrying("start");
    const newId = await cloneEvent();
    if (!newId) { setRetrying(null); return; }

    const newEntries = await cloneEntries(newId);
    if (!newEntries.length) { setRetrying(null); return; }

    const shuffled = shuffle(newEntries as { id: number; title: string; image_url: string | null }[]);
    const matchInserts = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      const left = shuffled[i];
      const right = shuffled[i + 1] ?? null;
      const leftId = left.id;
      const rightId = right?.id ?? null;
      let winnerId: number | null = null;
      if (isBye(left) && rightId) winnerId = rightId;
      if (right && isBye(right)) winnerId = leftId;
      matchInserts.push({
        event_id: newId,
        round: 1,
        entry1_id: leftId,
        entry2_id: rightId,
        winner_id: winnerId,
      });
    }

    await supabase.from("matches").insert(matchInserts);
    await supabase.from("events").update({ status: "live" }).eq("id", newId);
    router.push(`/events/${newId}/live`);
  }

  /* ── Render ────────────────────────────────────────── */
  if (!data) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="font-hanna text-[#2E2622]">결과를 불러오는 중…</p>
      </main>
    );
  }

  const { champion, eventTitle } = data;

  const completedDate = new Date().toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <>
      <main className="min-h-screen px-4 pt-10 pb-48 md:px-8 md:pt-12 md:pb-56 lg:px-16 lg:pt-14 lg:pb-64">
        <div className="max-w-lg mx-auto">

          {/* Nav buttons */}
          <div className="flex gap-3 mb-8">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-hanna text-sm px-4 py-2.5 min-h-[44px] text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] transition-colors"
              style={{ borderRadius: "10px" }}
            >
              ← 대시보드로
            </Link>
            <button
              onClick={() => setShowModal(true)}
              className="inline-flex items-center gap-2 font-hanna text-sm px-4 py-2.5 min-h-[44px] text-[#F4ECDD] hover:opacity-90 active:opacity-80 transition-opacity"
              style={{ backgroundColor: "#E8622C", borderRadius: "10px" }}
            >
              다시 하기 →
            </button>
          </div>

          {/* Meta */}
          <div className="mb-8">
            <p className="font-hanna text-[#83816F] text-xs uppercase tracking-widest mb-2">
              {completedDate} 완료
            </p>
            <h1
              className="font-kkuburim text-[#15110D] text-4xl md:text-5xl leading-tight"
              style={{ transform: "rotate(-1.5deg)", display: "inline-block" }}
            >
              {eventTitle}
            </h1>
          </div>

          {/* Champion label */}
          <div className="flex items-center gap-3 mb-4">
            <span className="font-kkuburim text-[#E8622C] text-2xl leading-none">👑 우승</span>
            <div className="h-px flex-1 opacity-40" style={{ backgroundColor: "#E8622C" }} />
          </div>

          {/* Champion card */}
          <div
            className="relative overflow-hidden mb-8"
            style={{
              backgroundColor: "#2E2622",
              border: "4px solid #E8622C",
              borderRadius: "20px",
            }}
          >
            {/* Image area — 2:3 portrait */}
            <div
              className="relative w-full overflow-hidden"
              style={{ aspectRatio: "2/3", backgroundColor: "#1C1714" }}
            >
              {champion.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={champion.image_url}
                  alt={champion.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <span className="font-hanna text-[#4A3A34] text-sm">이미지 없음</span>
                </div>
              )}

              {/* Dark overlay */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{ backgroundColor: "rgba(0,0,0,0.52)" }}
              />

              {/* Bottom gradient */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: "linear-gradient(to top, rgba(46,38,34,1) 0%, rgba(46,38,34,0.25) 32%, transparent 58%)",
                }}
              />

              {/* Title overlay */}
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-[20%] pointer-events-none">
                <h2
                  className="font-kkuburim text-[#F4ECDD] text-center leading-tight w-full"
                  style={{
                    fontSize: "clamp(3.2rem, 8vw, 5rem)",
                    textShadow: "0 2px 14px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,1)",
                    wordBreak: "keep-all",
                    overflowWrap: "break-word",
                    display: "-webkit-box",
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {champion.title}
                </h2>
              </div>

              {/* Crown badge */}
              <div
                className="absolute top-4 right-4 font-kkuburim text-xs px-3 py-1.5 pointer-events-none"
                style={{
                  backgroundColor: "#E8622C",
                  borderRadius: "8px",
                  color: "#fff",
                  letterSpacing: "0.05em",
                }}
              >
                우승
              </div>
            </div>

            {/* Description */}
            {champion.description && (
              <div className="px-5 py-4">
                <p className="font-hanna text-[#83816F] text-sm leading-relaxed">
                  {champion.description}
                </p>
              </div>
            )}
          </div>

        </div>
      </main>

      {/* ── Modal ────────────────────────────────────────── */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4"
          style={{ backgroundColor: "rgba(15,12,10,0.72)" }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !retrying) setShowModal(false);
          }}
        >
          <div
            className="w-full max-w-sm p-6"
            style={{
              backgroundColor: "#2E2622",
              border: "4px solid #C6C2B5",
              borderRadius: "22px",
            }}
          >
            <p className="font-hanna text-[#F4ECDD] text-base leading-relaxed mb-6">
              매치로 들어가기 전에 후보 명단을 수정하시겠어요?
            </p>

            <div className="flex flex-col gap-3">
              <button
                onClick={handleEdit}
                disabled={!!retrying}
                className="w-full font-hanna text-sm py-3 min-h-[52px] text-[#F4ECDD] hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-40"
                style={{
                  backgroundColor: "#3A2E2A",
                  border: "1.5px solid #4A3A34",
                  borderRadius: "12px",
                }}
              >
                {retrying === "edit" ? "복사 중…" : "명단 수정하기"}
              </button>

              <button
                onClick={handleStart}
                disabled={!!retrying}
                className="w-full font-hanna text-sm py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-40"
                style={{
                  backgroundColor: "#E8622C",
                  borderRadius: "12px",
                }}
              >
                {retrying === "start" ? "대진표 생성 중…" : "바로 시작"}
              </button>

              <button
                onClick={() => setShowModal(false)}
                disabled={!!retrying}
                className="w-full font-hanna text-xs py-2 min-h-[40px] text-[#83816F] hover:text-[#C6C2B5] transition-colors disabled:opacity-40"
              >
                취소
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
