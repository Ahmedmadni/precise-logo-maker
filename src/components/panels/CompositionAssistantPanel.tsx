import { useMemo, useState } from "react";
import { useStudio } from "../../store/studioStore";
import { compositionSuggestions, softenSuggestion } from "../../ai/composition-suggestions";

const btn =
  "min-h-11 flex-1 rounded-lg border border-border bg-secondary px-2 text-xs text-foreground hover:bg-accent disabled:opacity-40";
const primaryBtn =
  "min-h-11 flex-1 rounded-lg bg-primary px-2 text-xs font-semibold text-primary-foreground disabled:opacity-40";

/**
 * P17 — composition assistant. Deterministic local geometric rules over the
 * current glyph bounds: no external model, no API key, no data leaves the
 * device, and nothing is applied silently — every suggestion is accepted,
 * softened or rejected by the designer, acceptance is one undo entry, and
 * the result stays editable vector glyphs. Manual design remains the base;
 * the existing server "AI construction" dialog stays website-only.
 */
export function CompositionAssistantPanel() {
  const doc = useStudio((s) => s.doc);
  const updateMany = useStudio((s) => s.updateLetteringMany);
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [strength, setStrength] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState("");

  const items = useMemo(() => doc.lettering ?? [], [doc.lettering]);
  const suggestions = useMemo(
    () =>
      compositionSuggestions(items, doc.artboard).filter(
        (suggestion) => !dismissed.has(suggestion.id),
      ),
    [items, doc.artboard, dismissed],
  );
  const glyphCount = items.filter((item) => item.kind === "outline" && !item.hidden).length;

  const accept = (id: string) => {
    const suggestion = suggestions.find((entry) => entry.id === id);
    if (!suggestion) return;
    const entries = softenSuggestion(suggestion, items, (strength[id] ?? 100) / 100);
    updateMany(entries, `Composition suggestion: ${suggestion.kind}`);
    setDismissed((previous) => new Set(previous).add(id));
    setNotice(
      `طُبّق اقتراح «${suggestion.title}» — تراجع واحد يعيده، والحروف ما زالت مسارات قابلة للتحرير.`,
    );
  };

  return (
    <section className="space-y-3" dir="rtl">
      <p className="rounded-xl border border-border bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">
        مساعد قواعد هندسية محلي يحلّل حدود حروفك الحالية على جهازك: لا نموذج ذكاء خارجي، ولا مفاتيح،
        ولا تُرسل بياناتك لأي مكان، ويعمل دون اتصال. الاقتراحات لا تُطبق أبدًا دون قبولك، ويمكنك
        تخفيف قوتها أو رفضها، والتصميم اليدوي يبقى الأساس. (إنشاء تركيب من وصف نصي في «رسم» خدمة
        موقع منفصلة.)
      </p>

      {glyphCount === 0 && (
        <div className="rounded-xl border border-dashed border-primary/30 bg-primary/5 px-4 py-6 text-center">
          <h3 className="text-sm font-semibold">لا حروف لتحليلها بعد</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            اكتب كلمة وحوّلها لمسارات من «كتابة»، ثم عد هنا لاقتراحات التوازن والتوزيع والتداخل
            والفراغات والاستطالة والألوان.
          </p>
          <button
            type="button"
            onClick={() => setSection("text")}
            className="mt-4 min-h-11 rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground"
          >
            فتح كتابة
          </button>
        </div>
      )}

      {glyphCount > 0 && suggestions.length === 0 && (
        <p className="rounded-xl border border-border p-3 text-xs leading-5 text-muted-foreground">
          لا اقتراحات الآن: التركيب متوازن ضمن حدود القياس الحالية، أو رفضت الاقتراحات المعروضة.
          حرّك حرفًا وستُعاد الحسابات فورًا.
        </p>
      )}

      {suggestions.map((suggestion) => (
        <article key={suggestion.id} className="space-y-2 rounded-xl border border-border p-3">
          <h3 className="text-sm font-semibold">{suggestion.title}</h3>
          <p className="text-xs leading-5 text-muted-foreground">{suggestion.reason}</p>
          {suggestion.adjustable && (
            <label className="flex items-center gap-2 text-xs">
              قوة التطبيق
              <input
                type="range"
                min={25}
                max={100}
                step={5}
                value={strength[suggestion.id] ?? 100}
                onChange={(event) =>
                  setStrength((previous) => ({
                    ...previous,
                    [suggestion.id]: Number(event.target.value),
                  }))
                }
                className="flex-1"
                aria-label={`قوة تطبيق ${suggestion.title}`}
              />
              <span className="w-10 text-center">{strength[suggestion.id] ?? 100}٪</span>
            </label>
          )}
          <div className="flex gap-2">
            <button type="button" className={primaryBtn} onClick={() => accept(suggestion.id)}>
              قبول وتطبيق
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => setDismissed((previous) => new Set(previous).add(suggestion.id))}
            >
              رفض
            </button>
          </div>
        </article>
      ))}

      {notice && (
        <p role="status" className="text-xs leading-5 text-muted-foreground">
          {notice}
        </p>
      )}
    </section>
  );
}
