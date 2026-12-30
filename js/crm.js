// /crm/ — страница продукта. Линия воспроизведения: смета Excel → CRM в первом экране,
// таймлайн сделки по прокрутке, ролики, экраны программы, срок тарифа.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = () => window.adervisMotionOff ? window.adervisMotionOff() : matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ── Первый экран ── */
  const hero = $("#cxHero"), wipe = $("#cxWipe"), ph = $("#cxPh");
  if (hero && wipe && ph) {
    const PARK = matchMedia("(max-width: 760px)").matches ? 67 : 62; // на телефоне линия правее: суммы в смете должны быть видны
    let x = PARK, raf = 0, touched = false;
    const light = () => { const r = ph.getBoundingClientRect(), h = hero.getBoundingClientRect(); hero.style.setProperty("--lx", (r.left + r.width / 2 - h.left).toFixed(1) + "px"); };
    const set = (v) => {
      x = clamp(v, 0, 100); hero.style.setProperty("--x", x.toFixed(2)); light();
      const n = Math.round(x); ph.setAttribute("aria-valuenow", n); ph.setAttribute("aria-valuetext", n + "% сметы показано в CRM");
      hero.classList.toggle("is-full", x > 88); hero.classList.toggle("is-empty", x < 14);
    };
    const go = (to, ms, then) => {
      cancelAnimationFrame(raf); const from = x, t0 = performance.now(), ease = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const step = (now) => { const t = clamp((now - t0) / ms, 0, 1); set(from + (to - from) * ease(t)); if (t < 1) raf = requestAnimationFrame(step); else if (then) then(); };
      raf = requestAnimationFrame(step);
    };
    // Заход: целиком Excel, линия проходит до конца и возвращается на сравнение
    if (still()) set(PARK);
    else { set(0); setTimeout(() => touched || go(100, 1900, () => setTimeout(() => touched || go(PARK, 1300), 900)), document.documentElement.classList.contains("sboot-on") ? 2300 : 700); }
    addEventListener("resize", light, { passive: true });

    const drag = (e) => { const r = wipe.firstElementChild.getBoundingClientRect(); set((e.clientX - r.left) / r.width * 100); };
    wipe.addEventListener("pointerdown", (e) => {
      if (e.button) return; touched = true; cancelAnimationFrame(raf); wipe.setPointerCapture(e.pointerId); hero.classList.add("is-drag");
      if (e.pointerType === "mouse") drag(e);
      const up = () => { hero.classList.remove("is-drag"); wipe.removeEventListener("pointermove", drag); };
      wipe.addEventListener("pointermove", drag); wipe.addEventListener("pointerup", up, { once: true }); wipe.addEventListener("pointercancel", up, { once: true });
    });
    ph.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -20, PageUp: 20 }[e.key], to = e.key === "Home" ? 0 : e.key === "End" ? 100 : d ? x + d : null;
      if (to === null) return; e.preventDefault(); touched = true; cancelAnimationFrame(raf); set(to);
    });
  }

  /* ── Сделка на таймлайне ── */
  const deal = $(".cx-deal"), track = $("#cxTrack"), tl = $("#cxTl");
  if (deal && track && tl) {
    const steps = $$(".cx-step", deal), clips = $$(".cx-clip", tl), lanes = $(".cx-tl__lanes", tl), list = $(".cx-steps", deal);
    const AT = [10.5, 25.5, 43.5, 60, 70.5, 98]; // где стоит линия на каждом шаге, % дорожки
    const wide = matchMedia("(min-width: 1000px) and (min-height: 660px)");
    let on = -1, tick = false;
    // Числа докручиваются до итога, пока шаг открывается; в разметке стоит готовое число
    const count = (step) => $$("[data-count]", step).forEach((el) => {
      if (still()) return; const to = +el.dataset.count, plus = "plus" in el.dataset ? "+" : "", t0 = performance.now();
      const f = (now) => { const t = clamp((now - t0 - 250) / 1100, 0, 1), v = Math.round(to * (1 - Math.pow(1 - t, 4)) / 100) * 100; el.textContent = plus + (t < 1 ? v : to).toLocaleString("ru-RU") + "\u00a0₽"; if (t < 1 && step.classList.contains("is-on")) requestAnimationFrame(f); else el.textContent = plus + to.toLocaleString("ru-RU") + "\u00a0₽"; };
      requestAnimationFrame(f);
    });
    const show = (n) => { if (n === on) return; on = n; steps.forEach((s, i) => { s.classList.toggle("is-on", i === n); s.classList.toggle("is-past", i < n); }); count(steps[n]); };
    const paint = () => {
      tick = false; const r = track.getBoundingClientRect();
      if (!deal.classList.contains("is-pinned")) {
        const l = list.getBoundingClientRect(); deal.style.setProperty("--fill", clamp((innerHeight * .62 - l.top) / (l.height - 78), 0, 1).toFixed(4)); return;
      }
      const p = clamp(-r.top / (r.height - innerHeight), 0, 1) * steps.length, n = Math.min(steps.length - 1, Math.floor(p)), k = p - n;
      // Между шагами линия едет, на самом шаге почти стоит
      const a = AT[n], next = n < AT.length - 1 ? AT[n + 1] : 99.6, e = clamp((k - .55) / .45, 0, 1), at = a + (next - a) * (e * e * (3 - 2 * e)) * .5 + (n && k < .25 ? (AT[n - 1] - a) * .5 * Math.pow(1 - k / .25, 2) : 0);
      const L = lanes.getBoundingClientRect(), x = L.width * at / 100;
      deal.style.setProperty("--phx", x.toFixed(1) + "px"); deal.style.setProperty("--px", (L.left + x).toFixed(1) + "px");
      clips.forEach((c) => c.classList.toggle("is-lit", at >= parseFloat(c.style.left) - .4)); show(n);
    };
    const ask = () => { if (!tick) { tick = true; requestAnimationFrame(paint); } };
    const mode = () => { const pin = wide.matches; deal.classList.toggle("is-pinned", pin); tl.hidden = !pin; // Сцены подгоняются под свободное место: ширина справа от текста и высота над таймлайном
      if (pin) { const sc = $(".cx-step__scene", deal); deal.style.setProperty("--k", clamp(Math.min((sc.parentElement.clientWidth - sc.offsetLeft) / 708, (innerHeight - 262) / 616), .68, 1.2).toFixed(3)); } if (!pin) steps.forEach((s) => s.classList.remove("is-past")); on = -1; paint(); };
    clips.forEach((c) => c.dataset.step && c.addEventListener("click", () => {
      const r = track.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - innerHeight) * (+c.dataset.step + .35) / steps.length, behavior: still() ? "auto" : "smooth" });
    }));
    addEventListener("scroll", ask, { passive: true }); addEventListener("resize", () => { mode(); }, { passive: true }); wide.addEventListener("change", mode); mode();
  }

  /* ── Ролики: один плеер, три записи ── */
  const vid = $("#cxVideo"), reel = $$(".cx-reel__i");
  const play = $(".cx-play"); if (play) { play.addEventListener("click", () => { vid.play().catch(() => {}); vid.focus(); }); vid.addEventListener("play", () => { play.hidden = true; vid.controls = true; });
    vid.controls = false; vid.addEventListener("click", () => { if (!vid.controls) play.click(); }); } // до запуска одна кнопка, без второй панели поверх обложки
  reel.forEach((b) => b.addEventListener("click", () => {
    if (b.getAttribute("aria-pressed") === "true") { vid.paused ? vid.play().catch(() => {}) : vid.pause(); return; }
    reel.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const p = "../assets/video/crm/" + b.dataset.film; vid.pause(); vid.poster = p + "-cover.webp"; vid.setAttribute("aria-label", $("b", b).textContent.replace(/\u00a0/g, " "));
    vid.innerHTML = `<source src="${p}.mp4" type="video/mp4"><track kind="captions" src="${p}.vtt" srclang="ru" label="Русские субтитры" default>`;
    vid.load(); vid.play().catch(() => {});
  }));

  /* ── Экраны программы ── */
  const tabs = $$(".cx-in__t"), frames = $$(".cx-in__f"), line = $("#cxInLine"); let timer = 0;
  tabs.forEach((b, i) => {
    b.addEventListener("click", () => { tabs.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); 
      const was = frames.findIndex((f) => f.classList.contains("is-on")); if (was === i) return;
      // Прежний экран лежит под новым, пока линия его открывает
      frames.forEach((f, k) => { f.classList.toggle("is-on", k === i); f.classList.toggle("is-was", k === was); f.classList.toggle("is-wipe", k === i); });
      line.classList.remove("is-go"); line.getBoundingClientRect(); line.classList.add("is-go"); clearTimeout(timer); timer = setTimeout(() => { frames.forEach((f) => f.classList.remove("is-was", "is-wipe")); line.classList.remove("is-go"); }, 1000);
    });
    b.addEventListener("keydown", (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click(); });
  });

  /* ── Срок оплаты ── */
  const MONTHS = [1, 3, 6, 12], WORD = ["за месяц", "за 3 месяца", "за 6 месяцев", "за год"], rub = (n) => n.toLocaleString("ru-RU").replace(/\s/g, "\u00a0") + "\u00a0₽";
  $$("#cxPer input").forEach((r) => r.addEventListener("change", () => {
    const k = +r.value; $$(".cx-pr__p").forEach((p) => { const v = +p.dataset.p.split(",")[k]; $("b", p).textContent = rub(v); $("i", p).textContent = k ? `в месяц, ${rub(v * MONTHS[k])} ${WORD[k]}` : "за месяц"; });
  }));

  /* ── Финал: линия дотягивается до кнопки ── */
  const end = $(".cx-end__line");
  if (end && !still()) { let w = false; const g = () => { w = false; const r = end.parentElement.getBoundingClientRect(); end.style.setProperty("--grow", clamp((innerHeight * .98 - r.top) / (innerHeight * .62), 0, 1).toFixed(3)); };
    addEventListener("scroll", () => { if (!w) { w = true; requestAnimationFrame(g); } }, { passive: true }); g(); }
})();
