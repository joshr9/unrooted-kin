// Small type glyphs for map markers (castle for cities, waves for seas…). Markers are plain DOM
// elements managed by MapLibre, so each icon is drawn once off-screen with the React already in
// the bundle (no server renderer needed) and its SVG reused.
import { createElement, type ComponentType } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  Anchor,
  Castle,
  Flag,
  Home,
  Landmark,
  Mountain,
  Skull,
  Sparkles,
  Tent,
  TreePalm,
  Trees,
  Waves,
  type LucideProps,
} from "lucide-react";
import type { LocationType } from "@/domain/schema";

const BY_TYPE: Record<LocationType, ComponentType<LucideProps>> = {
  city: Castle,
  town: Home,
  village: Home,
  district: Home,
  building: Landmark,
  region: Mountain,
  wilds: Trees,
  island: TreePalm,
  landmark: Flag,
  dungeon: Skull,
  waterway: Waves,
  plane: Sparkles,
  camp: Tent,
  other: Anchor,
};

/**
 * Drawn once when this module loads (outside any React render, where flushSync is allowed),
 * then looked up synchronously by the map's markers.
 */
const ICONS = new Map<LocationType, string>();
{
  const host = document.createElement("div");
  const root = createRoot(host);
  for (const [type, Icon] of Object.entries(BY_TYPE) as [LocationType, ComponentType<LucideProps>][]) {
    flushSync(() => root.render(createElement(Icon, { size: 13, strokeWidth: 2.4, "aria-hidden": true })));
    ICONS.set(type, host.innerHTML);
  }
  root.unmount();
}

export function markerIcon(type: LocationType): string {
  return ICONS.get(type) ?? ICONS.get("other")!;
}
