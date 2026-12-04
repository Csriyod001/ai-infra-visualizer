import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { loadAllChaptersForSearch } from "@/lib/chapterLoader";
import { searchChapters } from "@/lib/markdown";
import type { ChapterEntry } from "@/lib/ssot";
import { useHandbookStore } from "@/store/useHandbookStore";

interface SearchModalProps {
  onSelectResult: (chapterId: string, headingId: string | null) => void;
}

export function SearchModal({ onSelectResult }: SearchModalProps) {
  const searchOpen = useHandbookStore((s) => s.searchOpen);
  const setSearchOpen = useHandbookStore((s) => s.setSearchOpen);
  const [query, setQuery] = useState("");
  const [chapters, setChapters] = useState<ChapterEntry[] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setSearchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    let cancelled = false;
    setQuery("");
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 20);
    if (!chapters) {
      loadAllChaptersForSearch()
        .then((loaded) => {
          if (!cancelled) setChapters(loaded);
        })
        .catch(() => {
          if (!cancelled) setChapters([]);
        });
    }
    return () => {
      cancelled = true;
      window.clearTimeout(focusTimer);
    };
  }, [searchOpen, chapters]);

  const results = useMemo(
    () => (chapters ? searchChapters(chapters, query, 24) : []),
    [chapters, query],
  );

  return (
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
      <DialogContent className="top-10 sm:top-16 translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>ค้นหาเนื้อหาในคู่มือ (M0–M7)</DialogTitle>
          <DialogDescription>
            ค้นหาคำสำคัญ สูตรคณิตศาสตร์ หรือหัวข้อข้ามทุกบทเรียน
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 border-b border-border px-3 py-3 pr-14 sm:px-4">
          <label htmlFor="handbook-search-input" className="sr-only">
            ค้นหาเนื้อหาในหนังสือ
          </label>
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary"
              aria-hidden="true"
            />
            <Input
              id="handbook-search-input"
              ref={inputRef}
              data-testid="search-input"
              data-no-ring
              type="search"
              spellCheck={false}
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาเนื้อหาในบทที่ 0–7 เช่น PagedAttention, PDPA, KEDA, Kueue, DRA, Slurm…"
              className="pl-9"
            />
          </div>
        </div>

        <div className="max-h-[60vh] sm:max-h-96 overflow-y-auto overscroll-contain p-2">
          {!chapters ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              กำลังโหลดดัชนีค้นหาครบทั้ง 8 บท…
            </div>
          ) : !query.trim() ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              พิมพ์คำค้นเพื่อค้นหาข้ามทุกบท (M0–M7) — กด{" "}
              <kbd className="rounded-[var(--radius-control)] border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                Esc
              </kbd>{" "}
              เพื่อปิด
            </div>
          ) : results.length === 0 ? (
            <div className="space-y-1.5 p-6 text-center text-xs text-muted-foreground">
              <p className="font-medium text-foreground">ไม่พบเนื้อหาที่ตรงกับ &ldquo;{query}&rdquo;</p>
              <p>ลองค้นหาคำสำคัญอื่น เช่น vLLM, PDPA, KEDA, Kueue, DRA หรือ Slurm</p>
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
                    className="min-h-11 w-full cursor-pointer rounded-[var(--radius-control)] border border-transparent px-3 py-2.5 text-left transition-colors duration-150 ease-out hover:border-border-strong hover:bg-secondary/70 focus-visible:border-ring focus-visible:outline-none"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <Badge tone="cyan" className="font-mono font-bold">
                        {r.chapterCode}
                      </Badge>
                      <span className="min-w-0 truncate font-semibold text-foreground">
                        {r.headingText}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{r.snippet}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-secondary/40 px-4 py-2 text-[11px] text-muted-foreground">
          <span aria-live="polite" className="font-mono tabular-nums">
            {query.trim() ? `${results.length} matches` : "M0–M7 Full-Text Index"}
          </span>
          <span>Esc to close</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
