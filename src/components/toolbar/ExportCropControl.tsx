import { MAX_CROP_PADDING } from "../../objects/export";

interface Props {
  lang: string;
  cropToContent: boolean;
  cropPadding: number;
  onCropChange: (value: boolean) => void;
  onPaddingChange: (value: number) => void;
}

/** Shared web/mobile control: crop SVG/PNG/PDF exports to the artwork
 * bounds instead of the whole artboard, with adjustable padding. */
export function ExportCropControl({
  lang,
  cropToContent,
  cropPadding,
  onCropChange,
  onPaddingChange,
}: Props) {
  const tr = (ar: string, en: string) => (lang === "ar" ? ar : en);
  return (
    <div className="space-y-2">
      <label className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-background px-3 text-xs">
        <input
          type="checkbox"
          checked={cropToContent}
          onChange={(e) => onCropChange(e.target.checked)}
          className="h-4 w-4 accent-[var(--color-primary)]"
        />
        <span>
          {tr("قصّ لحدود المحتوى", "Crop to content bounds")}
          <span className="block text-[11px] font-normal text-muted-foreground">
            {tr(
              "يصدّر SVG وPNG وPDF بحدود العمل الفني فقط دون فراغ اللوحة؛ الخلفية إن فُعّلت تملأ منطقة القصّ",
              "Exports SVG, PNG and PDF at the artwork bounds without artboard whitespace; an enabled background fills the cropped area",
            )}
          </span>
        </span>
      </label>
      {cropToContent && (
        <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 text-xs">
          {tr("هامش حول المحتوى (px)", "Padding around content (px)")}
          <input
            type="number"
            min={0}
            max={MAX_CROP_PADDING}
            step={1}
            value={cropPadding}
            onChange={(e) => onPaddingChange(Number(e.target.value))}
            className="min-h-9 w-24 rounded-lg border border-border bg-background px-2 text-sm"
            dir="ltr"
          />
        </label>
      )}
    </div>
  );
}
