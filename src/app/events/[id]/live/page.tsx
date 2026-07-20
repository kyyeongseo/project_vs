"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { Entry, Match } from "@/types";

/* ── Types ─────────────────────────────────────────── */
type CardState = "idle" | "winner" | "loser";

/* ── Helpers ────────────────────────────────────────── */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function roundLabel(matchCount: number): string {
  const n = matchCount * 2;
  if (n === 2) return "결승";
  if (n === 4) return "4강";
  if (n === 8) return "8강";
  if (n === 16) return "16강";
  if (n === 32) return "32강";
  return `${n}강`;
}

function isByeEntry(e: Entry): boolean {
  return e.title === "부전승" && !e.image_url;
}

/* ── Page ─────────────────────────────────────────── */
export default function LivePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [eventTitle, setEventTitle] = useState("");
  const [entryMap, setEntryMap] = useState<Map<number, Entry>>(new Map());
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [leftState, setLeftState] = useState<CardState>("idle");
  const [rightState, setRightState] = useState<CardState>("idle");
  const [locked, setLocked] = useState(false);

  /* Load from Supabase */
  useEffect(() => {
    async function load() {
      const [{ data: event }, { data: entries }, { data: fetchedMatches }] =
        await Promise.all([
          supabase.from("events").select("title").eq("id", Number(id)).single(),
          supabase.from("entries").select("*").eq("event_id", Number(id)),
          supabase
            .from("matches")
            .select("*")
            .eq("event_id", Number(id))
            .order("round", { ascending: true })
            .order("created_at", { ascending: true }),
        ]);

      if (event) setEventTitle(event.title);
      const map = new Map<number, Entry>(
        (entries ?? []).map((e) => [e.id as number, e as Entry])
      );
      setEntryMap(map);
      setMatches((fetchedMatches ?? []) as Match[]);
      setLoading(false);
    }
    load();
  }, [id]);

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

  /* Derived state */
  const unresolved = matches.filter((m) => !m.winner_id);
  const currentRound = unresolved.length > 0
    ? Math.min(...unresolved.map((m) => m.round))
    : null;
  const currentRoundMatches = currentRound !== null
    ? matches.filter((m) => m.round === currentRound)
    : [];
  const currentMatch = currentRoundMatches.find((m) => !m.winner_id) ?? null;
  const totalMatchesInRound = currentRoundMatches.length;
  const resolvedInRound = currentRoundMatches.filter((m) => m.winner_id).length;

  /* Auto-advance byes */
  useEffect(() => {
    if (!currentMatch || locked) return;
    const left = entryMap.get(currentMatch.entry1_id);
    const right = entryMap.get(currentMatch.entry2_id);
    if (!left || !right) return;
    if (isByeEntry(left)) pick("right");
    else if (isByeEntry(right)) pick("left");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMatch?.id, locked]);

  async function advanceAfterPick(winnerId: number) {
    if (!currentMatch) return;

    // Update DB
    await supabase
      .from("matches")
      .update({ winner_id: winnerId })
      .eq("id", currentMatch.id);

    // Update local state
    const updatedMatches = matches.map((m) =>
      m.id === currentMatch.id ? { ...m, winner_id: winnerId } : m
    );

    const updatedRound = updatedMatches.filter((m) => m.round === currentRound);
    const roundDone = updatedRound.every((m) => m.winner_id);

    if (roundDone) {
      const roundWinners = updatedRound.map((m) => m.winner_id!);

      if (roundWinners.length === 1) {
        // Final complete
        await supabase
          .from("events")
          .update({ status: "completed" })
          .eq("id", Number(id));
        setMatches(updatedMatches);
        router.push(`/events/${id}/result`);
        return;
      }

      // Create next round
      const shuffledWinners = shuffle(roundWinners);
      const nextRound = (currentRound ?? 1) + 1;
      const newMatchInserts = [];
      for (let i = 0; i < shuffledWinners.length; i += 2) {
        newMatchInserts.push({
          event_id: Number(id),
          round: nextRound,
          entry1_id: shuffledWinners[i],
          entry2_id: shuffledWinners[i + 1],
          winner_id: null,
        });
      }
      const { data: newMatches } = await supabase
        .from("matches")
        .insert(newMatchInserts)
        .select("*");
      setMatches([...updatedMatches, ...((newMatches as Match[]) ?? [])]);
    } else {
      setMatches(updatedMatches);
    }

    setLeftState("idle");
    setRightState("idle");
    setLocked(false);
  }

  const pick = useCallback(
    (side: "left" | "right") => {
      if (locked || !currentMatch) return;
      setLocked(true);

      if (side === "left") {
        setLeftState("winner");
        setRightState("loser");
      } else {
        setRightState("winner");
        setLeftState("loser");
      }

      const winnerId =
        side === "left" ? currentMatch.entry1_id : currentMatch.entry2_id;

      setTimeout(() => {
        advanceAfterPick(winnerId);
      }, 1100);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locked, currentMatch, matches, currentRound]
  );

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="font-hanna text-[#2E2622]">불러오는 중…</p>
      </main>
    );
  }

  if (!currentMatch) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="font-hanna text-[#2E2622]">토너먼트가 완료됐어요.</p>
      </main>
    );
  }

  const leftEntry = entryMap.get(currentMatch.entry1_id);
  const rightEntry = entryMap.get(currentMatch.entry2_id);

  if (!leftEntry || !rightEntry) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="font-hanna text-[#2E2622]">데이터를 불러올 수 없어요.</p>
      </main>
    );
  }

  const label = roundLabel(totalMatchesInRound);
  const matchNum = resolvedInRound + 1;

  return (
    <main className="min-h-screen flex flex-col px-4 py-6 md:px-8 md:py-8 lg:px-12 lg:py-10">
      {/* Header */}
      <div className="mb-6 md:mb-8 flex items-center justify-between max-w-5xl mx-auto w-full gap-4">
        <div className="flex flex-col gap-2 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-hanna text-sm px-4 py-2 min-h-[44px] text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] transition-colors self-start shrink-0"
            style={{ borderRadius: "10px" }}
          >
            ← 대시보드로
          </Link>
          <div>
            <p className="font-hanna text-[#83816F] text-xs uppercase tracking-widest mb-1">
              {eventTitle}
            </p>
            <h1
              className="font-kkuburim text-[#15110D] text-3xl md:text-4xl leading-tight"
              style={{ transform: "rotate(-1deg)", display: "inline-block" }}
            >
              {label}
            </h1>
          </div>
        </div>

        <div
          className="font-hanna text-[#F4ECDD] text-sm px-4 py-2 shrink-0"
          style={{
            backgroundColor: "#2E2622",
            borderRadius: "10px",
            border: "2px solid #4A3A34",
          }}
        >
          {matchNum} / {totalMatchesInRound} 매치
        </div>
      </div>

      {/* VS Area */}
      <div className="flex-1 flex items-center justify-center">
        <div className="relative w-full max-w-5xl mx-auto flex items-center gap-4 md:gap-6 lg:gap-8">
          <EntryCard
            entry={leftEntry}
            cardState={leftState}
            side="left"
            onClick={() => pick("left")}
          />

          {/* VS badge */}
          <div
            className="shrink-0 z-10 pointer-events-none"
            style={{
              opacity: leftState === "idle" ? 1 : 0,
              transition:
                leftState === "idle"
                  ? "opacity 0.3s ease 0.05s"
                  : "opacity 0.2s ease",
            }}
          >
            <span
              className="font-kkuburim text-3xl md:text-4xl lg:text-5xl"
              style={{
                color: "#E8622C",
                textShadow: "0 2px 8px rgba(232,98,44,0.25)",
              }}
            >
              VS
            </span>
          </div>

          <EntryCard
            entry={rightEntry}
            cardState={rightState}
            side="right"
            onClick={() => pick("right")}
          />
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-6 max-w-5xl mx-auto w-full">
        <div
          className="h-1.5 rounded-full overflow-hidden"
          style={{ backgroundColor: "#D9D6CC" }}
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${(resolvedInRound / totalMatchesInRound) * 100}%`,
              backgroundColor: "#E8622C",
            }}
          />
        </div>
      </div>
    </main>
  );
}

/* ── EntryCard ────────────────────────────────────── */
function EntryCard({
  entry,
  cardState,
  side,
  onClick,
}: {
  entry: Entry;
  cardState: CardState;
  side: "left" | "right";
  onClick: () => void;
}) {
  const isWinner = cardState === "winner";
  const isLoser = cardState === "loser";

  const winnerTranslate =
    side === "left"
      ? "translateX(56%) scale(1.18)"
      : "translateX(-56%) scale(1.18)";
  const loserTranslate =
    side === "left"
      ? "translateX(-130%) scale(0.8) rotate(-15deg)"
      : "translateX(130%) scale(0.8) rotate(15deg)";

  const transform = isWinner
    ? winnerTranslate
    : isLoser
    ? loserTranslate
    : "translateX(0) scale(1) rotate(0deg)";

  const opacity = isLoser ? 0 : 1;
  const transition =
    cardState !== "idle"
      ? "transform 0.55s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.55s cubic-bezier(0.22, 1, 0.36, 1)"
      : "none";

  return (
    <div
      className="flex-1 cursor-pointer select-none"
      style={{ transform, opacity, transition, willChange: "transform, opacity" }}
      onClick={onClick}
    >
      <div
        className="group relative overflow-hidden"
        style={{
          backgroundColor: "#2E2622",
          border: isWinner ? "4px solid #E8622C" : "4px solid #C6C2B5",
          borderRadius: "20px",
          transition: "border-color 0.2s",
        }}
      >
        {/* Image + overlaid title */}
        <div
          className="relative w-full overflow-hidden"
          style={{ aspectRatio: "2/3", backgroundColor: "#1C1714" }}
        >
          {entry.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={entry.image_url}
              alt={entry.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <span className="font-hanna text-[#4A3A34] text-sm">이미지 없음</span>
            </div>
          )}

          {/* Dark overlay */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ backgroundColor: "rgba(0,0,0,0.58)" }}
          />

          {/* Bottom gradient */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "linear-gradient(to top, rgba(46,38,34,1) 0%, rgba(46,38,34,0.3) 28%, transparent 55%)",
            }}
          />

          {/* Title overlay — center, slightly above vertical center */}
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-[20%] pointer-events-none">
            <h2
              className="font-kkuburim text-[#F4ECDD] text-center leading-tight w-full"
              style={{
                fontSize: "clamp(4rem, 7.5vw, 5.5rem)",
                textShadow:
                  "0 2px 14px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,1)",
                wordBreak: "keep-all",
                overflowWrap: "break-word",
                display: "-webkit-box",
                WebkitLineClamp: 3,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {entry.title}
            </h2>
          </div>

          {/* Winner crown — top center, fades in with win animation */}
          <div
            className="absolute inset-x-0 top-5 flex justify-center pointer-events-none"
            style={{
              opacity: isWinner ? 1 : 0,
              transform: isWinner
                ? "scale(1) translateY(0)"
                : "scale(0.4) translateY(-8px)",
              transition: isWinner
                ? "opacity 0.3s ease 0.1s, transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) 0.1s"
                : "none",
              filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.8))",
              fontSize: "clamp(3rem, 6vw, 4.5rem)",
              lineHeight: 1,
            }}
          >
            👑
          </div>
        </div>

        {/* Description */}
        {entry.description && (
          <div className="px-4 py-3">
            <p className="font-hanna text-[#83816F] text-xs leading-relaxed line-clamp-2">
              {entry.description}
            </p>
          </div>
        )}

        {/* Hover glow */}
        <div
          className="absolute inset-0 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200"
          style={{
            background:
              "radial-gradient(ellipse at 50% 100%, rgba(232,98,44,0.12) 0%, transparent 70%)",
          }}
        />
      </div>
    </div>
  );
}
