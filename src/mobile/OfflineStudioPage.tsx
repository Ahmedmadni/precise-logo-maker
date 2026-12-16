import { useEffect, useRef, useState, type ReactNode } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { ANDROID_EXIT_CONFIRM_MESSAGE, decideAndroidBack } from "./backNavigation";
import { StudioCanvas } from "../components/canvas/StudioCanvas";
import { SelectionQuickEdit } from "../components/canvas/SelectionQuickEdit";
import { RightPanel } from "../components/panels/RightPanel";
import { StatusBar } from "../components/panels/StatusBar";
import { AutosaveStatus } from "../components/panels/AutosaveStatus";
import { SimpleToolBar } from "../components/toolbar/SimpleToolBar";
import type { SimpleAdvancedTab, SimplePanelSection } from "../components/toolbar/simpleToolbar";
import { StudioHeaderOffline } from "./StudioHeaderOffline";
import { MobileBrushControls } from "./MobileBrushControls";
import { MobileNodeControls } from "./MobileNodeControls";
import { StudioEmptyGuide } from "../components/canvas/StudioEmptyGuide";
import { useAutosave } from "../hooks/useAutosave";
import {useCustomTypeface} from "../hooks/useCustomTypeface";
import { useStudioShortcuts } from "../hooks/useStudioShortcuts";
import { useLanguageBootstrap } from "../i18n";
import { useStudio } from "../store/studioStore";
import { readStudioAppearance, saveStudioAppearance, type StudioAppearance } from "./studioAppearance";

// An Android WebView already starts entirely on the client; there is no SSR
// hydration, TanStack router, Cloudflare backend, or PWA service worker here.
function ClientOnly({ children }: { children: ReactNode; fallback?: ReactNode }) {
  return <>{children}</>;
}

export function OfflineStudioPage() {
  const [panelOpen, setPanelOpen] = useState(false);
  const [advancedTab, setAdvancedTab] = useState<"Properties" | "Calligraphy" | "Cells" | "Objects" | "Grids" | "Snap" | "Precision" | "History">("Grids");
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const openPanel = (section: SimplePanelSection, tab?: SimpleAdvancedTab) => { setSection(section); if (tab) setAdvancedTab(tab); setPanelOpen(true); };
  const [appearance, setAppearance] = useState<StudioAppearance>(readStudioAppearance);
  useEffect(() => saveStudioAppearance(appearance), [appearance]);
  const openProperties = () => setPanelOpen(true);
  useEffect(() => {
    if (!panelOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanelOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [panelOpen]);

  // P18: Android hardware back unwinds dialog -> panel -> selection, and
  // only exits (with confirmation when autosave has not landed) at the top
  // level. Native-only; the web build never registers this listener.
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removed = false;
    const handlePromise = App.addListener("backButton", () => {
      const state = useStudio.getState();
      const action = decideAndroidBack({
        dialogOpen: Boolean(
          document.querySelector(
            '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
          ),
        ),
        panelOpen: panelOpenRef.current,
        hasSelection:
          state.selection.length > 0 ||
          state.glyphMultiIds.length > 0 ||
          state.selectedLetteringId !== null,
        autosaveStatus: state.autosaveStatus,
      });
      switch (action) {
        case "close-dialog":
          document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
          );
          break;
        case "close-panel":
          setPanelOpen(false);
          break;
        case "clear-selection":
          state.clearSelection();
          state.setGlyphMultiIds([]);
          if (state.selectedLetteringId) state.selectLettering(null);
          break;
        case "confirm-exit":
          if (window.confirm(ANDROID_EXIT_CONFIRM_MESSAGE)) void App.exitApp();
          break;
        case "exit":
          void App.exitApp();
          break;
      }
    });
    void handlePromise.then((handle) => {
      if (removed) void handle.remove();
    });
    return () => {
      removed = true;
      void handlePromise.then((handle) => handle.remove());
    };
  }, []);

  return (
    <div className={"studio-workspace flex h-[100dvh] w-full flex-col overflow-hidden bg-background text-foreground pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] " +
      (appearance === "dark" ? "dark" : "")}>
      <ClientOnly fallback={null}>
        <LanguageSync />
      </ClientOnly>
      <StudioHeaderOffline
        appearance={appearance}
        onAppearanceChange={setAppearance}
        onProjectOpened={(hasKelk) => { if (hasKelk) openProperties(); }}
      />
      <ClientOnly fallback={null}><AutosaveStatus /></ClientOnly>
      <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <ClientOnly fallback={<div className="h-full w-full bg-background" />}>
          <CanvasWithShortcuts />
        </ClientOnly>
        <StudioEmptyGuide openPanel={openProperties} />
        <MobileBrushControls panelOpen={panelOpen} />
        <MobileNodeControls panelOpen={panelOpen} />
        <ClientOnly fallback={null}>
          <SelectionQuickEdit panelOpen={panelOpen} openPanel={openProperties} />
        </ClientOnly>
        {panelOpen && (
          <div className="absolute inset-0 z-40">
            <button type="button" aria-label="إغلاق لوحة الأدوات" className="absolute inset-0 bg-black/40" onClick={() => setPanelOpen(false)} />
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
  useCustomTypeface();
  return <StudioCanvas />;
}
