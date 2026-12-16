import { useEffect, useState } from "react";
import { LayoutGrid, Paintbrush, Type, X } from "lucide-react";
import { useStudio } from "../../store/studioStore";
import {
  HINT_EVENT,
  HINT_STORAGE_KEY,
  shouldShowHint,
  type SimplePanelSection,
} from "./simpleToolbar";

const readSeen = (): string | null => {
  try {
    return window.localStorage.getItem(HINT_STORAGE_KEY);
  } catch {
    return null;
  }
};

/**
 * One short Arabic hint on the very first visit: draw, fill cells, or tap
 * writing. Dismissing it (or choosing an action) stores the flag so it
 * never returns on its own; «المزيد ← مساعدة» brings it back on demand.
 */
export function FirstHint({ openPanel }: { openPanel: (section: SimplePanelSection) => void }) {
  const [visible, setVisible] = useState(false);
  const setTool = useStudio((s) => s.setTool);

  useEffect(() => {
    setVisible(shouldShowHint(readSeen()));
    const reopen = () => setVisible(true);
    window.addEventListener(HINT_EVENT, reopen);
    return () => window.removeEventListener(HINT_EVENT, reopen);
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(HINT_STORAGE_KEY, "1");
    } catch {
      // Storage unavailable (private mode): hide for this session only.
    }
    setVisible(false);
  };

  const choices = [
    {
      id: "draw",
      label: "ارسم على الشبكة",
      icon: Paintbrush,
      run: () => setTool("brush"),
    },
    {
      id: "cells",
      label: "املأ خلايا",
      icon: LayoutGrid,
      run: () => setTool("cell"),
    },
    {
      id: "text",
      label: "اضغط كتابة",
      icon: Type,
      run: () => openPanel("text"),
    },
  ];

  return (
    <div
      dir="rtl"
      role="note"
      aria-label="تلميح البداية"
      className="absolute inset-x-3 bottom-3 z-30 mx-auto w-auto max-w-md rounded-2xl border border-primary/30 bg-card/95 p-3 shadow-xl backdrop-blur-lg sm:inset-x-auto sm:end-4 sm:mx-0"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-sm font-semibold leading-6">
          ابدأ على طول: ارسم على الشبكة، أو املأ خلايا، أو اضغط «كتابة» لاختيار خط.
        </p>
        <button
          type="button"
          aria-label="إغلاق التلميح"
          onClick={dismiss}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-accent"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="flex gap-1.5">
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            onClick={() => {
              choice.run();
              dismiss();
            }}
            className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2 text-xs font-semibold text-primary"
          >
            <choice.icon className="h-4 w-4" aria-hidden />
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}
