import { BookOpen, Cpu, Moon, PanelLeft, PanelRight, Search, Sun } from "lucide-react";
import { CHAPTER_REGISTRY } from "@/lib/ssot";
import { useHandbookStore } from "@/store/useHandbookStore";

export function TopBar() {
  const theme = useHandbookStore((s) => s.theme);
  const toggleTheme = useHandbookStore((s) => s.toggleTheme);
  const sidebarOpen = useHandbookStore((s) => s.sidebarOpen);
  const setSidebarOpen = useHandbookStore((s) => s.setSidebarOpen);
  const rightPaneOpen = useHandbookStore((s) => s.rightPaneOpen);
  const setRightPaneOpen = useHandbookStore((s) => s.setRightPaneOpen);
  const mobileView = useHandbookStore((s) => s.mobileView);
  const setMobileView = useHandbookStore((s) => s.setMobileView);
  const setSearchOpen = useHandbookStore((s) => s.setSearchOpen);
  const completedChapters = useHandbookStore((s) => s.completedChapters);

  const completedCount = CHAPTER_REGISTRY.filter((c) => completedChapters[c.id]).length;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--card)] px-3 sm:px-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--elevated)] text-[var(--fg)] hover:border-[var(--primary)]"
          aria-label="Toggle chapter sidebar"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          <span className="truncate text-sm font-bold tracking-tight">AI Infra Visualizer</span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 tabular-nums">
            SSOT {CHAPTER_REGISTRY.length}/{CHAPTER_REGISTRY.length}
          </span>
          <span className="hidden md:inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)] tabular-nums">
            {completedCount}/{CHAPTER_REGISTRY.length} Done
          </span>
        </div>
      </div>

      {/* Mobile Dual-Pane Switch */}
      <div className="flex lg:hidden items-center rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-0.5 text-xs">
        <button
          type="button"
          onClick={() => setMobileView("reader")}
          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
            mobileView === "reader"
              ? "bg-[var(--primary)] text-slate-950 font-semibold"
              : "text-[var(--muted)]"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          Reader
        </button>
        <button
          type="button"
          onClick={() => setMobileView("visualizer")}
          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
            mobileView === "visualizer"
              ? "bg-[var(--primary)] text-slate-950 font-semibold"
              : "text-[var(--muted)]"
          }`}
        >
          <Cpu className="h-3.5 w-3.5" />
          Visualizer
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="search-trigger"
          onClick={() => setSearchOpen(true)}
          className="inline-flex h-8 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-2.5 text-xs text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--fg)]"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">ค้นหาในหนังสือ</span>
          <kbd className="hidden md:inline rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.2 font-mono text-[10px]">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          data-testid="toggle-visualizer"
          onClick={() => setRightPaneOpen(!rightPaneOpen)}
          className={`hidden lg:inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
            rightPaneOpen
              ? "border-[var(--primary)]/50 bg-[var(--primary)]/10 text-[var(--primary)]"
              : "border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]"
          }`}
          aria-label="Toggle visualizer pane"
        >
          <PanelRight className="h-3.5 w-3.5" />
          <span>Visualizer</span>
        </button>

        <button
          type="button"
          data-testid="theme-toggle"
          onClick={toggleTheme}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-2.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--primary)]"
          aria-label="Toggle color theme"
        >
          {theme === "dark" ? <Moon className="h-3.5 w-3.5 text-sky-400" /> : <Sun className="h-3.5 w-3.5 text-amber-500" />}
          <span className="hidden sm:inline">{theme === "dark" ? "Dark" : "Light"}</span>
        </button>
      </div>
    </header>
  );
}
