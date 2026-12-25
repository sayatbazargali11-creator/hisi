/** PDF бетінің бұрышы, масштабы мен canvas тығыздығы: таза есеп (браузерсіз тексеріледі, tests/pdf.test.ts). */
export type Turn = 0 | 90 | 180 | 270;
export const nextTurn = (t: Turn): Turn => (((t + 90) % 360) as Turn);
export const isTurn = (x: unknown): x is Turn => x === 0 || x === 90 || x === 180 || x === 270;
/**
 * Беттің соңғы бұрышы: файлдың өз /Rotate мәні + оқушының бұрғаны.
 * pdf.js-ке берілген rotation /Rotate-тің үстіне қосылмайды, оның орнына қолданылады. Сондықтан екеуі осында бір-ақ рет қосылады, CSS canvas-ты бұрмайды.
 */
export const pageTurn = (own: number, turn: number): number => (((own + turn) % 360) + 360) % 360;

/** Масштаб: 1 — беттің ені терезенің еніне дәл сыяды. */
export const ZOOM = { min: 0.5, max: 4, step: 0.25 } as const;
export const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(z * 100) / 100));
export const zoomIn = (z: number) => clampZoom((Math.floor(z / ZOOM.step + 1e-6) + 1) * ZOOM.step);
export const zoomOut = (z: number) => clampZoom((Math.ceil(z / ZOOM.step - 1e-6) - 1) * ZOOM.step);
/** CSS пиксель / PDF нүктесі. base — бұрылған беттің 1 масштабтағы ені, room — контейнердің нақты бос ені. */
export const fitScale = (base: number, room: number, zoom = 1) => Math.max(0.05, (Math.max(1, room) / Math.max(1, base)) * zoom);

/** Телефон браузері (iOS Safari) бұдан үлкен canvas-ты бос көрсетеді. */
export const MAX_PIXELS = 16_000_000;
/** Canvas-тың бір CSS пиксельге келетін нүктесі: экран тығыздығы, бірақ 2-ден және жалпы шектен аспайды. Беттің CSS өлшеміне әсер етпейді. */
export const density = (cssW: number, cssH: number, dpr: number) => Math.min(2, dpr > 0 ? dpr : 1, Math.sqrt(MAX_PIXELS / Math.max(1, cssW * cssH)));
