/**
 * イラスト日本地図。
 * 全国の枠が基準。県を押すとその地方（近畿など）まで寄る。
 * 寄ったあとに押した県で詳しい地図。余白を押すと最初の全国枠に戻る。
 */
import { JAPAN_MAP_REGIONS } from "../../data/japan-map-anchors";
import { PLACES_EVENTS } from "./events";

type ViewBox = [number, number, number, number];
type Mode = "national" | "region";

function officialName(title: string) {
  const short = title.split(" / ")[0]?.trim() ?? title;
  if (short === "北海道") return "北海道";
  if (short === "東京") return "東京都";
  if (short === "大阪") return "大阪府";
  if (short === "京都") return "京都府";
  if (/[都道府県]$/.test(short)) return short;
  return `${short}県`;
}

function parseCounts(raw: string | undefined) {
  const counts = new Map<string, number>();
  if (!raw) return counts;
  try {
    const parsed = JSON.parse(raw) as Record<string, number>;
    for (const [key, value] of Object.entries(parsed)) counts.set(key, value);
  } catch {
    /* 件数なし */
  }
  return counts;
}

function svgPointBox(el: SVGGraphicsElement, svg: SVGSVGElement) {
  const local = el.getBBox();
  const elCtm = el.getScreenCTM();
  const svgCtm = svg.getScreenCTM();
  if (!elCtm || !svgCtm) return null;
  const toSvg = svgCtm.inverse().multiply(elCtm);
  const point = svg.createSVGPoint();
  const corners = [
    [local.x, local.y],
    [local.x + local.width, local.y],
    [local.x, local.y + local.height],
    [local.x + local.width, local.y + local.height],
  ].map(([x, y]) => {
    point.x = x;
    point.y = y;
    return point.matrixTransform(toSvg);
  });
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return {
    x: x0,
    y: y0,
    width: Math.max(...xs) - x0,
    height: Math.max(...ys) - y0,
  };
}

type MapBox = { x: number; y: number; width: number; height: number };

const SVG_NS = "http://www.w3.org/2000/svg";

/** 離島までの隙間。これより離れた破片は、中心や拡大範囲に入れない。 */
const MAINLAND_GAP = 40;

function boxGap(a: MapBox, b: MapBox) {
  const dx = Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
  const dy = Math.max(0, b.y - (a.y + a.height), a.y - (b.y + b.height));
  return Math.hypot(dx, dy);
}

function pieceBoxes(group: SVGGraphicsElement, svg: SVGSVGElement) {
  const pieces: SVGGeometryElement[] = [];
  const temps: SVGElement[] = [];
  for (const node of group.querySelectorAll("path, polygon, polyline")) {
    if (!(node instanceof SVGGeometryElement)) continue;
    if (node instanceof SVGPathElement) {
      const parts = (node.getAttribute("d") ?? "")
        .trim()
        .split(/(?=M)/i)
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length <= 1) {
        pieces.push(node);
        continue;
      }
      for (const part of parts) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", part);
        group.append(path);
        pieces.push(path);
        temps.push(path);
      }
      continue;
    }
    pieces.push(node);
  }

  const boxes = pieces
    .map((piece) => svgPointBox(piece, svg))
    .filter((box): box is MapBox => Boolean(box));
  for (const temp of temps) temp.remove();
  return boxes;
}

/** 一番大きい陸地と、そこにくっついている範囲。離島は外す。 */
function mainlandBox(boxes: MapBox[]) {
  if (boxes.length === 0) return null;
  let seed = 0;
  let seedArea = 0;
  boxes.forEach((box, index) => {
    const area = box.width * box.height;
    if (area > seedArea) {
      seed = index;
      seedArea = area;
    }
  });
  const kept = [boxes[seed]];
  const rest = boxes.filter((_, index) => index !== seed);
  let grew = true;
  while (grew) {
    grew = false;
    for (let index = rest.length - 1; index >= 0; index -= 1) {
      const box = rest[index];
      if (!kept.some((item) => boxGap(item, box) <= MAINLAND_GAP)) continue;
      kept.push(box);
      rest.splice(index, 1);
      grew = true;
    }
  }
  return unionBoxes(kept);
}

function unionBoxes(
  boxes: { x: number; y: number; width: number; height: number }[],
) {
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.width));
  const y1 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** 地方の本体を正方形に収める。全国枠（1000×1000）と同じ比率のまま寄る。 */
function frameOf(box: MapBox): ViewBox {
  const pad = 0.28;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const size = Math.max(box.width * (1 + pad * 2), box.height * (1 + pad * 2), 160);
  return [cx - size / 2, cy - size / 2, size, size];
}

export function initDistributionMap() {
  const root = document.getElementById("japan-dist");
  if (!root || root.dataset.ready === "true") return;
  root.dataset.ready = "true";

  const svg = root.querySelector("svg");
  const labelLayer = root.querySelector<HTMLElement>("[data-labels]");
  if (!(svg instanceof SVGSVGElement) || !labelLayer) return;

  const counts = parseCounts(root.dataset.counts);
  const regionByPref = new Map<string, (typeof JAPAN_MAP_REGIONS)[number]>();
  for (const region of JAPAN_MAP_REGIONS) {
    for (const pref of region.prefectures) regionByPref.set(pref, region);
  }

  const prefEls = new Map<string, SVGGraphicsElement>();
  for (const group of svg.querySelectorAll<SVGGElement>(".prefecture")) {
    const title = group.querySelector("title")?.textContent ?? "";
    const name = officialName(title);
    group.dataset.pref = name;
    prefEls.set(name, group);
    if ((counts.get(name) ?? 0) > 0) group.classList.add("has-count");
    group.addEventListener("click", (event) => {
      event.stopPropagation();
      onPrefClick(name);
    });
  }

  const initial = (svg.getAttribute("viewBox") ?? "0 0 1000 1000")
    .split(/\s+/)
    .map(Number) as ViewBox;
  let mode: Mode = "national";
  let currentRegionId: string | null = null;
  let selectedPref: string | null = null;
  let animating = false;
  const prefBoxes = new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >();

  function readViewBox(): ViewBox {
    const parts = (svg.getAttribute("viewBox") ?? initial.join(" "))
      .split(/\s+/)
      .map(Number);
    return [parts[0], parts[1], parts[2], parts[3]];
  }

  function cacheBoxes() {
    for (const [name, el] of prefEls) {
      const box = mainlandBox(pieceBoxes(el, svg)) ?? svgPointBox(el, svg);
      if (box) prefBoxes.set(name, box);
    }
  }

  function framePoint(x: number, y: number) {
    const [vx, vy, vw, vh] = readViewBox();
    return { x: (x - vx) / vw, y: (y - vy) / vh };
  }

  function animateViewBox(to: ViewBox) {
    const from = readViewBox();
    const started = performance.now();
    animating = true;
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / 420);
      const e = 1 - (1 - t) ** 3;
      const next = from.map((value, index) => value + (to[index] - value) * e);
      svg.setAttribute("viewBox", next.join(" "));
      placeLabels();
      if (t < 1) requestAnimationFrame(step);
      else animating = false;
    };
    requestAnimationFrame(step);
  }

  function markActive() {
    for (const [pref, el] of prefEls) {
      el.classList.toggle("is-on", mode === "region" && pref === selectedPref);
    }
  }

  function setPrefecture(name: string | null) {
    selectedPref = name;
    document.dispatchEvent(
      new CustomEvent(PLACES_EVENTS.selectPrefecture, {
        detail: { prefecture: name },
      }),
    );
    markActive();
  }

  function setHot(name: string | null) {
    const region = name ? regionByPref.get(name) : undefined;
    for (const [pref, el] of prefEls) {
      const regionHot =
        mode === "national" && Boolean(region?.prefectures.includes(pref));
      const prefHot = mode === "region" && pref === name;
      el.classList.toggle("is-region-hot", regionHot);
      el.classList.toggle("is-pref-hot", prefHot);
    }
  }

  function placeLabels() {
    const frame = svg.getBoundingClientRect();
    if (frame.width === 0) return;
    labelLayer.replaceChildren();
    const items: { name: string; count: number; x: number; y: number }[] = [];

    if (mode === "national") {
      for (const region of JAPAN_MAP_REGIONS) {
        const count = region.prefectures.reduce(
          (sum, pref) => sum + (counts.get(pref) ?? 0),
          0,
        );
        if (count === 0) continue;
        const boxes = region.prefectures
          .map((pref) => prefBoxes.get(pref))
          .filter((box): box is NonNullable<typeof box> => Boolean(box));
        if (boxes.length === 0) continue;
        const union = unionBoxes(boxes);
        const point = framePoint(
          union.x + union.width / 2,
          union.y + union.height / 2,
        );
        items.push({
          name: region.name,
          count,
          x: point.x,
          y: point.y,
        });
      }
    } else {
      const region = JAPAN_MAP_REGIONS.find((item) => item.id === currentRegionId);
      if (!region) return;
      for (const pref of region.prefectures) {
        const count = counts.get(pref) ?? 0;
        if (count === 0) continue;
        const box = prefBoxes.get(pref);
        if (!box) continue;
        const point = framePoint(box.x + box.width / 2, box.y + box.height / 2);
        items.push({
          name: pref.replace(/[都道府県]$/, ""),
          count,
          x: point.x,
          y: point.y,
        });
      }
    }

    for (const item of items) {
      const node = document.createElement("div");
      node.className = "japan-map-label";
      node.style.left = `${item.x * 100}%`;
      node.style.top = `${item.y * 100}%`;
      const count = document.createElement("span");
      count.className = "japan-map-label__count";
      count.textContent = String(item.count);
      const name = document.createElement("span");
      name.className = "japan-map-label__name";
      name.textContent = item.name;
      node.append(count, name);
      labelLayer.append(node);
    }
  }

  function showNational() {
    mode = "national";
    currentRegionId = null;
    selectedPref = null;
    root.dataset.view = "national";
    setHot(null);
    markActive();
    animateViewBox(initial);
  }

  function zoomRegion(regionId: string) {
    const region = JAPAN_MAP_REGIONS.find((item) => item.id === regionId);
    if (!region) return;
    const boxes = region.prefectures
      .map((pref) => prefBoxes.get(pref))
      .filter((box): box is NonNullable<typeof box> => Boolean(box));
    if (boxes.length === 0) return;
    mode = "region";
    currentRegionId = regionId;
    selectedPref = null;
    root.dataset.view = "region";
    setHot(null);
    markActive();
    animateViewBox(frameOf(unionBoxes(boxes)));
  }

  function onPrefClick(name: string) {
    if (animating) return;
    if (prefBoxes.size === 0) cacheBoxes();
    const region = regionByPref.get(name);
    if (!region) return;
    if (!document.getElementById("places-map-stage")) {
      if ((counts.get(name) ?? 0) === 0) return;
      setPrefecture(name);
      scrollToList();
      return;
    }
    const inThisRegion = mode === "region" && currentRegionId === region.id;
    if (!inThisRegion) {
      const regionCount = region.prefectures.reduce(
        (sum, pref) => sum + (counts.get(pref) ?? 0),
        0,
      );
      if (regionCount === 0) return;
      zoomRegion(region.id);
      return;
    }
    if ((counts.get(name) ?? 0) === 0) return;
    document.dispatchEvent(
      new CustomEvent(PLACES_EVENTS.openRealMap, {
        detail: { prefecture: name },
      }),
    );
  }

  function scrollToList() {
    const list = document.getElementById("place-results");
    if (!list) return;
    const rect = list.getBoundingClientRect();
    window.scrollTo({
      top: Math.max(0, rect.top + window.scrollY - 96),
      behavior: "smooth",
    });
  }

  svg.addEventListener("click", (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest(".prefecture")) return;
    if (mode === "national" || animating) return;
    showNational();
  });

  svg.addEventListener("mouseover", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const group = target.closest<SVGGElement>(".prefecture");
    setHot(group?.dataset.pref ?? null);
  });

  svg.addEventListener("mouseout", (event) => {
    const next = event.relatedTarget;
    if (next instanceof Element && svg.contains(next) && next.closest(".prefecture")) {
      return;
    }
    setHot(null);
  });

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest(".place-clear-btn")) return;
    selectedPref = null;
    markActive();
  });

  root.dataset.view = "national";
  requestAnimationFrame(() => {
    cacheBoxes();
    placeLabels();
  });
  window.addEventListener("resize", placeLabels);
}
