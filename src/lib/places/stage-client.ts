/**
 * イラスト地図とリアル地図の切り替え。
 * 地方まで寄ったイラストで県を押したとき、リアル地図を出す。
 */
import { PLACES_EVENTS } from "./events";

const STAGE_ID = "places-map-stage";

export function initPlacesStage() {
  const stage = document.getElementById(STAGE_ID);
  const back = stage?.querySelector<HTMLButtonElement>("[data-back-real]");
  if (!stage || !back) return;
  if (stage.dataset.ready === "true") return;
  stage.dataset.ready = "true";

  function showReal() {
    const mapEl = document.getElementById("places-leaflet-map");
    let count = 0;
    try {
      const parsed = JSON.parse(mapEl?.dataset.points ?? "[]") as unknown;
      count = Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      count = 0;
    }
    if (count === 0) return;
    stage.classList.add("is-real");
    back.hidden = false;
  }

  function showIllust() {
    stage.classList.remove("is-real");
    back.hidden = true;
  }

  document.addEventListener(PLACES_EVENTS.openRealMap, () => {
    showReal();
  });

  document.addEventListener(PLACES_EVENTS.selectPrefecture, ((event: Event) => {
    const name = (event as CustomEvent<{ prefecture?: string | null }>).detail
      ?.prefecture;
    if (!name) showIllust();
  }) as EventListener);

  back.addEventListener("click", showIllust);
}
