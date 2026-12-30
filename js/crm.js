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

  /* ── Сделка на монтажном столе ── */
  const deal = $(".cx-deal"), track = $("#cxTrack"), tl = $("#cxTl");
  if (deal && track && tl) {
    const steps = $$(".cx-step", deal), lanes = $("#cxLanes"), v1 = $$(".cx-v1", tl), v2 = $$(".cx-v2", tl), amb = $$(".cx-deal__amb i", deal), run = $("#cxRun"), tc = $("#cxTc");
    const T = [0, 4, 8, 12, 15.5, 20, 24], LEN = 24; // начало каждого клипа и длина сделки, секунды; те же числа в разметке
    const wide = matchMedia("(min-width: 1000px) and (min-height: 540px)"), pinned = () => deal.classList.contains("is-pinned");
    let on = -1, tick = false, raf2 = 0;
    // Числа докручиваются до итога, пока шаг открывается; в разметке стоит готовое число
    const count = (step) => $$("[data-count]", step).forEach((el) => {
      if (still()) return; const to = +el.dataset.count, plus = "plus" in el.dataset ? "+" : "", t0 = performance.now();
      const f = (now) => { const t = clamp((now - t0 - 250) / 1100, 0, 1), v = Math.round(to * (1 - Math.pow(1 - t, 4)) / 100) * 100; el.textContent = plus + (t < 1 ? v : to).toLocaleString("ru-RU") + "\u00a0₽"; if (t < 1 && step.classList.contains("is-on")) requestAnimationFrame(f); else el.textContent = plus + to.toLocaleString("ru-RU") + "\u00a0₽"; };
      requestAnimationFrame(f);
    });
    const show = (n) => { if (n === on) return; on = n; [steps, v1, v2, amb].forEach((l, k) => l.forEach((el, i) => el.classList.toggle(k && k < 3 ? "is-now" : "is-on", i === n))); if (pinned()) count(steps[n]); };
    const span = () => { const r = track.getBoundingClientRect(); return { top: scrollY + r.top, len: r.height - innerHeight }; };
    const jump = (t, smooth) => { const s = span(); scrollTo({ top: s.top + s.len * clamp(t / LEN, 0, 1), behavior: smooth && !still() ? "smooth" : "instant" }); };
    const paint = () => {
      tick = false; let t;
      if (pinned()) { const r = track.getBoundingClientRect(); t = clamp(-r.top / (r.height - innerHeight), 0, 1) * LEN; }
      else { // лента: время считается от шага, который сейчас посередине экрана
        const y = innerHeight * .5; t = 0;
        steps.forEach((s, i) => { const r = s.getBoundingClientRect(); if (r.top <= y) t = T[i] + clamp((y - r.top) / r.height, 0, 1) * (T[i + 1] - T[i]); });
      }
      const n = Math.max(0, T.findIndex((_, i) => t < T[i + 1] || i === steps.length - 1));
      deal.style.setProperty("--phx", (lanes.clientWidth * t / LEN).toFixed(1) + "px");
      steps[n].style.setProperty("--lt", clamp((t - T[n]) / (T[n + 1] - T[n]), 0, 1).toFixed(3));
      const p = (v) => String(v).padStart(2, "0"); tc.textContent = `00:00:${p(Math.floor(t))}:${p(Math.floor(t % 1 * 25))}`;
      show(n);
      // Кнопка «наверх» сайта ложится на дорожки: пока таймлайн на экране, она скрыта
      const d = track.getBoundingClientRect(); document.documentElement.classList.toggle("cx-suite-on", d.top < innerHeight * .5 && d.bottom > innerHeight * .8);
    };
    const ask = () => { if (!tick) { tick = true; requestAnimationFrame(paint); } };

    /* Кнопка проигрывает сделку: страница сама едет со скоростью таймлайна */
    const stop = () => { if (!raf2) return; cancelAnimationFrame(raf2); raf2 = 0; deal.classList.remove("is-run"); run.setAttribute("aria-label", "Проиграть историю"); };
    const start = () => {
      const s = span(); let t = clamp((scrollY - s.top) / s.len, 0, 1) * LEN, last = performance.now(); if (t > LEN - .15) t = 0;
      deal.classList.add("is-run"); run.setAttribute("aria-label", "Пауза");
      const f = (now) => { t += Math.min(now - last, 100) / 1000; last = now; jump(t); if (t >= LEN) { raf2 = 1; stop(); } else raf2 = requestAnimationFrame(f); };
      raf2 = requestAnimationFrame(f);
    };
    run.addEventListener("click", () => raf2 ? stop() : start());
    ["wheel", "touchstart", "pointerdown", "keydown"].forEach((e) => addEventListener(e, (ev) => { if (!run.contains(ev.target)) stop(); }, { passive: true }));

    /* Линию можно тянуть по линейке, клипы ведут на свой шаг */
    const ruler = $(".cx-tl__ruler", tl), scrub = (e) => { const r = lanes.getBoundingClientRect(); jump((e.clientX - r.left) / r.width * LEN); };
    ruler.addEventListener("pointerdown", (e) => {
      if (e.button) return; ruler.setPointerCapture(e.pointerId); scrub(e);
      ruler.addEventListener("pointermove", scrub); ["pointerup", "pointercancel"].forEach((n) => ruler.addEventListener(n, () => ruler.removeEventListener("pointermove", scrub), { once: true }));
    });
    const open = (i) => pinned() ? jump(T[i] + (T[i + 1] - T[i]) * .3, true) : scrollTo({ top: scrollY + steps[i].getBoundingClientRect().top - 84, behavior: still() ? "instant" : "smooth" });
    v1.forEach((c, i) => c.addEventListener("click", () => open(i))); v2.forEach((c, i) => c.addEventListener("click", () => open(i)));

    const mode = () => {
      stop(); deal.classList.toggle("is-pinned", wide.matches); tl.hidden = false; run.hidden = still();
      const b = steps[0].getBoundingClientRect(); // экран программы занимает правую половину кадра и не касается краёв
      deal.style.setProperty("--k", clamp(Math.min(b.width * .5 / 620, (b.height - (b.height < 420 ? 20 : 44)) / 540), .5, 1.25).toFixed(3)); on = -1; paint();
    };
    // Кадры раскодированы до того, как раздел покажется: на склейках нет запинок
    if ("IntersectionObserver" in window) { const io = new IntersectionObserver((e) => { if (!e.some((x) => x.isIntersecting)) return; io.disconnect(); $$("img", deal).forEach((i) => { i.loading = "eager"; i.decode && i.decode().catch(() => {}); }); }, { rootMargin: "120% 0px" }); io.observe(deal); }
    addEventListener("scroll", ask, { passive: true }); addEventListener("resize", mode, { passive: true }); wide.addEventListener("change", mode); mode();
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
