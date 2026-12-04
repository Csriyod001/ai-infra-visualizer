import { BookOpen, Cpu, Moon, PanelLeft, PanelRight, Plug, Search, Sun } from "lucide-react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CHAPTER_META } from "@/lib/chapterLoader";
import { useHandbookStore, type MobileView } from "@/store/useHandbookStore";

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
  const setBridgeOpen = useHandbookStore((s) => s.setBridgeOpen);
  const bridgeConnected = useHandbookStore((s) => s.bridgeConnected);
  const completedChapters = useHandbookStore((s) => s.completedChapters);

  const completedCount = CHAPTER_META.filter((c) => completedChapters[c.id]).length;

  return (
    <header className="flex h-14 w-full max-w-full shrink-0 items-center justify-between gap-1.5 border-b border-border bg-card px-2 sm:gap-2 sm:px-4">
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-expanded={sidebarOpen}
          aria-label="Toggle chapter sidebar"
          className="h-10 w-10 sm:h-8 sm:w-8"
        >
          <PanelLeft className="h-4 w-4" aria-hidden="true" />
        </Button>

        <div className="flex min-w-0 items-center gap-2">
          <Cpu className="hidden h-4 w-4 shrink-0 text-primary sm:block" aria-hidden="true" />
          <span className="hidden truncate text-sm font-bold tracking-tight sm:inline">
            AI Infra Visualizer
          </span>
          <span
            aria-label="Completed chapters progress"
            className="hidden border-l border-border pl-2 font-mono text-xs font-medium tabular-nums text-muted-foreground md:inline"
          >
            {completedCount}/{CHAPTER_META.length}
          </span>
        </div>
      </div>

      {/* Mobile Dual-Pane Switch (>= 40px touch targets) */}
      <Tabs
        value={mobileView}
        onValueChange={(v) => setMobileView(v as MobileView)}
        className="lg:hidden"
      >
        <TabsList className="h-auto p-0.5">
          <TabsTrigger
            value="reader"
            className="h-10 px-2 text-xs font-semibold data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary-foreground sm:px-3"
          >
            {mobileView === "reader" && (
              <motion.span
                layoutId="mobile-view-indicator"
                transition={{ type: "spring", stiffness: 450, damping: 34, mass: 0.8 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-[calc(var(--radius-control)-1px)] bg-primary"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Reader
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="visualizer"
            className="h-10 px-2 text-xs font-semibold data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary-foreground sm:px-3"
          >
            {mobileView === "visualizer" && (
              <motion.span
                layoutId="mobile-view-indicator"
                transition={{ type: "spring", stiffness: 450, damping: 34, mass: 0.8 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-[calc(var(--radius-control)-1px)] bg-primary"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1">
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              Visualizer
            </span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="search-trigger"
          onClick={() => setSearchOpen(true)}
          aria-label="ค้นหาในหนังสือ"
          className="h-10 w-10 px-0 text-xs text-muted-foreground hover:text-foreground sm:h-8 sm:w-auto sm:px-2.5"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">ค้นหาในหนังสือ</span>
          <kbd className="hidden rounded-[var(--radius-control)] border border-border bg-background px-1.5 font-mono text-[10px] md:inline">
            ⌘K
          </kbd>
        </Button>

        <Button
          type="button"
          variant={rightPaneOpen ? "secondary" : "outline"}
          size="sm"
          data-testid="toggle-visualizer"
          onClick={() => setRightPaneOpen(!rightPaneOpen)}
          aria-expanded={rightPaneOpen}
          aria-label="Toggle visualizer pane"
          className={`hidden h-8 text-xs lg:inline-flex ${
            rightPaneOpen
              ? "border-[var(--tone-cyan-border)] bg-surface-active text-[var(--tone-cyan)]"
              : ""
          }`}
        >
          <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Visualizer</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="bridge-trigger"
          onClick={() => setBridgeOpen(true)}
          aria-label="Open Local FastAPI Live Bridge"
          className={`h-10 w-10 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5 ${
            bridgeConnected
              ? "border-[var(--tone-emerald-border)] bg-[var(--tone-emerald-bg)] text-[var(--tone-emerald)]"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Plug className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">{bridgeConnected ? "Bridge Live" : "Bridge"}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="theme-toggle"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="h-10 w-10 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5"
        >
          {theme === "dark" ? (
            <Moon className="h-3.5 w-3.5 text-[var(--tone-cyan)]" aria-hidden="true" />
          ) : (
            <Sun className="h-3.5 w-3.5 text-[var(--tone-amber)]" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{theme === "dark" ? "Dark" : "Light"}</span>
        </Button>
      </div>
    </header>
  );
}
