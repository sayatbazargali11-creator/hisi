import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { PAGE, type Shape, measure } from "@/lib/cert";
import { certPdf } from "@/lib/cert-pdf";
import { diplomaShapes } from "@/lib/diploma";
import { DEGREES, type Diploma } from "@/lib/olympiad";

const T = Date.UTC(2026, 11, 20, 9);
const links = { site: "https://historica-platform.vercel.app", verify: "https://historica-platform.vercel.app/cert/HST-2026-7BMJ-X55V" };
const base: Diploma = { code: "HST-2026-7BMJ-X55V", at: T, startAt: T - 3_600_000, nick: "Ару_тест", grade: "11-сынып", title: "Тәуелсіз Қазақстан", degree: "i", place: 1, of: 37, got: 15, max: 15 };
const LONG = "Қазақ хандығының құрылуы және Керей мен Жәнібек хандардың сыртқы, ішкі саясаты мен Әбілқайыр хандығымен күресі";
const texts = (shapes: Shape[]) => shapes.flatMap((x) => (x.k === "text" ? [x] : []));

test("диплом: мәтін ішкі жиектен шықпайды, ұзын атау мен аты-жөні кішірейеді", () => {
  for (const degree of DEGREES) {
    for (const [name, title] of [["", base.title], ["Әбдірова Аружан Серікқызы", LONG], ["Абдрахманова-Жанкелдиева Айгерім-Нұрсұлу Серікболатқызы 😀", LONG]]) {
      const shapes = diplomaShapes({ ...base, degree, title, place: 118, of: 1204, got: 147, max: 150 }, name, links);
      for (const x of texts(shapes)) {
        assert.ok(!/\{|undefined|NaN/.test(x.s), x.s);
        if (x.rot !== undefined) continue; // мөрдегі доға жазуы — төменде тексеріледі
        const w = measure(x.s, x.face, x.size), left = x.align === "l" ? x.x : x.align === "c" ? x.x - w / 2 : x.x - w;
        assert.ok(left >= 62 && left + w <= PAGE.w - 62 && x.y > 62 && x.y < PAGE.h - 62, `${degree} ${x.s}: ${left.toFixed(1)}..${(left + w).toFixed(1)} @${x.y}`);
      }
      for (const x of shapes) if (x.k === "path") assert.ok(!/NaN|undefined/.test(x.d), "path");
      // Мөрдің доға жазуы мөр шеңберінің ішінде
      const arc = texts(shapes).filter((x) => x.rot !== undefined);
      assert.ok(arc.length > 20);
      const cx = arc.reduce((a, x) => a + x.x, 0) / arc.length;
      for (const x of arc) assert.ok(Math.abs(x.x - cx) < 60, x.s);
      const qr = shapes.filter((x) => x.k === "qr");
      assert.equal(qr.length, 1);
      if (qr[0].k === "qr") { assert.equal(qr[0].value, links.verify); assert.ok(qr[0].y + qr[0].size < PAGE.h - 62); }
    }
  }
});

test("диплом: керек жазулар бар, қатысушыға сертификат", () => {
  const all = (d: Diploma, name = "") => texts(diplomaShapes(d, name, links)).map((x) => x.s).join("|");
  const i = all(base);
  for (const s of ["Ару_тест", "ойын аты", "HST-2026-7BMJ-X55V", "historica-platform.vercel.app/cert/HST-2026-7BMJ-X55V", "Ресми мемлекеттік олимпиаданың дипломы емес.", "«Тәуелсіз Қазақстан»", "1-орын алғаны үшін", "15 / 15", "100%"]) assert.ok(i.includes(s), s);
  assert.ok(all(base, "Әбдірова Аружан").includes("аты-жөні"));
  const p = all({ ...base, degree: "part", place: 30, got: 4, max: 15 });
  assert.ok(p.includes("қатысқаны үшін") && p.includes("Осы сертификат табысталады") && !p.includes("орын алғаны"));
  assert.ok(p.includes("26,6%"), "пайыз төмен қарай дөңгелектенеді");
});

test("диплом PDF: әр дәрежеге бір A4 бет", async () => {
  const f = (n: string) => readFileSync(`public/fonts/cert/tinos-${n}.ttf`);
  for (const degree of DEGREES) {
    const bytes = await certPdf(diplomaShapes({ ...base, degree }, "Әбдірова Аружан", links), { fonts: { r: f("r"), b: f("b"), i: f("i"), bi: f("bi") }, logo: readFileSync("public/brand/hisi.png") }, { title: "HiSi · test" });
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), 1);
    assert.deepEqual(doc.getPage(0).getSize(), { width: 595.28, height: 841.89 });
    assert.ok(bytes.length < 400_000, String(bytes.length));
  }
});
