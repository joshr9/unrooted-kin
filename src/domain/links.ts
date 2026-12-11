// Links into the app that outlived a move. The map was the home page until the "Where we left
// off" page took "/": links shared then ("/?loc=fallcrest", "/?journey=1&t=through&ep=ep-45")
// still open the map.

/** Query keys only the map reads. */
const MAP_KEYS = ["loc", "journey", "t", "ep", "map"] as const;

/** A "/" link whose query is for the map, so it belongs at "/map". */
export function isLegacyMapLink(search: string): boolean {
  const params = new URLSearchParams(search);
  return MAP_KEYS.some((k) => params.has(k));
}
