// Map rendering with MapLibre GL. The painted atlas is a flat image source that always covers
// the viewport (no tilt, no empty sea around it). Places are quiet markers over the artwork;
// their names appear on hover, keyboard focus or selection, so the painting stays the star.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, LngLatBoundsLike, MapMouseEvent, Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef } from "react";
import type { RouteSegment } from "@/domain/routes";
import type { LocationType, NormPoint } from "@/domain/schema";
import { markerIcon } from "./markerIcons";
import { imageBounds, imageCorners, mercatorSize, roundNorm, toLngLat, toNorm, type ImageSize } from "./coords";

// Bundlers move the library away from its worker file; point at it explicitly.
maplibregl.setWorkerUrl(workerUrl);
// Start the map's web workers as soon as this code loads, not when the first map is created.
maplibregl.prewarm();

export type CanvasPin = {
  id: string;
  name: string;
  position: NormPoint;
  visited: boolean;
  /** Not visited yet (named in the notes, or a map-only landmark). Hideable with the layers toggle. */
  namedOnly: boolean;
  /** On the map but not in the notes at all. */
  mapOnly: boolean;
  type: LocationType;
  /** A stop in the selected episode (only meaningful while the journey is shown). */
  active: boolean;
  draggable: boolean;
  stopNumbers?: number[];
  /** Second line of the hover card, e.g. "8 visits · Episodes 15–27". */
  meta?: string;
  /** Third line: the latest thing that happened here. */
  latest?: string;
};

/** Where "The Kin" token stands: the latest placed stop in view. */
export type PartyMarker = { position: NormPoint; label: string };

type Props = {
  mapKey: string;
  size: ImageSize;
  imageUrl: string | null;
  pins: CanvasPin[];
  segments: RouteSegment[];
  showJourney: boolean;
  showAllPlaces: boolean;
  /** Off: a clean view of the artwork; only the selected place keeps its pin. */
  showMarkers: boolean;
  selectedId: string | null;
  editMode: boolean;
  placing: boolean;
  onSelect: (id: string) => void;
  onMove: (id: string, p: NormPoint) => void;
  onPlace: (p: NormPoint) => void;
  fitSignal: number;
  party?: PartyMarker | null;
  /** Episode order whose legs should draw in like ink (the step just taken). */
  animateOrder?: number | null;
};

const BLANK_MAP = (size: ImageSize) =>
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.width} ${size.height}" width="${size.width}" height="${size.height}">
    <defs><pattern id="g" width="100" height="100" patternUnits="userSpaceOnUse">
      <path d="M100 0H0V100" fill="none" stroke="#d9cfb9" stroke-width="1.5"/></pattern></defs>
    <rect width="100%" height="100%" fill="#efe8d8"/><rect width="100%" height="100%" fill="url(#g)"/>
    <text x="50%" y="48%" text-anchor="middle" font-family="Georgia,serif" font-size="56" fill="#8a8578">No map artwork yet</text>
    <text x="50%" y="54%" text-anchor="middle" font-family="Georgia,serif" font-size="30" fill="#a39e90">Upload the Dirge map in Settings → Maps. This grid is not geography.</text>
  </svg>`);

type Entry = {
  marker: maplibregl.Marker;
  el: HTMLDivElement;
  mark: HTMLSpanElement;
  name: HTMLSpanElement;
  meta: HTMLSpanElement;
  latest: HTMLSpanElement;
  badge: HTMLSpanElement;
  pin: CanvasPin;
};

function buildPin(onSelect: (id: string) => void) {
  const el = document.createElement("div");
  el.className = "atlas-pin";
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  el.innerHTML = `<span class="atlas-pin__badge"></span>
    <span class="atlas-pin__mark" aria-hidden="true"></span>
    <svg class="atlas-pin__marker" viewBox="0 0 28 36" aria-hidden="true">
      <path class="atlas-pin__body" d="M14 35c-.6 0-1-.3-1.4-.9C9 28.6 2 21.4 2 13.6 2 6.9 7.4 1.5 14 1.5S26 6.9 26 13.6c0 7.8-7 15-10.6 20.5-.4.6-.8.9-1.4.9z" stroke-width="2"/>
      <circle class="atlas-pin__dot" cx="14" cy="13.5" r="4"/>
    </svg>
    <span class="atlas-pin__label"><span class="atlas-pin__name"></span><span class="atlas-pin__meta"></span><span class="atlas-pin__latest"></span></span>`;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onSelect(el.dataset.id!);
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(el.dataset.id!);
    }
  });
  return {
    el,
    mark: el.querySelector<HTMLSpanElement>(".atlas-pin__mark")!,
    name: el.querySelector<HTMLSpanElement>(".atlas-pin__name")!,
    meta: el.querySelector<HTMLSpanElement>(".atlas-pin__meta")!,
    latest: el.querySelector<HTMLSpanElement>(".atlas-pin__latest")!,
    badge: el.querySelector<HTMLSpanElement>(".atlas-pin__badge")!,
  };
}

export function MapCanvas(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const entries = useRef(new Map<string, Entry>());
  const coverZoom = useRef(0);
  const loaded = useRef(false);
  const fitRef = useRef<(animate: boolean) => void>(() => undefined);
  const latest = useRef(props);
  latest.current = props;

  // ── Create the map once per artwork ──────────────────────────────────────────
  useEffect(() => {
    const el = container.current!;
    const size = props.size;
    const bounds = imageBounds(size) as LngLatBoundsLike;
    const map = new maplibregl.Map({
      container: el,
      style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#1f4a5e" } }] },
      bounds,
      renderWorldCopies: false,
      attributionControl: false,
      // Flat atlas: no tilt, no rotation.
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 0,
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    mapRef.current = map;

    /** Zoom at which the artwork exactly covers the viewport (like CSS background-size: cover). */
    const computeCover = () => {
      const m = mercatorSize(size);
      const { clientWidth: W, clientHeight: H } = el;
      return Math.log2(Math.max(W / (512 * m.w), H / (512 * m.h)));
    };
    const fit = (animate: boolean) => {
      coverZoom.current = computeCover();
      map.setMinZoom(coverZoom.current);
      map.setMaxZoom(coverZoom.current + 3.5);
      const opts = { center: toLngLat({ x: 0.5, y: 0.5 }, size), zoom: coverZoom.current };
      if (animate) map.easeTo({ ...opts, duration: 600 });
      else map.jumpTo(opts);
    };
    fitRef.current = fit;
    // Keep the viewport inside the painting: no panning off into empty space.
    map.setMaxBounds(bounds);

    map.on("load", () => {
      fit(false);
      map.addSource("art", { type: "image", url: latest.current.imageUrl ?? BLANK_MAP(size), coordinates: imageCorners(size) });
      map.addLayer({ id: "art", type: "raster", source: "art", paint: { "raster-fade-duration": 0, "raster-resampling": "linear" } });
      map.on("sourcedata", (e) => {
        if (e.sourceId === "art" && e.isSourceLoaded) el.classList.add("atlas-ready");
      });
      map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const z = coverZoom.current;
      map.addLayer({
        id: "route-casing",
        type: "line",
        source: "routes",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#14221c",
          "line-opacity": ["*", 0.5, ["get", "t"]],
          "line-width": ["interpolate", ["linear"], ["zoom"], z, 6, z + 3, 13],
          "line-blur": 1,
        },
      });
      map.addLayer({
        id: "route",
        type: "line",
        source: "routes",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#eac76c",
          "line-opacity": ["+", 0.45, ["*", 0.55, ["get", "t"]]],
          "line-width": ["interpolate", ["linear"], ["zoom"], z, 3, z + 3, 6.5],
          "line-dasharray": [0.6, 1.6],
        },
      });
      loaded.current = true;
      syncRoutes();
      layout();
    });

    map.on("click", (e: MapMouseEvent) => {
      if (latest.current.placing) latest.current.onPlace(roundNorm(toNorm(e.lngLat, size)));
    });
    map.on("zoomend", () => layout());

    // Re-cover on resize (panel opening, rotation, window size) so no edge ever shows.
    const ro = new ResizeObserver(() => {
      map.resize();
      if (!loaded.current) return;
      const wasAtCover = map.getZoom() <= coverZoom.current + 0.01;
      coverZoom.current = computeCover();
      map.setMinZoom(coverZoom.current);
      map.setMaxZoom(coverZoom.current + 3.5);
      if (wasAtCover) map.jumpTo({ zoom: coverZoom.current });
      layout();
    });
    ro.observe(el);

    const onZoom = (e: Event) => map.easeTo({ zoom: map.getZoom() + (e as CustomEvent<number>).detail * 0.75, duration: 300 });
    window.addEventListener("atlas-zoom", onZoom);

    return () => {
      window.removeEventListener("atlas-zoom", onZoom);
      ro.disconnect();
      entries.current.forEach((e) => e.marker.remove());
      entries.current.clear();
      partyRef.current?.marker.remove();
      partyRef.current = null;
      loaded.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.mapKey, props.size.width, props.size.height]);

  // ── Artwork URL (arrives async) ─────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded.current) return;
    (map.getSource("art") as maplibregl.ImageSource | undefined)?.updateImage({
      url: props.imageUrl ?? BLANK_MAP(props.size),
      coordinates: imageCorners(props.size),
    });
  }, [props.imageUrl, props.size]);

  useEffect(() => {
    if (loaded.current && props.fitSignal > 0) fitRef.current(true);
  }, [props.fitSignal]);
  useEffect(() => {
    mapRef.current?.getCanvas().classList.toggle("atlas-placing", props.placing);
  }, [props.placing]);

  // ── Journey routes: drawn only while "Our journey" is on ────────────────────
  // The legs of the episode just stepped to draw in like ink; earlier legs are already there.
  const inkRaf = useRef(0);
  const lastInked = useRef<string>("");
  function syncRoutes() {
    const map = mapRef.current;
    if (!map || !loaded.current) return;
    const { segments, showJourney, size, animateOrder } = latest.current;
    const newest = segments.reduce((m, s) => Math.max(m, s.arrivalOrder), 0);
    const oldest = segments.reduce((m, s) => Math.min(m, s.arrivalOrder), newest);
    const fresh = showJourney && animateOrder ? segments.filter((s) => s.arrivalOrder === animateOrder) : [];
    const freshKey = fresh.map((s) => s.id).join("|");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = (t: number) => {
      (map.getSource("routes") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: showJourney
          ? segments.map((s) => {
              const a = toLngLat(s.from, size);
              const b = toLngLat(s.to, size);
              const f = fresh.includes(s) ? t : 1;
              const end: [number, number] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
              return {
                type: "Feature" as const,
                properties: { t: newest === oldest ? 1 : 0.25 + (0.75 * (s.arrivalOrder - oldest)) / (newest - oldest) },
                geometry: { type: "LineString" as const, coordinates: [a, end] },
              };
            })
          : [],
      });
    };
    cancelAnimationFrame(inkRaf.current);
    if (!fresh.length || reduce || freshKey === lastInked.current) {
      draw(1);
      return;
    }
    lastInked.current = freshKey;
    const startAt = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startAt) / 900);
      draw(1 - (1 - t) * (1 - t));
      if (t < 1) inkRaf.current = requestAnimationFrame(step);
    };
    inkRaf.current = requestAnimationFrame(step);
  }
  useEffect(syncRoutes, [props.segments, props.showJourney, props.animateOrder]);

  // ── "The Kin" token: walks to the latest stop ───────────────────────────────
  const partyRef = useRef<{ marker: maplibregl.Marker; el: HTMLDivElement } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const party = props.showJourney ? props.party : null;
    if (!party) {
      partyRef.current?.marker.remove();
      partyRef.current = null;
      return;
    }
    const to = toLngLat(party.position, props.size);
    if (!partyRef.current) {
      const el = document.createElement("div");
      el.className = "atlas-party";
      el.innerHTML = `<span class="atlas-party__flag" aria-hidden="true"></span><span class="atlas-party__text"></span>`;
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -16] }).setLngLat(to).addTo(map);
      partyRef.current = { marker, el };
    }
    const { marker, el } = partyRef.current;
    el.querySelector(".atlas-party__text")!.textContent = party.label;
    el.setAttribute("aria-label", `The Kin: ${party.label}`);
    const from = marker.getLngLat();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      marker.setLngLat(to);
      return;
    }
    const startAt = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startAt) / 900);
      const k = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      marker.setLngLat([from.lng + (to[0] - from.lng) * k, from.lat + (to[1] - from.lat) * k]);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [props.party?.position.x, props.party?.position.y, props.party?.label, props.showJourney, props.size]);


  // ── Markers ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();
    for (const pin of props.pins) {
      seen.add(pin.id);
      let e = entries.current.get(pin.id);
      if (!e) {
        const parts = buildPin((id) => latest.current.onSelect(id));
        const marker = new maplibregl.Marker({ element: parts.el, anchor: "bottom" })
          .setLngLat(toLngLat(pin.position, props.size))
          .addTo(map);
        marker.on("dragend", () => latest.current.onMove(pin.id, roundNorm(toNorm(marker.getLngLat(), latest.current.size))));
        e = { ...parts, marker, pin };
        entries.current.set(pin.id, e);
      }
      e.pin = pin;
      e.el.dataset.id = pin.id;
      if (e.pin.type !== pin.type || !e.mark.innerHTML) e.mark.innerHTML = markerIcon(pin.type);
      e.name.textContent = pin.name;
      e.meta.textContent = pin.meta ?? "";
      e.latest.textContent = pin.latest ? `“${pin.latest}”` : "";
      e.el.setAttribute("aria-label", `${pin.name}${pin.visited ? ", visited" : ", not visited"}`);
      e.el.title = "";
      e.marker.setLngLat(toLngLat(pin.position, props.size));
      e.marker.setDraggable(props.editMode && pin.draggable);
      const stops = props.showJourney ? (pin.stopNumbers ?? []) : [];
      e.badge.innerHTML = stops.slice(0, 3).map((n) => `<b>${Number(n)}</b>`).join("");
    }
    for (const [id, e] of entries.current) {
      if (!seen.has(id)) {
        e.marker.remove();
        entries.current.delete(id);
      }
    }
    layout();

    // Bring an off-screen selection into view (pin clicks are on-screen, so the view never jumps).
    if (!loaded.current) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const offscreen = (ll: maplibregl.LngLat) => {
      const p = map.project(ll);
      return p.x < 30 || p.y < 50 || p.x > w - 30 || p.y > h - 150;
    };
    const sel = props.selectedId ? entries.current.get(props.selectedId) : undefined;
    if (sel) {
      if (offscreen(sel.marker.getLngLat())) map.easeTo({ center: sel.marker.getLngLat(), duration: 700 });
      return;
    }
    // Stepping through the journey: glide to this episode's stops if they're off-screen.
    const actives = props.showJourney ? [...entries.current.values()].filter((x) => x.pin.active) : [];
    if (actives.length && actives.some((x) => offscreen(x.marker.getLngLat()))) {
      const lng = actives.reduce((s, x) => s + x.marker.getLngLat().lng, 0) / actives.length;
      const lat = actives.reduce((s, x) => s + x.marker.getLngLat().lat, 0) / actives.length;
      map.easeTo({ center: [lng, lat], duration: 900 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pins, props.selectedId, props.editMode, props.showAllPlaces, props.showMarkers, props.showJourney]);

  /**
   * Sparse by design: the selected place is a pin with its name; other places are quiet marks
   * whose names show on hover/focus; named-only places appear when asked for or zoomed in.
   */
  function layout() {
    const map = mapRef.current;
    if (!map) return;
    const { showAllPlaces, showMarkers, editMode, selectedId, showJourney } = latest.current;
    const zRel = map.getZoom() - coverZoom.current;
    for (const e of entries.current.values()) {
      const { pin } = e;
      const selected = pin.id === selectedId;
      // Every placed location shows; the layers toggle can hide the ones the Kin haven't visited.
      const visible = selected || editMode || (showMarkers && (!pin.namedOnly || showAllPlaces || zRel >= 1.4));
      const c = e.el.classList;
      c.toggle("atlas-pin--maponly", pin.mapOnly);
      c.toggle("atlas-pin--pin", selected || editMode);
      c.toggle("atlas-pin--selected", selected);
      c.toggle("atlas-pin--hidden", !visible);
      c.toggle("atlas-pin--visited", pin.visited);
      c.toggle("atlas-pin--unvisited", !pin.visited);
      c.toggle("atlas-pin--active", showJourney && pin.active);
      c.toggle("atlas-pin--editing", editMode && pin.draggable);
      e.el.tabIndex = visible ? 0 : -1;
      e.el.style.zIndex = selected ? "30" : showJourney && pin.active ? "20" : pin.visited ? "10" : "5";
    }
  }

  return <div ref={container} className="atlas-map h-full w-full" />;
}
