import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ClientOnly } from "@tanstack/react-router";
import { StudioCanvas } from "../components/canvas/StudioCanvas";
import { SelectionQuickEdit } from "../components/canvas/SelectionQuickEdit";
import { MobileBrushControls } from "../mobile/MobileBrushControls";
import { MobileNodeControls } from "../mobile/MobileNodeControls";
import { RightPanel } from "../components/panels/RightPanel";
import { StatusBar } from "../components/panels/StatusBar";
import { AutosaveStatus } from "../components/panels/AutosaveStatus";
import { SimpleToolBar } from "../components/toolbar/SimpleToolBar";
import type { SimpleAdvancedTab, SimplePanelSection } from "../components/toolbar/simpleToolbar";
import { StudioHeader } from "../components/toolbar/StudioHeader";
import { StudioEmptyGuide } from "../components/canvas/StudioEmptyGuide";
import { useAutosave } from "../hooks/useAutosave";
import {useCustomTypeface} from "../hooks/useCustomTypeface";
import { useServiceWorker } from "../lib/pwa";
import { useStudioShortcuts } from "../hooks/useStudioShortcuts";
import { useLanguageBootstrap } from "../i18n";
import { useStudio } from "../store/studioStore";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Logo Studio — Arabic Calligraphy & Vector Design" },
      {
        name: "description",
        content:
          "Arabic logo and vector editor with editable glyph outlines, typography, ornaments, and geometric tools.",
      },
      { property: "og:title", content: "Logo Grid Studio — Geometric Logo Construction" },
      {
        property: "og:description",
        content:
          "Build precise geometric logos with multi-grid systems, smart snapping and editable SVG geometry.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudioPage,
});

function StudioPage() {
  // Canvas-first: no side panel on open; one overlay panel above the canvas.
  const [panelOpen, setPanelOpen] = useState(false);
  const [advancedTab, setAdvancedTab] = useState<"Properties" | "Calligraphy" | "Cells" | "Objects" | "Grids" | "Snap" | "Precision" | "History">("Grids");
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const openPanel = (section: SimplePanelSection, tab?: SimpleAdvancedTab) => {
    setSection(section);
    if (tab) setAdvancedTab(tab);
    setPanelOpen(true);
  };
  const openProperties = () => setPanelOpen(true);
  useEffect(() => {
    if (!panelOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanelOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [panelOpen]);

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-background text-foreground pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <ClientOnly fallback={null}>
        <LanguageSync />
      </ClientOnly>
      <StudioHeader onProjectOpened={(hasKelk) => { if (hasKelk) openProperties(); }} />
      <ClientOnly fallback={null}><AutosaveStatus /></ClientOnly>
      <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <ClientOnly fallback={<div className="h-full w-full bg-background" />}>
          <CanvasWithShortcuts />
        </ClientOnly>
        <StudioEmptyGuide openPanel={openProperties} />
        <ClientOnly fallback={null}>
          <>
            <MobileBrushControls panelOpen={panelOpen} />
            <MobileNodeControls panelOpen={panelOpen} />
            <SelectionQuickEdit panelOpen={panelOpen} openPanel={openProperties} />
          </>
        </ClientOnly>
        {panelOpen && (
          <div className="absolute inset-0 z-40">
            <button
              type="button"
              aria-label="إغلاق لوحة الأدوات"
              className="absolute inset-0 bg-black/40"
              onClick={() => setPanelOpen(false)}
            />
            <div role="dialog" aria-label="أدوات التصميم" className="absolute inset-x-0 bottom-0 h-[min(78dvh,45rem)] overflow-hidden rounded-t-2xl border-t border-primary/30 bg-card shadow-2xl sm:inset-y-0 sm:start-auto sm:end-0 sm:h-auto sm:w-[min(24rem,90vw)] sm:rounded-none">
              <RightPanel onClose={() => setPanelOpen(false)} advancedTab={advancedTab} onAdvancedTabChange={setAdvancedTab} />
            </div>
          </div>
        )}
      </main>
      <SimpleToolBar panelOpen={panelOpen} openPanel={openPanel} closePanel={() => setPanelOpen(false)} />
      <div className="hidden sm:block"><StatusBar /></div>
    </div>
  );
}

function LanguageSync() {
  useLanguageBootstrap();
  return null;
}

function CanvasWithShortcuts() {
  useStudioShortcuts();
  useAutosave();
  useServiceWorker();
  useCustomTypeface();
  return <StudioCanvas />;
}
