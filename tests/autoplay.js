/* Браузердегі автоматты ойнатқыш: әр режимді шын батырмалар арқылы басынан аяғына дейін өтеді. */
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const all = (s) => [...document.querySelectorAll(s)];
  const btn = (re) => all("button").find((b) => re.test(b.textContent.trim()) && !b.disabled);
  window.__errs = [];
  window.addEventListener("error", (e) => window.__errs.push(e.message));
  const oe = console.error;
  console.error = (...a) => { window.__errs.push(a.map(String).join(" ").slice(0, 240)); oe(...a); };
  window.__go = async (hash) => { if (window.next?.router) window.next.router.push(hash.replace("#", "/")); else { history.pushState(null, "", hash); dispatchEvent(new PopStateEvent("popstate")); } await sleep(1100); };
  window.__auto = async (hash) => {
    if (hash) await window.__go(hash);
    const log = [];
    for (let k = 0; k < 40; k++) {
      if (!document.querySelector('[role="progressbar"][aria-label="Ойын барысы"]')) break;
      let kind = "";
      if (btn(/^Ретін тексеру/)) {
        all('[aria-label="Төмен"]').find((b) => !b.disabled)?.click(); await sleep(50);
        const c = all("ol li button[aria-pressed]"); c[0].click(); await sleep(40); c[2].click(); await sleep(60);
        btn(/^Ретін тексеру/).click(); kind = "timeline";
      } else if (all("button").some((b) => /\d+ \/ \d+ жұп$/.test(b.textContent.trim()))) {
        const cols = all(".relative.grid").find((g) => g.querySelectorAll(":scope > div button").length > 5 && !g.querySelector(".relative.grid")).querySelectorAll(":scope > div");
        const L = [...cols[0].querySelectorAll("button")], R = [...cols[1].querySelectorAll("button")];
        for (let i = 0; i < L.length; i++) { L[i].click(); await sleep(25); R[(i + 1) % R.length].click(); await sleep(25); }
        await sleep(60); btn(/^Жұптарды тексеру/).click(); kind = "match";
      } else if (all("button").some((b) => /^Пазлды тексеру/.test(b.textContent))) {
        for (let n = 0; n < 8; n++) { const t = all('button[aria-roledescription="draggable"]')[0]; if (!t) break; t.click(); await sleep(35); all("button").find((b) => !b.disabled && /^(Оқиға|Нәтиже)$/.test(b.textContent))?.click(); await sleep(35); }
        btn(/^Пазлды тексеру/)?.click(); kind = "puzzle";
      } else {
        const pins = all('button[aria-label$="-нүкте"]').filter((b) => !b.disabled);
        if (pins.length) { pins[0].click(); kind = "map" + pins.length; }
        else {
          const more = btn(/^Тағы бір белгі/); more?.click();
          const doc = btn(/айғақ/); doc?.click(); await sleep(40);
          const o = all(".grid > button").filter((b) => !b.disabled && /^[ABCD]/.test(b.textContent.trim()));
          (o[k % o.length] || o[0])?.click(); kind = "options" + o.length + (more ? "+who" : "") + (doc ? "+case" : "");
        }
      }
      for (let q = 0; q < 40 && !document.querySelector("[data-panel]"); q++) await sleep(50);
      const fb = document.querySelector("[data-panel] p")?.textContent;
      log.push(kind + ":" + fb);
      const n = all("[data-panel] button").pop();
      if (!n) { log.push("NO NEXT"); break; }
      n.click(); for (let q = 0; q < 60 && document.querySelector("[data-panel]"); q++) await sleep(60); await sleep(120);
    }
    await sleep(300);
    const m = document.querySelector("[data-scroll]") ?? document.querySelector("main") ?? document.body;
    return { at: location.pathname + location.hash, log: log.join("; "), result: m.innerText.slice(0, 170).replace(/\n+/g, " / "), errs: window.__errs.splice(0) };
  };
})();

/* Қысқа көмекшілер: консольден қолмен тексеруге */
Object.assign(window, {
  Z: (ms) => new Promise((r) => setTimeout(r, ms)),
  B: (re) => [...document.querySelectorAll("button, a")].find((b) => re.test(b.textContent.trim()) && !b.disabled),
  K: (n) => dispatchEvent(new KeyboardEvent("keydown", { code: `Digit${n}`, key: String(n), bubbles: true })),
  TXT: (n = 420) => (document.querySelector("[data-scroll]") ?? document.querySelector("main") ?? document.body).innerText.replace(/\n+/g, " / ").slice(0, n),
});