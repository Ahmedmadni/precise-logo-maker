import type { LetteringItem } from "../calligraphy/model";
import { geometryBounds, unionBounds } from "../core/geometry/math";
import type { Bounds, Style, VectorObject } from "../core/geometry/types";
import { preciseGlyphBounds } from "../calligraphy/morph";

/** P13 layer/appearance helpers — pure so panel, store and tests share them. */

export const MAX_LAYER_NAME = 80;
export const MAX_FAVORITE_COLORS = 32;

export function cleanLayerName(name: string): string {
  return name.trim().slice(0, MAX_LAYER_NAME);
}

/** A locked lettering layer only accepts layer-management patches. */
export function letteringPatchAllowed(item: LetteringItem, patch: Partial<LetteringItem>): boolean {
  if (!item.locked) return true;
  return Object.keys(patch).every((key) => key === "locked" || key === "name" || key === "hidden");
}

/**
 * Duplicate a whole word group: new group id, remapped attachments and
 * live overlap-gap front references inside the group, copies unlocked.
 */
export function duplicateLetteringGroupItems(
  items: LetteringItem[],
  groupId: string,
  makeId: () => string,
  offset = 24,
): LetteringItem[] {
  const sources = items.filter((item) => item.groupId === groupId);
  if (!sources.length) return [];
  const newGroupId = makeId();
  const idMap = new Map(sources.map((item) => [item.id, makeId()]));
  return sources.map((item) => {
    const { bakedSourceIds: _baked, bakedOriginalAttachment: _attachment, ...rest } = item;
    return {
      ...rest,
      id: idMap.get(item.id)!,
      groupId: newGroupId,
      x: item.x + offset,
      y: item.y + offset,
      locked: undefined,
      name: item.name ? `${item.name} نسخة` : undefined,
      attachedToGlyphId: item.attachedToGlyphId
        ? (idMap.get(item.attachedToGlyphId) ?? item.attachedToGlyphId)
        : item.attachedToGlyphId,
      ...(item.overlapGaps
        ? {
            overlapGaps: item.overlapGaps.map((gap) => ({
              ...gap,
              id: makeId(),
              frontId: idMap.get(gap.frontId) ?? gap.frontId,
            })),
          }
        : {}),
    };
  });
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Toggle a favourite colour (case-insensitive), newest first, capped. */
export function toggleFavoriteColor(colors: string[] | undefined, color: string): string[] {
  if (!HEX.test(color)) return colors ?? [];
  const normalized = color.toLowerCase();
  const existing = (colors ?? []).filter((c) => HEX.test(c)).map((c) => c.toLowerCase());
  if (existing.includes(normalized)) return existing.filter((c) => c !== normalized);
  return [normalized, ...existing].slice(0, MAX_FAVORITE_COLORS);
}

/** Appearance clipboard payload: a detached copy of an object's style. */
export function copyAppearance(style: Style): Style {
  return {
    ...style,
    ...(style.fillGradient
      ? { fillGradient: { ...style.fillGradient, stops: style.fillGradient.stops.map((s) => ({ ...s })) } }
      : {}),
  };
}

/**
 * World bounds of the current selection (objects + lettering) for
 * zoom-to-selection. Lettering without outline geometry falls back to a
 * size box around its anchor. Returns null for an empty selection.
 */
export function selectionWorldBounds(
  objects: VectorObject[],
  lettering: LetteringItem[],
  objectIds: string[],
  letteringIds: string[],
): Bounds | null {
  const parts: Bounds[] = [];
  for (const object of objects) {
    if (!objectIds.includes(object.id)) continue;
    const b = geometryBounds(object.geometry);
    if (!Number.isFinite(b.minX)) continue;
    parts.push({
      minX: b.minX + object.transform.x,
      minY: b.minY + object.transform.y,
      maxX: b.maxX + object.transform.x,
      maxY: b.maxY + object.transform.y,
    });
  }
  for (const item of lettering) {
    if (!letteringIds.includes(item.id) || item.hidden) continue;
    const precise = preciseGlyphBounds(item);
    if (precise) {
      parts.push({
        minX: precise.x,
        minY: precise.y,
        maxX: precise.x + precise.width,
        maxY: precise.y + precise.height,
      });
    } else {
      const half = Math.max(1, item.size / 2);
      parts.push({
        minX: item.x - half,
        minY: item.y - half,
        maxX: item.x + half,
        maxY: item.y + half,
      });
    }
  }
  if (!parts.length) return null;
  const bounds = unionBounds(parts);
  return Number.isFinite(bounds.minX) ? bounds : null;
}
