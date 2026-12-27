import { parseProject } from "./project";

/**
 * P15 local project library: recent projects and named version snapshots.
 * Stored in localStorage next to the autosave slot; payloads are the same
 * `.logo` JSON as file export, so fonts, paths, layers, effects, outlines,
 * gaps and non-destructive edits round-trip unchanged. Oversize payloads
 * (embedded fonts / reference images) are refused instead of evicting the
 * autosave or failing silently on quota.
 */
export const RECENTS_KEY = "logo-grid-studio:recents";
export const VERSIONS_KEY = "logo-grid-studio:versions";
export const MAX_RECENTS = 8;
export const MAX_VERSIONS = 12;
/** Two rapid activations of the same unchanged save action are one snapshot. */
const VERSION_REPEAT_WINDOW_MS = 1000;
/** Per-list payload budget in characters, well under typical quotas. */
export const MAX_LIBRARY_CHARS = 2_500_000;

export interface LibraryEntry {
  id: string;
  name: string;
  savedAt: string;
  payload: string;
}
export interface VersionEntry extends LibraryEntry {
  label: string;
}
export interface LibraryStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}
export type LibraryResult =
  | { ok: true; entries: LibraryEntry[] }
  | { ok: false; reason: "too-large" | "invalid" | "storage" };

const defaultStorage = (): LibraryStorage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

export const cleanProjectName = (name: string): string =>
  name.replace(/\s+/g, " ").trim().slice(0, 80);

/** Safe `.logo` filename from a project name (Arabic names are kept). */
export const projectFilename = (name: string): string => {
  const base = cleanProjectName(name)
    .replace(/\.logo$/i, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .split("")
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join("")
    .replace(/^\.+/, "")
    .trim();
  return `${base || "design"}.logo`;
};

const isEntry = (value: unknown): value is LibraryEntry => {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<LibraryEntry>;
  return (
    typeof entry.id === "string" &&
    entry.id.length > 0 &&
    typeof entry.name === "string" &&
    typeof entry.savedAt === "string" &&
    Number.isFinite(Date.parse(entry.savedAt)) &&
    typeof entry.payload === "string" &&
    parseProject(entry.payload) !== null
  );
};

/** Corrupt or legacy-shaped library data degrades to the valid entries only. */
export const parseLibrary = <T extends LibraryEntry>(raw: string | null): T[] => {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter(isEntry) as T[];
  } catch {
    return [];
  }
};

const readList = <T extends LibraryEntry>(key: string, storage: LibraryStorage | null): T[] => {
  if (!storage) return [];
  try {
    return parseLibrary<T>(storage.getItem(key));
  } catch {
    return [];
  }
};

const writeList = (
  key: string,
  entries: LibraryEntry[],
  limit: number,
  storage: LibraryStorage | null,
): LibraryResult => {
  if (!storage) return { ok: false, reason: "storage" };
  const trimmed = [...entries];
  while (trimmed.length > limit) trimmed.pop();
  while (
    trimmed.length > 1 &&
    trimmed.reduce((sum, entry) => sum + entry.payload.length, 0) > MAX_LIBRARY_CHARS
  )
    trimmed.pop();
  if (trimmed[0] && trimmed[0].payload.length > MAX_LIBRARY_CHARS) {
    return { ok: false, reason: "too-large" };
  }
  try {
    storage.setItem(key, JSON.stringify(trimmed));
    return { ok: true, entries: trimmed };
  } catch {
    return { ok: false, reason: "storage" };
  }
};

let counter = 0;
const nextId = (now: number): string => `lib-${now.toString(36)}-${(++counter).toString(36)}`;

export const listRecents = (storage: LibraryStorage | null = defaultStorage()): LibraryEntry[] =>
  readList<LibraryEntry>(RECENTS_KEY, storage);

export const listVersions = (storage: LibraryStorage | null = defaultStorage()): VersionEntry[] =>
  readList<VersionEntry>(VERSIONS_KEY, storage).filter((entry) => typeof entry.label === "string");

/** Records (or refreshes, by name) a recent project, newest first. */
export const recordRecent = (
  name: string,
  payload: string,
  storage: LibraryStorage | null = defaultStorage(),
  now = Date.now(),
): LibraryResult => {
  const clean = cleanProjectName(name) || "تصميم بدون اسم";
  if (!parseProject(payload)) return { ok: false, reason: "invalid" };
  const rest = listRecents(storage).filter((entry) => entry.name !== clean);
  return writeList(
    RECENTS_KEY,
    [{ id: nextId(now), name: clean, savedAt: new Date(now).toISOString(), payload }, ...rest],
    MAX_RECENTS,
    storage,
  );
};

/** Saves a named version snapshot of the current project. */
export const saveVersion = (
  name: string,
  label: string,
  payload: string,
  storage: LibraryStorage | null = defaultStorage(),
  now = Date.now(),
): LibraryResult => {
  const document = parseProject(payload);
  if (!document) return { ok: false, reason: "invalid" };
  const clean = cleanProjectName(name) || "تصميم بدون اسم";
  const versions = listVersions(storage);
  const latest = versions[0];
  // serializeProject stamps each invocation with a new savedAt, so compare
  // the validated document rather than the raw envelope. A double tap must
  // not evict a distinct older version from the capped recovery history.
  const elapsed = latest ? now - Date.parse(latest.savedAt) : Infinity;
  if (latest && latest.name === clean && elapsed >= 0 && elapsed <= VERSION_REPEAT_WINDOW_MS &&
      JSON.stringify(parseProject(latest.payload)) === JSON.stringify(document)) {
    return { ok: true, entries: versions };
  }
  const entry: VersionEntry = {
    id: nextId(now),
    name: clean,
    label: cleanProjectName(label) || "إصدار محفوظ",
    savedAt: new Date(now).toISOString(),
    payload,
  };
  return writeList(VERSIONS_KEY, [entry, ...versions], MAX_VERSIONS, storage);
};

export const removeRecent = (
  id: string,
  storage: LibraryStorage | null = defaultStorage(),
): LibraryResult =>
  writeList(
    RECENTS_KEY,
    listRecents(storage).filter((entry) => entry.id !== id),
    MAX_RECENTS,
    storage,
  );

export const removeVersion = (
  id: string,
  storage: LibraryStorage | null = defaultStorage(),
): LibraryResult =>
  writeList(
    VERSIONS_KEY,
    listVersions(storage).filter((entry) => entry.id !== id),
    MAX_VERSIONS,
    storage,
  );

/** Duplicates a recent project under a «نسخة» name without touching the original. */
export const duplicateRecent = (
  id: string,
  storage: LibraryStorage | null = defaultStorage(),
  now = Date.now(),
): LibraryResult => {
  const source = listRecents(storage).find((entry) => entry.id === id);
  if (!source) return { ok: false, reason: "invalid" };
  return recordRecent(`${source.name} نسخة`, source.payload, storage, now);
};
