import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { searchChapters } from "@/lib/markdown";
import { CHAPTER_REGISTRY } from "@/lib/ssot";
import { useHandbookStore } from "@/store/useHandbookStore";

interface SearchModalProps {
  onSelectResult: (chapterId: string, headingId: string | null) => void;
}

export function SearchModal({ onSelectResult }: SearchModalProps) {
  const searchOpen = useHandbookStore((s) => s.searchOpen);
  const setSearchOpen = useHandbookStore((s) => s.setSearchOpen);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === "Escape" && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, setSearchOpen]);

  useEffect(() => {
    if (searchOpen) {
      setQuery("");
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [searchOpen]);

  const results = useMemo(() => searchChapters(CHAPTER_REGISTRY, query, 24), [query]);

  if (!searchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 backdrop-blur-xs"
      onClick={() => setSearchOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search handbook"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--primary)]" />
          <input
            ref={inputRef}
            data-testid="search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาเนื้อหาในบทที่ 0–6 เช่น PagedAttention, PDPA, KEDA, SiamShield..."
            className="w-full bg-transparent text-sm text-[var(--fg)] placeholder:text-[var(--muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--elevated)] hover:text-[var(--fg)]"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {!query.trim() ? (
            <div className="p-6 text-center text-xs text-[var(--muted)]">
              พิมพ์คำค้นเพื่อค้นหาข้ามทุกบท (M0–M6) — กด <kbd className="font-mono">Esc</kbd> เพื่อปิด
            </div>
          ) : results.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--muted)]">
              ไม่พบเนื้อหาที่ตรงกับ &ldquo;{query}&rdquo;
            </div>
          ) : (
            <ul className="space-y-1">
              {results.map((r, idx) => (
                <li key={`${r.chapterId}-${idx}`}>
                  <button
                    type="button"
                    data-testid="search-result-item"
                    onClick={() => {
                      onSelectResult(r.chapterId, r.headingId);
                      setSearchOpen(false);
                    }}
                    className="w-full rounded-xl border border-transparent p-3 text-left transition-colors hover:border-[var(--border)] hover:bg-[var(--elevated)]"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded bg-[var(--primary)]/15 px-1.5 py-0.5 font-bold text-[var(--primary)]">
                        {r.chapterCode}
                      </span>
                      <span className="font-semibold text-[var(--fg)]">{r.headingText}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{r.snippet}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
