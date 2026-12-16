import { useState } from "react";
import { Copy, History, Save, Trash2 } from "lucide-react";
import { useStudio } from "../../store/studioStore";
import { useLangStore } from "../../i18n";
import { downloadProject, parseProject, serializeProject } from "../../objects/project";
import {
  cleanProjectName,
  duplicateRecent,
  listRecents,
  listVersions,
  projectFilename,
  recordRecent,
  removeRecent,
  removeVersion,
  saveVersion,
  type LibraryEntry,
  type VersionEntry,
} from "../../objects/projectLibrary";

const action =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors hover:bg-accent";

/**
 * P15 project library, shared by the web and offline-mobile headers:
 * project name, save-as, named version snapshots, recent projects and
 * duplication. Opening anything confirms first when the canvas has work,
 * because autosave will then follow the opened project.
 */
export function ProjectLibraryMenu({
  onOpened,
  closeMenu,
}: {
  onOpened?: ((hasKelkGlyph: boolean) => void) | undefined;
  closeMenu: () => void;
}) {
  const doc = useStudio((s) => s.doc);
  const lang = useLangStore((s) => s.lang);
  const tr = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const [name, setName] = useState(doc.name ?? "");
  const [recents, setRecents] = useState<LibraryEntry[]>(() => listRecents());
  const [versions, setVersions] = useState<VersionEntry[]>(() => listVersions());
  const [notice, setNotice] = useState("");
  const count = doc.objects.length + (doc.lettering?.length ?? 0);

  const refresh = () => {
    setRecents(listRecents());
    setVersions(listVersions());
  };
  const currentPayload = (): { name: string; payload: string } => {
    useStudio.getState().commitLetteringPreview();
    const clean = cleanProjectName(name) || tr("تصميم بدون اسم", "Untitled design");
    if ((useStudio.getState().doc.name ?? "") !== clean) useStudio.getState().renameProject(clean);
    return { name: clean, payload: serializeProject(useStudio.getState().doc) };
  };
  const libraryError = (reason: string) =>
    setNotice(
      reason === "too-large"
        ? tr(
            "المشروع كبير جدًا للحفظ المحلي (خط أو صورة مضمّنة)؛ احفظه ملف (.logo) بدلًا من ذلك.",
            "Project is too large for local storage (embedded font/image); save it as a .logo file instead.",
          )
        : tr(
            "تعذر الحفظ المحلي؛ احفظ نسخة (.logo) احتياطية.",
            "Local save failed; save a .logo backup.",
          ),
    );

  const saveAs = () => {
    try {
      const current = currentPayload();
      downloadProject(useStudio.getState().doc, projectFilename(current.name));
      const result = recordRecent(current.name, current.payload);
      refresh();
      setNotice(
        result.ok
          ? tr("حُفظ المشروع وأُضيف إلى الأحدث.", "Project saved and added to recents.")
          : tr(
              "حُفظ الملف، لكنه لم يُضف إلى الأحدث لحجمه.",
              "File saved, but too large for recents.",
            ),
      );
    } catch {
      setNotice(tr("تعذر حفظ المشروع.", "Project save failed."));
    }
  };
  const snapshot = () => {
    const current = currentPayload();
    const label = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date());
    const result = saveVersion(current.name, label, current.payload);
    if (result.ok) {
      refresh();
      setNotice(tr("حُفظ إصدار من المشروع محليًا.", "Version snapshot saved locally."));
    } else libraryError(result.reason);
  };
  const openEntry = (entry: LibraryEntry) => {
    const parsed = parseProject(entry.payload);
    if (!parsed) {
      setNotice(
        tr(
          "هذه النسخة المحلية تالفة؛ لم يتغير عملك الحالي.",
          "This local copy is corrupt; your current work is unchanged.",
        ),
      );
      return;
    }
    if (
      count > 0 &&
      !window.confirm(
        tr(
          "فتح هذا المشروع سيستبدل التصميم الحالي على اللوحة (يبقى الحالي في التراجع). هل تريد المتابعة؟",
          "Opening this project replaces the current design on canvas (it stays in undo). Continue?",
        ),
      )
    )
      return;
    useStudio
      .getState()
      .loadDocument({ ...parsed, name: parsed.name ?? entry.name }, `Open ${entry.name}`);
    recordRecent(entry.name, entry.payload);
    closeMenu();
    onOpened?.(useStudio.getState().glyphInspectorTab === "composition");
  };

  const row = (
    entry: LibraryEntry,
    subtitle: string,
    onDelete: () => void,
    onDuplicate?: () => void,
  ) => (
    <div
      key={entry.id}
      className="flex items-center gap-1 rounded-lg border border-border px-2 py-1"
    >
      <button
        type="button"
        className="min-h-11 min-w-0 flex-1 text-start"
        onClick={() => openEntry(entry)}
      >
        <span className="block truncate text-sm font-semibold">{entry.name}</span>
        <span className="block text-[11px] text-muted-foreground">{subtitle}</span>
      </button>
      {onDuplicate && (
        <button
          type="button"
          aria-label={tr("نسخ المشروع", "Duplicate project")}
          title={tr("نسخ", "Duplicate")}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-accent"
          onClick={onDuplicate}
        >
          <Copy className="h-4 w-4" />
        </button>
      )}
      <button
        type="button"
        aria-label={tr("حذف من القائمة", "Remove from list")}
        title={tr("حذف", "Remove")}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-accent"
        onClick={onDelete}
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
  const when = (iso: string) =>
    new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));

  return (
    <div className="space-y-2 border-t border-border pt-2">
      <label className="block space-y-1 text-xs">
        {tr("اسم المشروع", "Project name")}
        <input
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder={tr("مثال: شعار الأسطول", "e.g. Fleet logo")}
          className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
        />
      </label>
      <button type="button" className={action} onClick={saveAs}>
        <Save className="h-5 w-5 text-primary" />
        {tr("حفظ باسم (.logo)", "Save as (.logo)")}
      </button>
      <button type="button" className={action} onClick={snapshot}>
        <History className="h-5 w-5 text-primary" />
        {tr("حفظ إصدار محلي الآن", "Save a local version now")}
      </button>
      {notice && (
        <p className="rounded-lg border border-border p-2 text-xs leading-5" role="status">
          {notice}
        </p>
      )}
      {recents.length > 0 && (
        <>
          <h3 className="pt-1 text-xs font-bold">{tr("المشاريع الأحدث", "Recent projects")}</h3>
          {recents.map((entry) =>
            row(
              entry,
              when(entry.savedAt),
              () => {
                removeRecent(entry.id);
                refresh();
              },
              () => {
                const r = duplicateRecent(entry.id);
                if (r.ok) refresh();
                else libraryError(r.reason);
              },
            ),
          )}
        </>
      )}
      {versions.length > 0 && (
        <>
          <h3 className="pt-1 text-xs font-bold">{tr("إصدارات محفوظة", "Saved versions")}</h3>
          {versions.map((entry) =>
            row(entry, entry.label, () => {
              removeVersion(entry.id);
              refresh();
            }),
          )}
        </>
      )}
    </div>
  );
}
