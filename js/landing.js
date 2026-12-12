// Лендинг v2: появление, счётчики, табы биржи, зум. Ванила, с guards.
(function () {
  "use strict";
  var reduced = false;
  try {
    reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {}

  // Значки витрины: `[data-icon]` заполняет единственный набор приложения
  // (`SvetUI.icon` из js/app.js) — второй копии SVG на главной нет.
  // Нет набора — остаётся текст рядом со значком, страница не зависит от него.
  document.querySelectorAll("[data-icon]").forEach(function (el) {
    var glyphName = el.getAttribute("data-icon");
    if (window.SvetUI && typeof SvetUI.icon === "function") {
      el.innerHTML = SvetUI.icon(glyphName, 22);
    }
  });

  // Появление при скролле.
  var rv = document.querySelectorAll("[data-rv]");
  if ("IntersectionObserver" in window && !reduced) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("is-visible");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.1 });
    rv.forEach(function (el) { io.observe(el); });
  } else {
    rv.forEach(function (el) { el.classList.add("is-visible"); });
  }

  // Счётчики.
  function counters() {
    if (reduced || !("IntersectionObserver" in window)) return;
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        cio.unobserve(el);
        var target = parseInt(el.getAttribute("data-count"), 10);
        if (isNaN(target)) return;
        var suffix = el.getAttribute("data-suffix") || "";
        var t0 = null;
        function tick(t) {
          if (!t0) t0 = t;
          var p = Math.min((t - t0) / 1100, 1);
          el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))) + suffix;
          if (p < 1) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.5 });
    document.querySelectorAll("[data-count]").forEach(function (el) { cio.observe(el); });
  }
  counters();

  // Стена кадров на первом экране: ровно то, что сервер разрешает гостю.
  // Источник — `GET /api/v1/peek` (только активное согласие «распространение»,
  // страница ограничена). Пустой ответ и отсутствие сервера дают разные строки:
  // «кадров нет» и «лента ещё не включилась» — не одно и то же.
  function peekWall() {
    var wall = document.getElementById("lx-peek");
    var note = document.getElementById("lx-peek-note");
    if (!wall) return;
    function say(text) {
      if (!note) return;
      note.textContent = text;
      note.hidden = false;
    }
    // Пока живых кадров нет, стена — честная графика (класс в стилях):
    // тёплый монохром и кольца знака, ни одного поддельного кадра.
    function artWall() {
      wall.innerHTML = "";
      for (var j = 0; j < 6; j++) {
        var t = document.createElement("div");
        t.className = "lx-tile lx-tile--art";
        t.setAttribute("aria-hidden", "true");
        wall.appendChild(t);
      }
    }
    if (typeof fetch !== "function") {
      artWall();
      say("Открытая лента включится, когда площадка заработает. А пока — демо без регистрации по кнопке выше.");
      return;
    }
    for (var i = 0; i < 6; i++) {
      var sk = document.createElement("div");
      sk.className = "lx-skel";
      sk.setAttribute("aria-hidden", "true");
      wall.appendChild(sk);
    }
    fetch("/api/v1/peek?limit=6", { credentials: "same-origin" })
      .then(function (answer) {
        if (!answer.ok) throw new Error(String(answer.status));
        return answer.json();
      })
      .then(function (data) {
        wall.innerHTML = "";
        var items = (data && data.items) || [];
        if (!items.length) {
          artWall();
          say("Кадров пока нет: стена наполнится вместе с первыми съёмками.");
          return;
        }
        items.forEach(function (item) {
          var tile = document.createElement("a");
          tile.className = "lx-tile";
          tile.href = "profile.html?k=" + encodeURIComponent(item.handle);
          var img = document.createElement("img");
          img.src = item.image_url;
          img.alt = "Кадр " + item.display_name + " (@" + item.handle + ")";
          img.loading = "lazy";
          img.decoding = "async";
          var meta = document.createElement("span");
          meta.textContent = "@" + item.handle;
          var likes = document.createElement("i");
          likes.textContent = String(item.likes);
          meta.appendChild(likes);
          var likesWord = document.createElement("span");
          likesWord.className = "lux-visually-hidden";
          likesWord.textContent = " лайков";
          meta.appendChild(likesWord);
          tile.appendChild(img);
          tile.appendChild(meta);
          wall.appendChild(tile);
        });
      })
      .catch(function () {
        artWall();
        say("Открытая лента включится, когда площадка заработает. А пока — демо без регистрации по кнопке выше.");
      });
  }
  peekWall();

  // Полоса чтения: доля пройденной страницы состоянием, без перехода.
  var progress = document.querySelector(".lx-progress");
  if (progress) {
    var ticking = false;
    var drawProgress = function () {
      ticking = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var ratio = max > 0 ? window.scrollY / max : 0;
      progress.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
    };
    window.addEventListener("scroll", function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(drawProgress);
      }
    }, { passive: true });
    drawProgress();
  }

  // Табы биржи.
  var tabs = Array.prototype.slice.call(document.querySelectorAll("[data-vb-tab]"));
  var panels = Array.prototype.slice.call(document.querySelectorAll("[data-vb-panel]"));
  function select(tab) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    });
    panels.forEach(function (p) {
      p.classList.toggle("is-active", p.getAttribute("data-vb-panel") === tab.getAttribute("data-vb-tab"));
    });
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () { select(tab); });
    tab.addEventListener("keydown", function (e) {
      var next = null;
      if (e.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
      else if (e.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
      else if (e.key === "Home") next = tabs[0];
      else if (e.key === "End") next = tabs[tabs.length - 1];
      if (!next) return;
      e.preventDefault();
      select(next);
      next.focus();
    });
  });

  // Свои формы на сайте (9.63): анкета и бриф уходят на наш сервер.
  // Никаких внешних адресов и скрытых полей; ответ — только подтверждение.
  function wireForm(id, kind) {
    var form = document.getElementById(id);
    if (!form) return;
    var note = document.getElementById(id + "-note");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (note) note.textContent = "";
      if (!form.checkValidity()) {
        if (note) note.textContent = "Проверь обязательные поля и галочку согласия.";
        return;
      }
      var values = {};
      Array.prototype.forEach.call(form.elements, function (el) {
        if (el.name && el.name !== "consent") values[el.name] = el.value;
      });
      Svet.submitSiteForm(kind, values).then(function () {
        form.reset();
        if (note) note.textContent = "Готово: заявка у нас. Ответим, когда сможем.";
      }).catch(function () {
        if (note) note.textContent = "Не получилось отправить. Попробуй ещё раз позже.";
      });
    });
  }
  wireForm("sv-form-model", "model");
  wireForm("sv-form-brief", "brief");
})();
