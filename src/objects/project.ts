import type { DocumentState } from "../store/studioStore";
import { combineGlyphLibrary } from "../calligraphy/glyphLibrary";
import { isValidRibbon } from "../calligraphy/ribbonJoin";
import { isValidFillGradient } from "../core/gradient";

export const PROJECT_FORMAT = "logo-grid-studio";
export const PROJECT_VERSION = 2; // v1 projects remain readable
export const AUTOSAVE_KEY = "logo-grid-studio:autosave";

export interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: number;
  savedAt: string;
  document: DocumentState;
}

export const serializeProject = (doc: DocumentState): string =>
  JSON.stringify(
    {
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      savedAt: new Date().toISOString(),
      document: doc,
    } satisfies ProjectFile,
    null,
    2,
  );

/** Parses a `.logo` payload, returning null when the shape is not recognised. */
export const parseProject = (raw: string): DocumentState | null => {
  try {
    const data = JSON.parse(raw) as Partial<ProjectFile>;
    if (data.format !== PROJECT_FORMAT || !Number.isInteger(data.version) || data.version!<1 || data.version! > PROJECT_VERSION) return null;
    const doc = data.document;
    if (!doc || !doc.artboard || !Array.isArray(doc.objects) || !Array.isArray(doc.grids)) {
      return null;
    }
    if(![doc.artboard.width,doc.artboard.height].every(n=>Number.isFinite(n)&&n>0))return null;
    if(doc.lettering!==undefined&&(!Array.isArray(doc.lettering)||doc.lettering.some(i=>!i||typeof i.id!=="string"||!["outline","text","haraka","ornament","bridge"].includes(i.kind)||![i.x,i.y,i.size,i.rotation].every(Number.isFinite)||typeof i.color!=="string")))return null;
    // Imported project text and outline payloads must not reach string-only
    // editors or SVG exporters as arrays, numbers or objects. Missing/null
    // optional legacy fields retain their existing empty-value fallback.
    if (doc.lettering?.some(item =>
      [item.text, item.pathData, item.markPathData].some(
        value => value != null && typeof value !== "string"
      )
    )) return null;
    const validPoint=(p:unknown):boolean=>!!p&&typeof p==="object"&&"x" in p&&"y" in p&&typeof p.x==="number"&&typeof p.y==="number"&&Number.isFinite(p.x)&&Number.isFinite(p.y);
    // Preserve editable calligraphic joins while rejecting malformed anchors
    // and ribbon parameters before they reach the geometry engine.
    for (const item of doc.lettering ?? []) {
      if (item.joinAnchors !== undefined) {
        const anchors = item.joinAnchors;
        if (!anchors || typeof anchors !== "object" || Array.isArray(anchors) ||
            (anchors.entry !== undefined && !validPoint(anchors.entry)) ||
            (anchors.exit !== undefined && !validPoint(anchors.exit))) return null;
      }
      if (item.name !== undefined && (typeof item.name !== "string" || item.name.length > 80)) return null;
      // Gradient fill; older projects omit it (solid colour).
      if (item.fillGradient !== undefined && !isValidFillGradient(item.fillGradient)) return null;
      if (item.locked !== undefined && typeof item.locked !== "boolean") return null;
      if (item.overlapGaps !== undefined) {
        // P08 live transparent gaps; older projects simply omit the field.
        if (!Array.isArray(item.overlapGaps) || item.overlapGaps.length > 64 ||
            item.overlapGaps.some((gap) => !gap || typeof gap !== "object" ||
              typeof gap.id !== "string" || typeof gap.frontId !== "string" ||
              !Number.isFinite(gap.width) || gap.width < 0 || gap.width > 100)) return null;
      }
      if (item.outlines !== undefined) {
        // P09 multiple outline bands; older projects omit the field.
        if (!Array.isArray(item.outlines) || item.outlines.length > 8 ||
            item.outlines.some((band) => !band || typeof band !== "object" ||
              typeof band.id !== "string" || typeof band.color !== "string" ||
              !Number.isFinite(band.width) || band.width < 0 || band.width > 100 ||
              !Number.isFinite(band.gap) || band.gap < 0 || band.gap > 100 ||
              !["outside", "center", "inside"].includes(band.position) ||
              !["round", "miter", "bevel"].includes(band.join))) return null;
      }
      if (item.ribbon !== undefined) {
        const link = item.ribbon;
        if (!link || typeof link !== "object" ||
            typeof link.sourceGlyphId !== "string" || typeof link.targetGlyphId !== "string" ||
            !isValidRibbon(link)) return null;
      }
    }
    // P15 project name; older projects omit it.
    if (doc.name !== undefined && (typeof doc.name !== "string" || doc.name.length > 80)) return null;
    if (doc.favoriteColors !== undefined &&
        (!Array.isArray(doc.favoriteColors) || doc.favoriteColors.length > 32 ||
         doc.favoriteColors.some(c => typeof c !== "string" || !/^#[0-9a-fA-F]{6}$/.test(c)))) return null;
    // Keep imported grid geometry finite and bounded before local recovery.
    // Use the same lattice budget as the square-grid renderer protection.
    const positive = (n: number): boolean => Number.isFinite(n) && n > 0;
    const bounded = (n: number, min: number, max: number): boolean =>
      Number.isFinite(n) && n >= min && n <= max;
    for (const grid of doc.grids) {
      if (!grid || typeof grid !== "object" || !validPoint(grid.origin)) return null;
      if (grid.scale !== undefined && !positive(grid.scale)) return null;
      if (grid.rotation !== undefined && !Number.isFinite(grid.rotation)) return null;
      switch (grid.kind) {
        case "square": {
          if (![grid.spacing, grid.subdivisions, grid.extent].every(positive)) return null;
          const step = grid.spacing / Math.max(1, Math.round(grid.subdivisions));
          const steps = Math.floor(grid.extent / 2 / step);
          if (!positive(step) || !bounded(steps, 0, 250)) return null;
          break;
        }
        case "isometric":
        case "triangular":
          if (![grid.spacing, grid.extent].every(positive) ||
              !bounded(Math.floor(grid.extent / 2 / Math.max(1, grid.spacing)), 0, 250)) return null;
          if (grid.kind === "isometric" && !Number.isFinite(grid.axisAngle)) return null;
          break;
        case "concentric":
          if (!bounded(grid.count, 1, 1000) || !positive(grid.radiusStep) ||
              !Number.isFinite(grid.startRadius) || grid.startRadius < 0) return null;
          break;
        case "radial":
          if (!bounded(grid.rays, 1, 1000) || !positive(grid.length) ||
              !Number.isFinite(grid.angleOffset)) return null;
          break;
        case "hexagonal":
          if (!bounded(grid.rings, 0, 100) || !positive(grid.size)) return null;
          break;
        case "golden":
          if (!bounded(grid.steps, 1, 256) || ![grid.width, grid.height].every(positive)) return null;
          break;
        case "shape":
          if (!["circle", "ellipse", "square", "rectangle", "diamond", "polygon"].includes(grid.shape) ||
              ![grid.width, grid.height].every(positive) || !bounded(grid.count, 1, 256) ||
              !bounded(grid.stepRatio, 0.05, 0.99) || !bounded(grid.sides, 3, 720)) return null;
          break;
        default:
          return null;
      }
    }
    for(const object of doc.objects){
      if(!object||typeof object.id!=="string"||typeof object.name!=="string"||!object.style||typeof object.style.stroke!=="string"||typeof object.style.fill!=="string"||!Number.isFinite(object.style.strokeWidth)||!object.geometry)return null;
      if (object.style.fillGradient !== undefined && !isValidFillGradient(object.style.fillGradient)) return null;
      // Older documents may omit unused transform metadata, but a supplied
      // transform must not carry nonnumeric coordinates into the editor.
      if (object.transform !== undefined) {
        const transform = object.transform;
        if (!transform || typeof transform !== "object" ||
            ![transform.x, transform.y, transform.rotation, transform.scaleX, transform.scaleY].every(Number.isFinite)) return null;
      }
      const g=object.geometry;
      switch(g.kind){
        case "line":if(!validPoint(g.a)||!validPoint(g.b))return null;break;
        case "arc":if(![g.startAngle,g.endAngle].every(Number.isFinite)||!validPoint(g.center)||!Number.isFinite(g.radius)||g.radius<0)return null;break;
        case "circle":if(!validPoint(g.center)||!Number.isFinite(g.radius)||g.radius<0)return null;break;
        case "path":if(!Array.isArray(g.points)||g.points.length>50000||!g.points.every(validPoint)||typeof g.closed!=="boolean"||g.cubicSegments!==undefined&&(!Array.isArray(g.cubicSegments)||g.cubicSegments.length>g.points.length||g.cubicSegments.some(seg=>seg!==null&&(!seg||!validPoint(seg.control1)||!validPoint(seg.control2)))))return null;break;
        default:return null;
      }
    }
    // Compound paths have a stricter shape contract: never restore malformed
    // inner rings into the renderer or pathfinder.
    for(const object of doc.objects){
      const geometry=object?.geometry;
      if(geometry?.kind!=="path"||geometry.holes===undefined)continue;
      const validRing=(ring:unknown):boolean=>Array.isArray(ring)&&ring.length>=3&&ring.length<=50000&&ring.every(p=>p&&typeof p==="object"&&Number.isFinite(p.x)&&Number.isFinite(p.y));
      if(!geometry.closed||!validRing(geometry.points)||!Array.isArray(geometry.holes)||geometry.holes.length>1000||!geometry.holes.every(validRing))return null;
      if(geometry.points.length+geometry.holes.reduce((sum,r)=>sum+r.length,0)>50000)return null;
    }
    // Treat a .logo file as untrusted too. A malformed bundled library
    // could otherwise enter the editor without the explicit JSON importer.
    // P10 Thuluth proportion settings; older projects omit the field.
    if (doc.thuluth !== undefined) {
      const t = doc.thuluth;
      if (!t || typeof t !== "object" || Array.isArray(t) ||
          !Number.isFinite(t.nuqtaPx) || t.nuqtaPx < 2 || t.nuqtaPx > 200 ||
          !Number.isFinite(t.alifNuqta) || t.alifNuqta < 1 || t.alifNuqta > 24 ||
          typeof t.showNuqta !== "boolean") return null;
    }
    // P11 Diwani/Jali workspace settings; older projects omit the field.
    if (doc.diwani !== undefined) {
      const d = doc.diwani;
      if (!d || typeof d !== "object" || Array.isArray(d) ||
          (d.mode !== "diwani" && d.mode !== "jali") ||
          !Number.isFinite(d.slantDeg) || d.slantDeg < -35 || d.slantDeg > 15 ||
          !Number.isFinite(d.curl) || d.curl < 0 || d.curl > 100 ||
          !Number.isFinite(d.density) || d.density < 0 || d.density > 100 ||
          typeof d.showGuides !== "boolean") return null;
    }
    // P12 Kufic/logo workspace settings; older projects omit the field.
    if (doc.kufic !== undefined) {
      const k = doc.kufic;
      if (!k || typeof k !== "object" || Array.isArray(k) ||
          (k.mode !== "square" && k.mode !== "geometric") ||
          !Number.isFinite(k.cellPx) || k.cellPx < 6 || k.cellPx > 96 ||
          !Number.isFinite(k.unitCells) || k.unitCells < 0.5 || k.unitCells > 4 ||
          !Number.isFinite(k.gapCells) || k.gapCells < 0.5 || k.gapCells > 6 ||
          typeof k.showGrid !== "boolean" || typeof k.snap !== "boolean") return null;
    }
    if (doc.glyphLibrary !== undefined &&
      (!Array.isArray(doc.glyphLibrary) || !combineGlyphLibrary([], doc.glyphLibrary))) {
      return null;
    }
    return doc as DocumentState;
  } catch {
    return null;
  }
};

const download = (content: BlobPart, type: string, filename: string): void => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};

export const downloadProject = (doc: DocumentState, filename = "design.logo"): void =>
  download(serializeProject(doc), "application/json", filename);

export const readProjectFile = async (file: File): Promise<DocumentState | null> =>
  parseProject(await file.text());

/**
 * P15: why a `.logo` payload cannot be opened, in Arabic first, so a corrupt
 * or foreign file never fails with a bare generic message. Returns null when
 * the payload parses as a valid project.
 */
export const describeProjectError = (raw: string): { ar: string; en: string } | null => {
  let data: Partial<ProjectFile>;
  try {
    data = JSON.parse(raw) as Partial<ProjectFile>;
  } catch {
    return {
      ar: "الملف تالف أو ليس ملف مشروع (.logo) صالحًا؛ لم يتغير عملك الحالي.",
      en: "The file is corrupt or not a valid .logo project; your current work is unchanged.",
    };
  }
  if (!data || typeof data !== "object" || data.format !== PROJECT_FORMAT) {
    return {
      ar: "هذا الملف ليس مشروعًا من هذا الاستوديو؛ اختر ملف (.logo) محفوظًا من هنا.",
      en: "This file is not a project from this studio; choose a .logo file saved here.",
    };
  }
  if (!Number.isInteger(data.version) || data.version! < 1) {
    return {
      ar: "بيانات إصدار المشروع تالفة؛ لم يتغير عملك الحالي.",
      en: "The project version data is corrupt; your current work is unchanged.",
    };
  }
  if (data.version! > PROJECT_VERSION) {
    return {
      ar: "حُفظ هذا المشروع بإصدار أحدث من الاستوديو؛ حدّث التطبيق ثم حاول مرة أخرى.",
      en: "This project was saved by a newer studio version; update the app and retry.",
    };
  }
  if (!parseProject(raw)) {
    return {
      ar: "بيانات المشروع تالفة أو ناقصة؛ لم يتغير عملك الحالي. جرّب نسخة احتياطية أخرى.",
      en: "The project data is corrupt or incomplete; your current work is unchanged. Try another backup.",
    };
  }
  return null;
};

export type AutosaveQuality="full"|"drawing-only"|"failed";
export const autosavePayload=(doc:DocumentState,savedAt=new Date().toISOString(),partial=false):string=>JSON.stringify({format:PROJECT_FORMAT,version:PROJECT_VERSION,savedAt,document:doc,partial});
// Check the current local snapshot before each write, including quota fallback.
// Unlike IndexedDB this is best-effort: localStorage has no atomic CAS across tabs.
function writeLocalSnapshot(payload:string):boolean {
  const storage=window.localStorage;
  const raw=storage.getItem(AUTOSAVE_KEY);
  const incoming=parsedSnapshot(payload);
  if(!incoming)return false;
  if(raw===payload)return true;
  const existing=parsedSnapshot(raw);
  if(existing&&!preferLargeSnapshot(existing,incoming))return false;
  storage.setItem(AUTOSAVE_KEY,payload);
  return true;
}
export const saveAutosave = (doc: DocumentState, payload?:string, savedAt=new Date().toISOString()): AutosaveQuality => {
  try {
    return writeLocalSnapshot(payload ?? autosavePayload(doc,savedAt))?"full":"failed";
  } catch {
    // A transient write failure should not discard the reference image.
    // Try the full payload once more before falling back to drawing-only.
    if (doc.reference != null) {
      try {
        return writeLocalSnapshot(payload ?? autosavePayload(doc,savedAt))?"full":"failed";
      } catch { /* quota or persistent storage failure */ }
    }
    // Prefer preserving the drawing if the full snapshot still cannot fit.
    // If no reference exists, a successful retry is still a complete save.
    try {
      const partial=doc.reference!=null;
      const reduced=partial?{...doc,reference:null}:doc;
      if(!writeLocalSnapshot(autosavePayload(reduced,savedAt,partial)))return "failed";
      return partial?"drawing-only":"full";
    } catch {
      return "failed";
    }
  }
};

export const loadAutosave = (): DocumentState | null => {
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_KEY);
    return raw ? parseProject(raw) : null;
  } catch {
    return null;
  }
};

export const clearAutosave = (): void => {
  try {
    window.localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* ignore */
  }
};

/**
 * Large outline projects and embedded licensed fonts can exceed localStorage's
 * quota. IndexedDB is browser/WebView-local storage, not a cloud database.
 */
const DB_NAME = "logo-grid-studio-local";
const DB_STORE = "autosave";
let dbPromise: Promise<IDBDatabase | null> | undefined;
const openLocalDb = (): Promise<IDBDatabase | null> => {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  const attempt = new Promise<IDBDatabase | null>((resolve) => {
    let settled=false;
    const finish=(db:IDBDatabase|null)=>{
      if(settled){db?.close();return;}
      settled=true;resolve(db);
    };
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      request.onsuccess = () => {
        const db=request.result;
        db.onversionchange=()=>{db.close();if(dbPromise===attempt)dbPromise=undefined;};
        db.onclose=()=>{if(dbPromise===attempt)dbPromise=undefined;};
        finish(db);
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch { finish(null); }
  });
  dbPromise=attempt;
  void attempt.then(db=>{if(!db&&dbPromise===attempt)dbPromise=undefined;});
  return attempt;
};

export const saveLargeAutosave = async (doc: DocumentState,payload=autosavePayload(doc)): Promise<boolean> => {
  const db = await openLocalDb();
  if (!db) return false;
  return await new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, "readwrite");
      const store = tx.objectStore(DB_STORE);
      let accepted = false;
      tx.oncomplete = () => resolve(accepted);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      // Read and compare inside the same readwrite transaction, so another
      // tab cannot insert a newer snapshot between the comparison and put.
      const incoming = parsedSnapshot(payload);
      if (!incoming) { tx.abort(); return; }
      const request = store.get(AUTOSAVE_KEY);
      request.onerror = () => resolve(false);
      request.onsuccess = () => {
        try {
          const raw = typeof request.result === "string" ? request.result : null;
          const existing = parsedSnapshot(raw);
          if (raw === payload) { accepted = true; return; }
          if (existing && !preferLargeSnapshot(existing, incoming)) return;
          store.put(payload, AUTOSAVE_KEY);
          accepted = true;
        } catch {
          accepted = false;
          try { tx.abort(); } catch { resolve(false); }
        }
      };
    } catch {
      resolve(false);
    }
  });
};

export interface SavedSnapshot {
  document: DocumentState;
  savedAt: string;
  partial?: boolean;
}
/** Keep successive saves ordered even when the wall clock moves backwards
 * or multiple saves happen within a single millisecond. */
export function nextAutosaveTimestamp(previous: string | undefined, now = Date.now()): string {
  const last = previous ? Date.parse(previous) : NaN;
  const maxDate = 8_640_000_000_000_000;
  const next = Number.isFinite(last) && last < maxDate ? Math.max(now, last + 1) : now;
  return new Date(next).toISOString();
}

/** Prefer complete snapshots over reduced snapshots with identical timestamps. */
export function preferLargeSnapshot(local:SavedSnapshot|null,large:SavedSnapshot|null):boolean{
  if(!large)return false;
  if(!local)return true;
  const stamp=(v:string)=>{const n=Date.parse(v);return Number.isFinite(n)?n:0;};
  return stamp(large.savedAt)>stamp(local.savedAt)||(stamp(large.savedAt)===stamp(local.savedAt)&&local.partial===true&&large.partial!==true);
}
const parsedSnapshot = (raw: string | null): SavedSnapshot | null => {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<ProjectFile>&{partial?:boolean};
    const document = parseProject(raw);
    if (!document) return null;
    return { document, savedAt: typeof data.savedAt==="string"?data.savedAt:"", partial:data.partial===true };
  } catch { return null; }
};
export const readLocalSnapshot = (): SavedSnapshot | null => {
  try { return parsedSnapshot(window.localStorage.getItem(AUTOSAVE_KEY)); }
  catch { return null; }
};
export const loadLargeAutosave = async (): Promise<SavedSnapshot | null> => {
  const db = await openLocalDb();
  if (!db) return null;
  return await new Promise((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, "readonly");
      const request = tx.objectStore(DB_STORE).get(AUTOSAVE_KEY);
      // A successful request is not proof that its transaction completed.
      // Do not restore a snapshot from a transaction that subsequently aborts.
      let raw: string | null = null;
      request.onsuccess = () => { raw = typeof request.result === "string" ? request.result : null; };
      tx.oncomplete = () => resolve(parsedSnapshot(raw));
      request.onerror = () => resolve(null);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch { resolve(null); }
  });
};
