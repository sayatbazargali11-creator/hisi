import assert from "node:assert/strict";
import { test } from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { MAX_PIXELS, type Turn, ZOOM, clampZoom, density, fitScale, isTurn, nextTurn, pageTurn, zoomIn, zoomOut } from "@/lib/ai/fit";

/* PDF беттерінің бұрышы мен масштабы. Файл осы жерде жасалады: төрт беті де A4, бірақ /Rotate мәні 0, 90, 180, 270. */

const W = 595, H = 842, ANGLES = [0, 90, 180, 270] as const;

/** Төрт беттік ең қарапайым PDF: xref кестесі мен бұрыштары дәл. */
function rotatedPdf(): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count 4 /Kids [${ANGLES.map((_, i) => `${3 + i} 0 R`).join(" ")}] >>`,
    ...ANGLES.map((r) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Rotate ${r} /Resources << >> >>`),
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}

test("файлдағы /Rotate бір-ақ рет қолданылады: 0°, 90°, 180°, 270° беттері тік шығады", async () => {
  const doc = await getDocument({ data: rotatedPdf(), verbosity: 0 }).promise;
  for (const [i, own] of ANGLES.entries()) {
    const page = await doc.getPage(i + 1);
    assert.equal(page.rotate, own);
    // Оқушы бұрмаса, pdf.js-тің өз көрінісімен бірдей: екінші рет қосылмайды, түсіп те қалмайды
    const usual = page.getViewport({ scale: 1 }), ours = page.getViewport({ scale: 1, rotation: pageTurn(page.rotate, 0) });
    assert.deepEqual(ours.transform, usual.transform, `${own}°`);
    assert.deepEqual([ours.width, ours.height], own % 180 ? [H, W] : [W, H]);
    // Оқушы бұрған сайын дәл 90°-қа жылжиды, төрт рет бұрса, бастапқы қалпына келеді
    let turn: Turn = 0;
    for (let k = 1; k <= 4; k++) {
      turn = nextTurn(turn);
      const v = page.getViewport({ scale: 1, rotation: pageTurn(page.rotate, turn) });
      assert.equal(v.rotation, (own + 90 * k) % 360);
      assert.deepEqual([v.width, v.height], (own + 90 * k) % 180 ? [H, W] : [W, H]);
    }
    assert.equal(turn, 0);
  }
  await doc.loadingTask.destroy();
});

test("бастапқы масштаб контейнердің нақты еніне тең, бұрылған бетте де бет экраннан шықпайды", async () => {
  const doc = await getDocument({ data: rotatedPdf(), verbosity: 0 }).promise;
  for (const room of [288, 328, 398, 720, 1100]) for (const i of [1, 2, 3, 4]) {
    const page = await doc.getPage(i), rotation = pageTurn(page.rotate, 0);
    const base = page.getViewport({ scale: 1, rotation }).width;
    const v = page.getViewport({ scale: fitScale(base, room), rotation });
    assert.ok(Math.abs(v.width - room) < 0.01, `${room}px, ${i}-бет: ${v.width}`);
    // Экран бұрылса не панель ашылса, жаңа енге қайта есептеледі, таңдалған масштаб сақталады
    assert.ok(Math.abs(page.getViewport({ scale: fitScale(base, room * 2, 1.5), rotation }).width - room * 3) < 0.01);
  }
  await doc.loadingTask.destroy();
});

test("canvas тығыздығы CSS өлшеміне әсер етпейді және iOS шегінен аспайды", () => {
  assert.equal(density(360, 509, 1), 1);
  assert.equal(density(360, 509, 3), 2, "2-ден артық тығыздық жадты босқа алады");
  assert.equal(density(360, 509, 0), 1);
  for (const [w, h] of [[2400, 3400], [4000, 5657], [6000, 8000]]) { const d = density(w, h, 3); assert.ok(w * d * (h * d) <= MAX_PIXELS + 1, `${w}×${h}`); assert.ok(d > 0); }
});

test("үлкейту мен кішірейту қадамы, шектері және бұрыш мәндері", () => {
  assert.equal(zoomIn(1), 1.25); assert.equal(zoomOut(1), 0.75); assert.equal(zoomIn(1.1), 1.25); assert.equal(zoomOut(1.1), 1);
  let z = 1; for (let i = 0; i < 30; i++) z = zoomIn(z); assert.equal(z, ZOOM.max);
  for (let i = 0; i < 30; i++) z = zoomOut(z); assert.equal(z, ZOOM.min);
  assert.equal(clampZoom(99), ZOOM.max); assert.equal(clampZoom(0), ZOOM.min);
  assert.equal(pageTurn(270, 180), 90); assert.equal(pageTurn(-90, 0), 270); assert.equal(pageTurn(360, 0), 0);
  assert.ok(isTurn(270)); assert.ok(!isTurn(45)); assert.ok(!isTurn("90"));
});
