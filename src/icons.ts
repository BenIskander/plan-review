const paths: Record<string, string> = {
  align: "M12 2v6m0 8v6M2 12h6m8 0h6M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M11 12h2",
  index: "M3 4h18v16H3z M10 4v16M6 8h1m-1 4h1m-1 4h1",
  settings: "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4h4v4H8zM14 10h4v4h-4zM6 16h4v4H6z",
  panel: "M3 4h18v16H3zM14 4v16M17 8h1m-1 4h1",
  measure: "M3 15 15 3l6 6L9 21zM7 11l3 3m1-7 3 3m1-7 3 3",
  folder: "M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  full: "M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5",
  back: "M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12",
  search: "M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0",
  edit: "M14 5 19 10M4 20l5-1L21 7l-5-5L4 14z",
  swipe: "M12 2v20M8 6H3v12h5M16 6h5v12h-5",
  layers: "M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5",
  focus: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  width: "M3 12h18m-14-4-4 4 4 4m10-8 4 4-4 4",
  fit: "M2 5h20v14H2zM6 9h12v6H6z",
  rotate: "M19 8A8 8 0 1 0 20 15M19 3v6h-6",
  help: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M9 9a3 3 0 1 1 5 2.2c-1 .8-2 1-2 3M12 17h.01",
  prev: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  close: "M6 6l12 12M6 18 18 6",
};
export function icon(name: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}
export function icons() {
  for (const el of document.querySelectorAll<HTMLElement>("[data-icon]"))
    el.prepend(icon(el.dataset.icon!));
}
