import { describe, expect, it } from "vitest";
import { describeProjectError, parseProject, serializeProject } from "./project";
import {
  duplicateRecent,
  listRecents,
  listVersions,
  MAX_LIBRARY_CHARS,
  MAX_RECENTS,
  projectFilename,
  recordRecent,
  removeRecent,
  removeVersion,
  saveVersion,
  type LibraryStorage,
} from "./projectLibrary";
import type { DocumentState } from "../store/studioStore";

const doc = {
  name: "شعار الأسطول",
  artboard: { width: 100, height: 100, unit: "px", background: "#ffffff" },
  objects: [],
  grids: [],
  lettering: [],
  reference: null,
} as unknown as DocumentState;
const payload = serializeProject(doc);

const memoryStorage = (): LibraryStorage & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
};

describe("P15 project library", () => {
  it("records recents newest-first, refreshes by name and caps the list", () => {
    const storage = memoryStorage();
    for (let i = 0; i < MAX_RECENTS + 3; i++) {
      expect(recordRecent(`مشروع ${i}`, payload, storage, 1000 + i).ok).toBe(true);
    }
    const recents = listRecents(storage);
    expect(recents).toHaveLength(MAX_RECENTS);
    expect(recents[0]!.name).toBe(`مشروع ${MAX_RECENTS + 2}`);
    recordRecent(recents[2]!.name, payload, storage, 9999);
    expect(listRecents(storage)[0]!.name).toBe(recents[2]!.name);
    expect(listRecents(storage)).toHaveLength(MAX_RECENTS);
  });

  it("round-trips the full project payload including its name", () => {
    const storage = memoryStorage();
    recordRecent("شعار الأسطول", payload, storage);
    const restored = parseProject(listRecents(storage)[0]!.payload);
    expect(restored?.name).toBe("شعار الأسطول");
  });

  it("saves, lists and removes version snapshots", () => {
    const storage = memoryStorage();
    expect(saveVersion("شعار", "قبل التعديل", payload, storage, 2000).ok).toBe(true);
    const versions = listVersions(storage);
    expect(versions[0]!).toMatchObject({ name: "شعار", label: "قبل التعديل" });
    removeVersion(versions[0]!.id, storage);
    expect(listVersions(storage)).toEqual([]);
  });

  it("duplicates a recent without touching the original and removes entries", () => {
    const storage = memoryStorage();
    recordRecent("أصل", payload, storage, 3000);
    const original = listRecents(storage)[0]!;
    expect(duplicateRecent(original.id, storage, 4000).ok).toBe(true);
    expect(listRecents(storage).map((e) => e.name)).toEqual(["أصل نسخة", "أصل"]);
    removeRecent(original.id, storage);
    expect(listRecents(storage).map((e) => e.name)).toEqual(["أصل نسخة"]);
  });

  it("refuses oversize and invalid payloads instead of evicting silently", () => {
    const storage = memoryStorage();
    const huge = serializeProject({ ...doc, customThuluthFont: "x".repeat(MAX_LIBRARY_CHARS) });
    expect(recordRecent("كبير", huge, storage)).toEqual({ ok: false, reason: "too-large" });
    expect(recordRecent("فاسد", "{nope", storage)).toEqual({ ok: false, reason: "invalid" });
    expect(listRecents(storage)).toEqual([]);
  });

  it("degrades corrupt library storage to valid entries only", () => {
    const storage = memoryStorage();
    storage.setItem("logo-grid-studio:recents", "{corrupt");
    expect(listRecents(storage)).toEqual([]);
    storage.setItem(
      "logo-grid-studio:recents",
      JSON.stringify([
        { id: "a", name: "سليم", savedAt: new Date(1000).toISOString(), payload },
        { id: "b", name: "فاسد", savedAt: new Date(1000).toISOString(), payload: "{bad" },
        null,
      ]),
    );
    expect(listRecents(storage).map((e) => e.id)).toEqual(["a"]);
  });

  it("builds safe .logo filenames keeping Arabic names", () => {
    expect(projectFilename("شعار الأسطول")).toBe("شعار الأسطول.logo");
    expect(projectFilename("a/b:c.logo")).toBe("a-b-c.logo");
    expect(projectFilename("   ")).toBe("design.logo");
  });
});

describe("P15 project error messages", () => {
  it("distinguishes corrupt, foreign, newer-version and damaged projects in Arabic", () => {
    expect(describeProjectError("{nope")?.ar).toContain("تالف");
    expect(describeProjectError(JSON.stringify({ format: "other", version: 1 }))?.ar).toContain(
      "ليس مشروعًا",
    );
    expect(
      describeProjectError(
        JSON.stringify({
          format: "logo-grid-studio",
          version: 99,
          document: doc,
        }),
      )?.ar,
    ).toContain("إصدار أحدث");
    expect(
      describeProjectError(
        JSON.stringify({
          format: "logo-grid-studio",
          version: 2,
          document: { objects: [] },
        }),
      )?.ar,
    ).toContain("تالفة أو ناقصة");
    expect(describeProjectError(payload)).toBeNull();
  });

  it("keeps older projects without a name readable and rejects malformed names", () => {
    const legacy = JSON.stringify({
      format: "logo-grid-studio",
      version: 1,
      document: { artboard: { width: 10, height: 10 }, objects: [], grids: [] },
    });
    expect(parseProject(legacy)).not.toBeNull();
    const badName = JSON.stringify({
      format: "logo-grid-studio",
      version: 2,
      document: { ...doc, name: 42 },
    });
    expect(parseProject(badName)).toBeNull();
  });
});
