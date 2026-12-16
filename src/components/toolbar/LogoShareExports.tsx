import { useState } from "react";
import { Download, FileText, Share2 } from "lucide-react";
import { useStudio } from "../../store/studioStore";
import { hasExportArtwork, type ExportOptions } from "../../objects/export";
import { serializeProject } from "../../objects/project";
import { pdfExportMode, renderPdf, type PdfExportMode } from "../../objects/pdf";
import { canShareFile, downloadFile, shareFile } from "../../objects/fileDelivery";

interface Props {
  lang: string;
  background: boolean;
  disabled: boolean;
  nativeSave?: (file: File) => Promise<boolean>;
  selection?: ExportOptions["selection"];
  cropToContent?: boolean;
  cropPadding?: number;
}

export function LogoShareExports({ lang, background, disabled, nativeSave, selection, cropToContent, cropPadding }: Props) {
  const doc = useStudio(s => s.doc);
  const [busy, setBusy] = useState(false);
  const [vectorPdf, setVectorPdf] = useState(true);
  const [prepared, setPrepared] = useState<{ file: File; doc: typeof doc; background: boolean; vectorPdf: boolean; selection: Props["selection"]; cropToContent?: boolean | undefined; cropPadding?: number | undefined; mode: PdfExportMode } | null>(null);
  const [error, setError] = useState("");
  const tr = (ar: string, en: string) => lang === "ar" ? ar : en;
  const pdf = prepared?.doc === doc && prepared.background === background && prepared.vectorPdf === vectorPdf && prepared.selection === selection && prepared.cropToContent === cropToContent && prepared.cropPadding === cropPadding ? prepared.file : null;
  const button = "flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border px-3 py-2 text-start text-sm font-semibold hover:bg-accent disabled:opacity-40";

  const preparePdf = async () => {
    if (busy || disabled) return;
    setBusy(true); setError(""); setPrepared(null);
    try {
      useStudio.getState().commitLetteringPreview();
      const snapshot = useStudio.getState().doc;
      const options: ExportOptions = { background, pdfMode: vectorPdf ? "vector" : "raster", ...(selection ? { selection } : {}), cropToContent, cropPadding };
      const blob = await renderPdf(snapshot, options);
      setPrepared({ file: new File([blob], "logo.pdf", { type: "application/pdf" }), doc: snapshot, background, vectorPdf, selection, cropToContent, cropPadding, mode: pdfExportMode(snapshot, options) });
    } catch (cause) { setError(cause instanceof Error && /[\u0600-\u06FF]/.test(cause.message) && lang === "ar" ? cause.message : tr("تعذر تجهيز PDF. جرّب تصدير SVG أو تحويل النص إلى مسارات.", "PDF preparation failed. Try SVG or convert text to outlines.")); }
    finally { setBusy(false); }
  };
  const deliver = async (file: File, share: boolean) => {
    if (busy || disabled) return;
    setError(""); setBusy(true);
    try {
      if (share) await shareFile(file);
      else if (nativeSave) await nativeSave(file);
      else downloadFile(file);
    } catch { setError(tr("تعذر حفظ الملف أو مشاركته. حاول الحفظ على الجهاز.", "Could not save or share the file. Try saving it to your device.")); }
    finally { setBusy(false); }
  };
  const projectFile = () => {
    useStudio.getState().commitLetteringPreview();
    return new File([serializeProject(useStudio.getState().doc)], "design.logo", { type: "application/json" });
  };
  const projectAction = async (share: boolean) => {
    try { await deliver(projectFile(), share); }
    catch { setError(tr("تعذر تجهيز ملف الشعار.", "Could not prepare the project file.")); }
  };
  // Capability check is only performed while this client-opened menu is visible.
  const supportsProjectShare = !nativeSave && canShareFile(new File([""], "design.logo", { type: "application/json" }));

  return <section className="space-y-2 border-t border-border pt-3" aria-label={tr("مشاركة الشعار", "Share logo")}>
    <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold">
      <input type="checkbox" checked={vectorPdf} onChange={(e) => setVectorPdf(e.target.checked)} />
      <span>{tr("PDF فيكتور (مسارات)", "Vector PDF (paths)")}
        <span className="block text-[11px] font-normal text-muted-foreground">{tr("مسارات حقيقية قابلة للتكبير دون فقدان جودة؛ النص الحي يحوّل الملف لصورة عالية الدقة", "Real paths that scale without quality loss; live text falls back to a high-resolution image")}</span></span>
    </label>
    <button type="button" className={button} disabled={disabled || busy || !hasExportArtwork(doc, selection)} onClick={() => void preparePdf()}>
      <span>{busy && !pdf ? tr("جار تجهيز الملف…", "Preparing file…") : tr("تجهيز PDF", "Prepare PDF")}
        <span className="block text-[11px] font-normal text-muted-foreground">{vectorPdf ? tr("مسارات فيكتور داخل صفحة بأبعاد الشعار", "Vector paths on an artboard-sized page") : tr("صورة عالية الدقة داخل صفحة بأبعاد الشعار", "High-resolution image on an artboard-sized page")}</span></span>
      <FileText className="h-5 w-5 shrink-0" />
    </button>
    {pdf && <div className="space-y-2 rounded-xl bg-muted p-2">
      <p className="text-xs" role="status">{prepared?.mode === "raster-live-text"
        ? tr("PDF جاهز كصورة عالية الدقة لأن التصميم يحتوي نصًا حيًا؛ حوّل النص إلى مسارات لتصدير فيكتور", "PDF ready as a high-resolution image because the design has live text; convert text to outlines for vector export")
        : tr("PDF جاهز للحفظ أو المشاركة", "PDF ready to save or share")}</p>
      <button type="button" className={button} disabled={disabled || busy} onClick={() => void deliver(pdf, false)}>{tr("حفظ PDF", "Save PDF")}<Download className="h-4 w-4" /></button>
      {!nativeSave && canShareFile(pdf) && <button type="button" className={button} disabled={disabled || busy} onClick={() => void deliver(pdf, true)}>{tr("مشاركة PDF", "Share PDF")}<Share2 className="h-4 w-4" /></button>}
    </div>}
    <button type="button" className={button} disabled={disabled || busy} onClick={() => void projectAction(false)}>
      <span>{tr("حفظ شعار قابل للتعديل (.logo)", "Save editable logo (.logo)")}<span className="block text-[11px] font-normal text-muted-foreground">{tr("يفتحه الآخرون من المشروع ← فتح مشروع محفوظ", "Others can open it from Project → Open .logo project")}</span></span><Download className="h-5 w-5 shrink-0" />
    </button>
    {supportsProjectShare && <button type="button" className={button} disabled={disabled || busy} onClick={() => void projectAction(true)}>{tr("مشاركة ملف الشعار (.logo)", "Share logo file (.logo)")}<Share2 className="h-4 w-4" /></button>}
    <p className="text-[11px] leading-5 text-muted-foreground">{tr("إذا لم تظهر المشاركة، احفظ الملف وأرسله من ملفات جهازك. ملف .logo يتضمن الشبكات والإرشادات وكل عناصر المشروع.", "If sharing is unavailable, save and send from your device's files. The .logo file includes grids, guides and all project elements.")}</p>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </section>;
}