"use client";

import Link from "next/link";
import { useRef, useEffect, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/mock-data";
import type { Event, EventStatus } from "@/types";

/* ── constants ─────────────────────────────────── */
const STATUS_LABEL: Record<EventStatus, string> = {
  draft: "설정 중",
  live: "진행 중",
  completed: "완료",
};

const BRACKET_LABEL: Record<number, string> = {
  8: "8강",
  16: "16강",
  32: "32강",
  64: "64강",
};

/* ── column algorithm ───────────────────────────── */
function computeColumns(title: string): number {
  const n = title.replace(/\s/g, "").length;
  if (n === 0) return 2;
  let cols = Math.ceil(Math.sqrt(n));
  if (n % cols === 1 && cols > 2) cols -= 1;
  return Math.max(2, cols);
}

/* ── TitleFill ───────────────────────────────────── */
function TitleFill({ title }: { title: string }) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [fontSize, setFontSize] = useState<number | null>(null);

  const chars = title.replace(/\s/g, "");
  const columns = computeColumns(title);

  const recalc = useCallback(() => {
    if (!innerRef.current) return;
    setFontSize(innerRef.current.clientWidth / columns);
  }, [columns]);

  useEffect(() => {
    recalc();
    const ro = new ResizeObserver(recalc);
    if (innerRef.current) ro.observe(innerRef.current);
    return () => ro.disconnect();
  }, [recalc]);

  return (
    <div className="absolute inset-0 p-3 overflow-hidden">
      <div ref={innerRef} className="w-full h-full overflow-hidden">
        <p
          className="font-kkuburim"
          style={{
            color: "#F4ECDD",
            fontSize: fontSize !== null ? `${fontSize}px` : "2rem",
            visibility: fontSize !== null ? "visible" : "hidden",
            letterSpacing: "-0.04em",
            lineHeight: 1.0,
            wordBreak: "break-all",
          }}
        >
          {chars}
        </p>
      </div>
    </div>
  );
}

/* ── EventCard ───────────────────────────────────── */
function EventCard({
  event,
  onDeleteRequest,
  onRenameRequest,
  onThumbnailRequest,
  onMemoRequest,
}: {
  event: Event;
  onDeleteRequest: (event: Event) => void;
  onRenameRequest: (event: Event) => void;
  onThumbnailRequest: (event: Event) => void;
  onMemoRequest: (event: Event) => void;
}) {
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const navTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);

  const href =
    event.status === "completed"
      ? `/events/${event.id}/result`
      : event.status === "live"
      ? `/events/${event.id}/live`
      : `/events/new?edit=${event.id}`;

  const bracketLabel =
    BRACKET_LABEL[event.bracket_size] ?? `${event.bracket_size}강`;

  /* Close menu on outside click */
  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  function triggerWiggle() {
    const el = cardRef.current;
    if (!el) return;
    el.classList.remove("card-wiggle-active");
    void el.offsetWidth;
    el.classList.add("card-wiggle-active");
  }

  function handleClick() {
    if (menuOpen) return;
    clearTimeout(navTimer.current);
    triggerWiggle();
    navTimer.current = setTimeout(() => router.push(href), 520);
  }

  function handleMenuClick(e: React.MouseEvent) {
    e.stopPropagation();
    clearTimeout(navTimer.current);
    setMenuOpen((prev) => !prev);
  }

  useEffect(() => () => clearTimeout(navTimer.current), []);

  return (
    <div
      onClick={handleClick}
      onMouseEnter={() => { if (!menuOpen) triggerWiggle(); }}
      onMouseLeave={() => cardRef.current?.classList.remove("card-wiggle-active")}
      className="block min-h-[44px] cursor-pointer select-none"
    >
      {/* Badges */}
      <div className="flex items-center gap-1.5 mb-2 flex-wrap">
        <span className="font-hanna text-[13px] leading-none px-3 py-1.5 rounded-full bg-[#E8622C] text-white">
          {STATUS_LABEL[event.status]}
        </span>
        <span className="font-hanna text-[13px] leading-none px-3 py-1.5 rounded-full border border-[#C6C2B5] text-[#83816F]">
          {bracketLabel}
        </span>
      </div>

      {/* Card + controls wrapper */}
      <div className="relative">
        {/* Card (overflow:hidden) */}
        <div
          ref={cardRef}
          style={{
            backgroundColor: "#2E2622",
            border: "4px solid #C6C2B5",
            borderRadius: "22px",
            aspectRatio: "1 / 1",
            position: "relative",
            overflow: "hidden",
            transformOrigin: "center center",
            ...(event.thumbnail_url && {
              backgroundImage: `url(${event.thumbnail_url})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }),
          }}
        >
          {event.thumbnail_url && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ backgroundColor: "rgba(0,0,0,0.50)" }}
            />
          )}
          <TitleFill title={event.title} />
        </div>

        {/* ⋯ button + dropdown — positioned outside overflow:hidden */}
        <div
          ref={menuRef}
          className="absolute"
          style={{ top: "0.5rem", right: "0.5rem", zIndex: 10 }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={handleMenuClick}
            className="w-10 h-10 flex items-center justify-center transition-colors"
            style={{
              backgroundColor: "rgba(46,38,34,0.80)",
              borderRadius: "10px",
              color: menuOpen ? "#C6C2B5" : "#83816F",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#C6C2B5")}
            onMouseLeave={(e) => {
              if (!menuOpen) e.currentTarget.style.color = "#83816F";
            }}
            aria-label="더보기"
          >
            <span style={{ fontSize: "20px", lineHeight: 1, letterSpacing: "1px" }}>⋯</span>
          </button>

          {menuOpen && (
            <div
              className="absolute"
              style={{
                top: "calc(100% + 4px)",
                right: 0,
                backgroundColor: "#241E1B",
                border: "1.5px solid #4A3A34",
                borderRadius: "10px",
                overflow: "hidden",
                boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
                whiteSpace: "nowrap",
              }}
            >
              <button
                className="w-full text-left font-hanna text-sm px-4 py-3 min-h-[44px] text-[#C6C2B5] hover:bg-[#2E2622] transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onRenameRequest(event);
                }}
              >
                이름 변경
              </button>
              <div style={{ height: "1px", backgroundColor: "#3A2E2A" }} />
              <button
                className="w-full text-left font-hanna text-sm px-4 py-3 min-h-[44px] text-[#C6C2B5] hover:bg-[#2E2622] transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onThumbnailRequest(event);
                }}
              >
                썸네일 설정
              </button>
              <div style={{ height: "1px", backgroundColor: "#3A2E2A" }} />
              <button
                className="w-full text-left font-hanna text-sm px-4 py-3 min-h-[44px] text-[#C6C2B5] hover:bg-[#2E2622] transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onMemoRequest(event);
                }}
              >
                메모
              </button>
              <div style={{ height: "1px", backgroundColor: "#3A2E2A" }} />
              <button
                className="w-full text-left font-hanna text-sm px-4 py-3 min-h-[44px] transition-colors"
                style={{ color: "#E05C4A" }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#2E2622")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onDeleteRequest(event);
                }}
              >
                삭제
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-0.5">
        {event.memo && (
          <p className="font-hanna text-[13px] text-[#15110D] leading-snug truncate">
            {event.memo}
          </p>
        )}
        <p className="font-hanna text-[13px] text-[#83816F] leading-snug">
          {formatDate(event.created_at)}
        </p>
      </div>
    </div>
  );
}

/* ── ThumbnailModal ──────────────────────────────── */
function ThumbnailModal({
  event,
  onCancel,
  onApplied,
}: {
  event: Event;
  onCancel: () => void;
  onApplied: (id: number, url: string) => void;
}) {
  const [images, setImages] = useState<string[]>([]);
  const [fetchKey, setFetchKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function fetch8() {
      setLoading(true);
      const params = new URLSearchParams({ type: "image", q: event.title, count: "8" });
      const res = await fetch(`/api/naver-search?${params}`);
      if (res.ok) {
        const data = await res.json();
        setImages((data.images as string[]) ?? []);
      }
      setLoading(false);
    }
    fetch8();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.title, fetchKey]);

  async function handleApply() {
    if (!selected || saving) return;
    setSaving(true);
    const { error } = await supabase
      .from("events")
      .update({ thumbnail_url: selected })
      .eq("id", event.id);
    if (!error) {
      onApplied(event.id, selected);
    } else {
      console.error("[thumbnail]", error);
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ backgroundColor: "rgba(15,12,10,0.72)" }}
      onClick={(e) => { if (e.target === e.currentTarget && !saving) onCancel(); }}
    >
      <div
        className="w-full max-w-lg p-6"
        style={{
          backgroundColor: "#2E2622",
          border: "4px solid #C6C2B5",
          borderRadius: "22px",
        }}
      >
        <p className="font-hanna text-[#83816F] text-xs uppercase tracking-widest mb-4">
          썸네일 설정
        </p>

        {loading ? (
          <div className="flex items-center justify-center h-48">
            <p className="font-hanna text-[#83816F] text-sm">검색 중…</p>
          </div>
        ) : images.length === 0 ? (
          <div className="flex items-center justify-center h-48">
            <p className="font-hanna text-[#83816F] text-sm">이미지를 찾지 못했어요</p>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 mb-4">
            {images.map((url) => (
              <button
                key={url}
                onClick={() => setSelected(url)}
                className="relative overflow-hidden"
                style={{
                  aspectRatio: "1/1",
                  borderRadius: "10px",
                  border: selected === url
                    ? "3px solid #E8622C"
                    : "3px solid transparent",
                  boxShadow: selected === url
                    ? "0 0 0 2px #E8622C"
                    : "none",
                  transition: "border-color 0.15s, box-shadow 0.15s",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt=""
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        )}

        {/* Refresh */}
        <div className="flex justify-end mb-5">
          <button
            onClick={() => {
              setFetchKey((k) => k + 1);
              setSelected(null);
            }}
            disabled={loading}
            className="font-hanna text-xs text-[#83816F] hover:text-[#C6C2B5] transition-colors disabled:opacity-30"
          >
            다른 이미지 보기 →
          </button>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={saving}
            className="flex-1 font-hanna text-sm py-3 min-h-[52px] text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] transition-colors disabled:opacity-40"
            style={{ borderRadius: "12px" }}
          >
            취소
          </button>
          <button
            onClick={handleApply}
            disabled={!selected || saving}
            className="flex-1 font-hanna text-sm py-3 min-h-[52px] text-white hover:opacity-90 transition-opacity disabled:opacity-40"
            style={{ backgroundColor: "#E8622C", borderRadius: "12px" }}
          >
            {saving ? "저장 중…" : "적용"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── DeleteModal ─────────────────────────────────── */
function DeleteModal({
  event,
  onCancel,
  onDeleted,
}: {
  event: Event;
  onCancel: () => void;
  onDeleted: (id: number) => void;
}) {
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    await supabase.from("matches").delete().eq("event_id", event.id);
    await supabase.from("entries").delete().eq("event_id", event.id);
    await supabase.from("events").delete().eq("id", event.id);
    onDeleted(event.id);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ backgroundColor: "rgba(15,12,10,0.72)" }}
      onClick={(e) => { if (e.target === e.currentTarget && !deleting) onCancel(); }}
    >
      <div
        className="w-full max-w-sm p-6"
        style={{
          backgroundColor: "#2E2622",
          border: "4px solid #C6C2B5",
          borderRadius: "22px",
        }}
      >
        <p className="font-hanna text-[#F4ECDD] text-base leading-relaxed mb-1">
          정말 이 토너먼트를 삭제하시겠어요?
        </p>
        <p className="font-hanna text-[#83816F] text-sm mb-6">되돌릴 수 없어요</p>

        <div className="flex flex-col gap-3">
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="w-full font-hanna text-sm py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-40"
            style={{ backgroundColor: "#C0392B", borderRadius: "12px" }}
          >
            {deleting ? "삭제 중…" : "삭제"}
          </button>
          <button
            onClick={onCancel}
            disabled={deleting}
            className="w-full font-hanna text-xs py-2 min-h-[40px] text-[#83816F] hover:text-[#C6C2B5] transition-colors disabled:opacity-40"
          >
            취소
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── RenameModal ─────────────────────────────────── */
function RenameModal({
  event,
  onCancel,
  onRenamed,
}: {
  event: Event;
  onCancel: () => void;
  onRenamed: (id: number, newTitle: string) => void;
}) {
  const [value, setValue] = useState(event.title);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  async function handleSave() {
    const trimmed = value.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    const { error } = await supabase
      .from("events")
      .update({ title: trimmed })
      .eq("id", event.id);
    if (!error) {
      onRenamed(event.id, trimmed);
    } else {
      console.error("[rename]", error);
      setSaving(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") handleSave();
    if (e.key === "Escape") onCancel();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ backgroundColor: "rgba(15,12,10,0.72)" }}
      onClick={(e) => { if (e.target === e.currentTarget && !saving) onCancel(); }}
    >
      <div
        className="w-full max-w-sm p-6"
        style={{
          backgroundColor: "#2E2622",
          border: "4px solid #C6C2B5",
          borderRadius: "22px",
        }}
      >
        <p className="font-hanna text-[#83816F] text-xs uppercase tracking-widest mb-3">
          이름 변경
        </p>

        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={saving}
          className="w-full font-hanna text-[#F4ECDD] placeholder:text-[#5A4A44] text-base px-4 py-3 min-h-[52px] outline-none mb-5 disabled:opacity-50"
          style={{
            backgroundColor: "#241E1B",
            borderRadius: "10px",
            border: "1.5px solid #4A3A34",
          }}
        />

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={saving}
            className="flex-1 font-hanna text-sm py-3 min-h-[52px] text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] transition-colors disabled:opacity-40"
            style={{ borderRadius: "12px" }}
          >
            취소
          </button>
          <button
            onClick={handleSave}
            disabled={!value.trim() || saving}
            className="flex-1 font-hanna text-sm py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-40"
            style={{ backgroundColor: "#E8622C", borderRadius: "12px" }}
          >
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── MemoModal ───────────────────────────────────── */
function MemoModal({
  event,
  onCancel,
  onSaved,
}: {
  event: Event;
  onCancel: () => void;
  onSaved: (id: number, newMemo: string | null) => void;
}) {
  const [value, setValue] = useState(event.memo ?? "");
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    const trimmed = value.trim() || null;
    const { error } = await supabase
      .from("events")
      .update({ memo: trimmed })
      .eq("id", event.id);
    if (!error) {
      onSaved(event.id, trimmed);
    } else {
      console.error("[memo]", error);
      setSaving(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") onCancel();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ backgroundColor: "rgba(15,12,10,0.72)" }}
      onClick={(e) => { if (e.target === e.currentTarget && !saving) onCancel(); }}
    >
      <div
        className="w-full max-w-sm p-6"
        style={{
          backgroundColor: "#2E2622",
          border: "4px solid #C6C2B5",
          borderRadius: "22px",
        }}
      >
        <p className="font-hanna text-[#83816F] text-xs uppercase tracking-widest mb-3">
          메모
        </p>

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={saving}
          rows={4}
          placeholder="참여자 이름이나 기타 메모를 적어주세요"
          className="w-full font-hanna text-[#F4ECDD] placeholder:text-[#5A4A44] text-base px-4 py-3 outline-none mb-5 resize-none disabled:opacity-50"
          style={{
            backgroundColor: "#241E1B",
            borderRadius: "10px",
            border: "1.5px solid #4A3A34",
          }}
        />

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={saving}
            className="flex-1 font-hanna text-sm py-3 min-h-[52px] text-[#2E2622] bg-[#D9D6CC] hover:bg-[#C9C6BC] active:bg-[#B9B6AC] transition-colors disabled:opacity-40"
            style={{ borderRadius: "12px" }}
          >
            취소
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 font-hanna text-sm py-3 min-h-[52px] text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-40"
            style={{ backgroundColor: "#E8622C", borderRadius: "12px" }}
          >
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── DashboardPage ───────────────────────────────── */
export default function DashboardPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Event | null>(null);
  const [renameTarget, setRenameTarget] = useState<Event | null>(null);
  const [thumbnailTarget, setThumbnailTarget] = useState<Event | null>(null);
  const [memoTarget, setMemoTarget] = useState<Event | null>(null);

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

  useEffect(() => {
    supabase
      .from("events")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        setEvents((data as Event[]) ?? []);
        setLoading(false);
      });
  }, []);

  function handleDeleted(id: number) {
    setEvents((prev) => prev.filter((e) => e.id !== id));
    setDeleteTarget(null);
  }

  function handleRenamed(id: number, newTitle: string) {
    setEvents((prev) =>
      prev.map((e) => (e.id === id ? { ...e, title: newTitle } : e))
    );
    setRenameTarget(null);
  }

  function handleThumbnailed(id: number, url: string) {
    setEvents((prev) =>
      prev.map((e) => (e.id === id ? { ...e, thumbnail_url: url } : e))
    );
    setThumbnailTarget(null);
  }

  function handleMemoUpdated(id: number, newMemo: string | null) {
    setEvents((prev) =>
      prev.map((e) => (e.id === id ? { ...e, memo: newMemo } : e))
    );
    setMemoTarget(null);
  }

  const drafts = events.filter((e) => e.status === "draft");
  const lives = events.filter((e) => e.status === "live");
  const completed = events.filter((e) => e.status === "completed");

  const groups: { label: string; events: Event[] }[] = [
    ...(lives.length ? [{ label: "진행 중", events: lives }] : []),
    ...(drafts.length ? [{ label: "설정 중", events: drafts }] : []),
    ...(completed.length ? [{ label: "완료된 이벤트", events: completed }] : []),
  ];

  return (
    <>
      <main className="min-h-screen px-4 pt-10 pb-48 md:px-8 md:pt-12 md:pb-56 lg:px-16 lg:pt-14 lg:pb-64">
        <div className="max-w-5xl mx-auto mb-12 text-center">
          <div className="inline-block" style={{ transform: "rotate(-2deg)" }}>
            <p className="font-kkuburim text-[#15110D] text-2xl md:text-3xl leading-none mb-1">
              박경서의
            </p>
            <h1 className="font-kkuburim text-[#15110D] text-6xl md:text-8xl leading-none">
              취향 월드컵
            </h1>
          </div>

          <div className="mt-8 flex justify-center">
            <Link
              href="/events/new"
              className="font-hanna text-sm px-8 py-3 min-h-[44px] inline-flex items-center uppercase tracking-wider bg-[#E8622C] text-white hover:bg-[#15110D] active:bg-[#15110D] transition-colors duration-150"
            >
              + 새 월드컵 만들기
            </Link>
          </div>

          <div className="mt-8 flex items-center gap-3">
            <div className="h-[2px] w-12 bg-[#E8622C]" />
            <span className="font-hanna text-xs text-[#83816F] uppercase tracking-widest">
              {events.length} events total
            </span>
            <div className="h-px flex-1 bg-[#CBCABB]" />
          </div>
        </div>

        <div className="max-w-5xl mx-auto space-y-10">
          {loading ? (
            <div className="text-center py-16">
              <p className="font-hanna text-[#83816F] text-sm">불러오는 중…</p>
            </div>
          ) : groups.length === 0 ? (
            <EmptyState />
          ) : (
            groups.map((group) => (
              <section key={group.label}>
                <h2 className="font-hanna text-sm text-[#83816F] uppercase tracking-[0.2em] mb-4">
                  {group.label}
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {group.events.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      onDeleteRequest={setDeleteTarget}
                      onRenameRequest={setRenameTarget}
                      onThumbnailRequest={setThumbnailTarget}
                      onMemoRequest={setMemoTarget}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </main>

      {deleteTarget && (
        <DeleteModal
          event={deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onDeleted={handleDeleted}
        />
      )}

      {renameTarget && (
        <RenameModal
          event={renameTarget}
          onCancel={() => setRenameTarget(null)}
          onRenamed={handleRenamed}
        />
      )}

      {thumbnailTarget && (
        <ThumbnailModal
          event={thumbnailTarget}
          onCancel={() => setThumbnailTarget(null)}
          onApplied={handleThumbnailed}
        />
      )}

      {memoTarget && (
        <MemoModal
          event={memoTarget}
          onCancel={() => setMemoTarget(null)}
          onSaved={handleMemoUpdated}
        />
      )}
    </>
  );
}

function EmptyState() {
  return (
    <div className="border-2 border-dashed border-[#CBCABB] p-16 text-center">
      <p
        className="font-kkuburim text-6xl mb-4 text-[#CBCABB]"
        style={{ transform: "rotate(-3deg)", display: "inline-block" }}
      >
        ?
      </p>
      <p className="font-hanna text-sm text-[#83816F]">아직 만든 월드컵이 없어요.</p>
      <p className="font-hanna text-xs mt-1 text-[#CBCABB]">위 버튼으로 첫 번째를 만들어보세요!</p>
    </div>
  );
}
