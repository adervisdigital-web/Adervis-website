/* /video/perm/: ролик первого экрана, карта съёмок, световой день. Без скрипта страница
   полностью читается: кадры ведут на ролики во ВКонтакте, карта и график нарисованы в разметке. */
(function () {
  var root = document.querySelector('.pm'); if (!root) return;
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-motion') === 'off';
  var narrow = matchMedia('(max-width: 1099px)'), save = navigator.connection && navigator.connection.saveData;
  root.classList.add('pm-js');
  var play = function (v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); };

  // Ролики открываются в общем окне сайта, без него остаётся обычная ссылка
  root.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-video]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || !window.openVideoLightbox) return;
    e.preventDefault(); window.openVideoLightbox(a.dataset.video, a, a.dataset.title);
  });

  // ── Первый экран ──
  var reel = $('#pmReel'), bar = $('.pm-now__bar'), now = $('#pmNowText'), btn = $('#pmPause');
  var CUT = [[0, '«Битва роботов», дворец спорта «Молот»'], [2.84, '«Саундчек», спортклуб «Рокстар»'], [4.96, '«Битва роботов», второй этап'], [7.12, 'База отдыха «Раздолье» на Сылве'], [8.8, 'Открытие лета в «Раздолье»'], [10.64, 'Соревнования «Кубок Пармы»'], [13.24, 'Рестораны LOBANOV Rest'], [14.92, '«Брутальный нетворкинг» в «Зеленино»'], [16.2, '«Диско FEST 90-х», дворец спорта «Молот»']], LEN = 17.96;
  if (!calm && !save) {
    CUT.forEach(function (c, k) { var i = document.createElement('i'); i.style.flexGrow = (k + 1 < CUT.length ? CUT[k + 1][0] : LEN) - c[0]; i.onclick = function () { reel.currentTime = c[0] + .02; }; bar.appendChild(i); });
    var segs = $$('i', bar), cur = -1, inView = true, stopped = false;
    var tick = function () {
      if (reel.paused) return;
      var t = reel.currentTime, k = CUT.length - 1; while (k && CUT[k][0] > t) k--;
      if (k !== cur) { cur = k; now.textContent = 'Сейчас: ' + CUT[k][1]; segs.forEach(function (s, n) { s.style.setProperty('--k', n < k ? 1 : 0); }); }
      var end = k + 1 < CUT.length ? CUT[k + 1][0] : LEN; segs[k].style.setProperty('--k', Math.min(1, (t - CUT[k][0]) / (end - CUT[k][0])).toFixed(3));
      requestAnimationFrame(tick);
    };
    var start = function () {
      var small = innerWidth <= 720, av1 = reel.canPlayType('video/mp4; codecs="av01.0.08M.10"') === 'probably';
      reel.src = '/assets/perm/hero' + (small ? '-m' : '') + (av1 ? '-av1' : '') + '.mp4';
      reel.addEventListener('error', function () { if (av1) { av1 = false; reel.src = '/assets/perm/hero' + (small ? '-m' : '') + '.mp4'; play(reel); } });
      reel.addEventListener('playing', function () { reel.classList.add('is-on'); btn.hidden = false; requestAnimationFrame(tick); });
      play(reel);
    };
    if (document.readyState === 'complete') start(); else addEventListener('load', start);
    btn.addEventListener('click', function () { stopped = !stopped; btn.classList.toggle('is-off', stopped); btn.setAttribute('aria-label', stopped ? 'Включить видео на фоне' : 'Остановить видео на фоне'); if (stopped) reel.pause(); else play(reel); });
    new IntersectionObserver(function (e) { inView = e[0].isIntersecting; if (!reel.src) return; if (inView && !stopped) play(reel); else reel.pause(); }, { threshold: .05 }).observe($('#pmHero'));
  }

  // ── Карта ──
  var stage = $('#pmStage'), list = $('#pmShots'), shots = $$('.pm-shot', list), svg = $('.pm-map__svg'), on = null;
  var mark = function (a) {
    if (a === on) return;
    if (on) { on.classList.remove('is-on'); var old = $('video', on); old.pause(); old.classList.remove('is-on'); }
    on = a; stage.classList.toggle('has-on', !!a);
    var id = a && a.dataset.id, place = a && a.parentNode.dataset.place;
    $$('.pm-line', svg).forEach(function (l) { l.classList.toggle('is-on', l.dataset.id === id); });
    $$('.pm-dot', svg).forEach(function (d) { d.classList.toggle('is-on', d.dataset.place === place); });
    if (!a) return;
    a.classList.add('is-on');
    if (calm || save) return;
    var v = $('video', a); if (!v.src) { v.src = v.dataset.src; v.addEventListener('playing', function () { if (on === a) v.classList.add('is-on'); }); } play(v);
  };
  var fly = function () {   // на телефоне карта сдвигается так, чтобы место съёмки было в центре
    if (!narrow.matches) { svg.style.transform = ''; return; }
    var d = on && $('.pm-dot[data-place="' + on.parentNode.dataset.place + '"] circle', svg); if (!d) return;
    var k = 1240 / 1600, box = svg.parentNode;
    svg.style.transform = 'translate3d(' + Math.round(box.clientWidth / 2 - d.getAttribute('cx') * k) + 'px,' + Math.round(box.clientHeight * .46 - d.getAttribute('cy') * k) + 'px,0)';
  };
  shots.forEach(function (a) {
    a.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && !narrow.matches) mark(a); });
    a.addEventListener('focus', function () { mark(a); fly(); });
  });
  list.addEventListener('pointerleave', function () { if (!narrow.matches) mark(null); });
  var wait = 0, seen = false;
  var nearest = function () {
    wait = 0; if (!narrow.matches || !seen) return;
    var mid = list.getBoundingClientRect().left + list.clientWidth / 2, best = null, gap = 1e9;
    shots.forEach(function (a) { var r = a.getBoundingClientRect(), g = Math.abs(r.left + r.width / 2 - mid); if (g < gap) { gap = g; best = a; } });
    if (list.scrollLeft < 20) best = shots[0];
    mark(best); fly();
  };
  list.addEventListener('scroll', function () { if (!wait) wait = setTimeout(nearest, 90); }, { passive: true });
  narrow.addEventListener('change', function () { mark(null); fly(); nearest(); });
  addEventListener('resize', fly);
  new IntersectionObserver(function (e) {
    seen = e[0].isIntersecting;
    if (seen) { stage.classList.add('is-seen'); nearest(); } else mark(null);
  }, { threshold: .2 }).observe(stage);
})();
