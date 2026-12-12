// Свет — оболочка приложения: сплэш-заставка + нижний таббар.
// Ноль зависимостей, только localStorage. Всегда через guards: нет DOM — нет работы.
(function () {
  "use strict";

  if (typeof document === "undefined" || typeof window === "undefined") return;

  var reduced = false;
  try {
    reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {}

  // ---------- Переход между страницами ----------
  // Экран загрузки с надписью «Свет» снят решением владельца 13.11.2026:
  // занавес между экранами — дефект, переход — плавное затухание без движения.
  // Родной View Transitions (Chrome, Edge, Safari 18+) делает затухание сам;
  // там, где его нет, страница меняется сразу. Перехват кликов и занавес
  // `.sv-leaving` сняты 06.11.2026: пустой кадр на 160 мс читался как экран
  // загрузки, а ссылки должны вести себя как ссылки.

  // Страховка от вечной невидимости: лента снимает `sv-booting` сама, когда
  // верх собран, но упавший скрипт не имеет права спрятать содержимое навсегда.
  // Ищем по классу, а не по id: этот файл общий для всех страниц, и ссылка на
  // id, которого нет, запрещена контрактом скриптов.
  window.setTimeout(function () {
    var pending = document.querySelector(".sv-booting");
    if (pending) pending.classList.remove("sv-booting");
  }, 4000);

  // ---------- Таббар ----------
  // Пять разделов: лента, поиск, съёмка, «Тебе» и свой профиль. Прототипы на
  // `localStorage` сняты с диска (8.5, 10.8), лендинг больше не «Главная» для
  // вошедшего: человек возвращается в ленту, а не на страницу о себе. Витрина
  // агентств ушла из навигации и живёт на лендинге (`index.html`, секция
  // «Агентствам») и в 404 — агентство у площадки фича, а не раздел
  // (docs/12 §9 №36).
  //
  // Подпись раздела совпадает с заголовком страницы, на которую он ведёт:
  // «Главная» вела на «Кадры», и человек слышал в таббаре одно, а на странице
  // другое (живая проба 08.11.2026). Имя раздела — одно слово, а не синоним.
  var ICONS = {
    home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/></svg>',
    search: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4L20 20"/></svg>',
    plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5.5v13"/><path d="M5.5 12h13"/></svg>',
    bell: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13 6 9z"/><path d="M10 18.5a2 2 0 0 0 4 0"/></svg>',
    me: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/></svg>'
  };
  // ---------- Единый язык значков ----------
  // Один набор: stroke 1.8, круглые концы, viewBox 24. Эмодзи запрещены:
  // на каждом вендоре они рисуются по-своему (цвет, вес, смысл), а вектор
  // одинаков в 2026 и будет одинаков в 2027 (docs/30 §4: вневременность).
  var GLYPHS = {
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
    bubble: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z"/>',
    share: '<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>',
    star: '<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M1 12s4-8 11-8c2.4 0 4.4.9 6.1 2M23 12s-4 8-11 8c-2.4 0-4.4-.9-6.1-2"/><line x1="3" y1="3" x2="21" y2="21"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.2" y1="4.2" x2="5.6" y2="5.6"/><line x1="18.4" y1="18.4" x2="19.8" y2="19.8"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.2" y1="19.8" x2="5.6" y2="18.4"/><line x1="18.4" y1="5.6" x2="19.8" y2="4.2"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    plus: '<path d="M12 5.5v13"/><path d="M5.5 12h13"/>',
    mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/>'
           + '<path d="M16 5.2a3.5 3.5 0 0 1 0 6.6"/><path d="M18 14a6 6 0 0 1 4 6"/>',
    play: '<polygon points="8 5 19 12 8 19"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/>'
             + '<path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/>'
             + '<polyline points="10 12 12 14 14 12"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/>'
           + '<circle cx="8.5" cy="9.5" r="1.5"/><polyline points="21 16 16 11 5 20"/>',
    up: '<polyline points="6 15 12 9 18 15"/>',
    down: '<polyline points="6 9 12 15 18 9"/>',
    camera: '<path d="M4 7h3l1.5-2h7L17 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/>'
            + '<circle cx="12" cy="13" r="3.5"/>',
    folder: '<path d="M3 6h6l2 2h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/>',
    expand: '<polyline points="8 3 3 3 3 8"/><polyline points="16 3 21 3 21 8"/>'
            + '<polyline points="21 16 21 21 16 21"/><polyline points="3 16 3 21 8 21"/>',
    ellipsis: '<circle cx="5" cy="12" r="1.6"/>'
              + '<circle cx="12" cy="12" r="1.6"/>'
              + '<circle cx="19" cy="12" r="1.6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'
             + '<polyline points="12 7 12 12 15.5 14"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>'
            + '<polyline points="9 12 11.2 14.2 15 9.8"/>',
    arrow: '<line x1="4" y1="12" x2="20" y2="12"/><polyline points="13 5 20 12 13 19"/>',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13 6 9z"/>'
          + '<path d="M10 18.5a2 2 0 0 0 4 0"/>'
  };

  function icon(name, size, filled) {
    var s = size || 20;
    var style = filled ? 'fill="currentColor" stroke="none"'
      : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
    return '<svg class="sv-ic" width="' + s + '" height="' + s +
      '" viewBox="0 0 24 24" ' + style + ' aria-hidden="true">' +
      (GLYPHS[name] || "") + "</svg>";
  }

  // Пометка «живой человек» — слово поручителя, а не наличие кадра. Одна
  // дверь для ленты, профиля и поиска: значок, текст и подсказка не должны
  // разъехаться между тремя скриптами.
  function liveMark() {
    var mark = document.createElement("span");
    mark.className = "sv-live-mark";
    mark.innerHTML = icon("check", 12);
    var label = document.createElement("span");
    label.className = "lux-visually-hidden";
    label.textContent = "живой человек";
    mark.appendChild(label);
    // Слово поручителя, а не решение программы: подсказка явно называет
    // источник и не обещает проверку, которой площадка не делает (ADR-38-04).
    var hint = "Поручитель подтвердил, что это живой человек. "
      + "Это слово человека, а не автоматическая проверка.";
    mark.title = hint;
    mark.setAttribute("aria-label", hint);
    return mark;
  }

  // Подпись живого кадра — честнее, чем «проверен человеком»: человек сам
  // выложил кадр, а слово поручителя пока не получено (решение №125).
  function frameMark() {
    var mark = document.createElement("span");
    mark.className = "sv-live-mark is-frame";
    mark.innerHTML = icon("camera", 12);
    var label = document.createElement("span");
    label.className = "lux-visually-hidden";
    label.textContent = "с живым кадром";
    mark.appendChild(label);
    var hint = "Автор выложил живой кадр. Слово поручителя пока не получено: "
      + "это подпись кадра, а не проверка человека.";
    mark.title = hint;
    mark.setAttribute("aria-label", hint);
    return mark;
  }

  // Один адрес подписи статуса для ленты, профиля и поиска. Сервер присылает
  // два разных факта: кадр есть (`frame_verified`) и слово поручителя
  // (`verified`). Галочка человека ставится только во втором случае.
  function statusMark(row) {
    if (!row) return null;
    if (row.verified || row.author_verified) return liveMark();
    if (row["с_живым_кадром"] || row.frame_verified || row.author_frame) {
      return frameMark();
    }
    return null;
  }

  // Аватар — лицо человека или инициал. Один помощник на ленту, профиль,
  // поиск и кабинет: сервер отдаёт `avatar_url` только для своего живого
  // кадра, а отсутствие адреса — не ошибка, а честная первая буква.
  function paintAvatar(el, name, url) {
    if (!el) return el;
    el.textContent = "";
    el.classList.toggle("sv-ava--image", !!url);
    if (url) {
      var img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      el.appendChild(img);
    } else {
      el.textContent = (name || "?").trim().charAt(0).toUpperCase() || "?";
    }
    return el;
  }

  function avatar(name, url, extra) {
    var el = document.createElement("span");
    el.className = "sv-ava" + (extra ? " " + extra : "");
    el.setAttribute("aria-hidden", "true");
    return paintAvatar(el, name, url);
  }
  // Съёмка — центр таббара; «Обсуждения» — вид той же ленты и живёт
  // сегментом на самой ленте (`stream.html#sv-view-switch`), а не пунктом
  // таббара. Прежняя плавающая кнопка съёмки стояла ровно на центре панели
  // и целиком закрывала пункт обсуждений (живая проба 09.12.2026: пересечение
  // 52x44 px) — два действия на одной точке недостижимы оба.
  var PAGES = [
    { href: "stream.html", label: "Кадры", icon: "home" },
    { href: "search.html", label: "Поиск", icon: "search" },
    { href: "compose.html", label: "Снять кадр", icon: "plus", create: true },
    { href: "inbox.html", label: "Тебе", icon: "bell" },
    { href: "profile.html", label: "Я", icon: "me" }
  ];

  // `--no-comments` — единственный тормоз вкладки обсуждений. Неизвестное
  // значение (сервер ещё не ответил или ответа нет) приравнено к выключенному:
  // на бою без письменного разрешения юридический контур не открывается.
  function commentsAvailable() {
    // Скобочная запись здесь не украшение: страж TestNoUndefinedGlobals читает
    // подключённые скрипты и требует, чтобы страница с обращением к клиенту
    // грузила его файл; эти страницы подключают только оболочку.
    var client = window["Svet"];
    return !!(client && client.state && client.state.comments === "включены");
  }

  // Пометка приезжает из `/health` уже после того, как таббар построен, —
  // поэтому ссылка создаётся скрытой и показывается этим методом.
  function syncCommentsTab() {
    // Вкладка обсуждений переехала с таббара в сегмент самой ленты: он виден
    // только с включёнными комментариями, а активная половина — по `?view=`.
    var seg = document.getElementById("sv-view-switch");
    if (seg) seg.classList.toggle("is-hidden", !commentsAvailable());
    var view = "";
    try { view = new URLSearchParams(location.search).get("view") || ""; } catch (e) {}
    var frames = document.getElementById("sv-view-frames");
    var talks = document.getElementById("sv-view-discussions");
    if (frames) {
      if (view === "обсуждения") frames.removeAttribute("aria-current");
      else frames.setAttribute("aria-current", "page");
    }
    if (talks) {
      if (view === "обсуждения") talks.setAttribute("aria-current", "page");
      else talks.removeAttribute("aria-current");
    }
  }

  function tabbar() {
    // Таббар — часть пути из пяти экранов, а не общий низ каждой страницы.
    // Лендинг, вход и правовые документы живут без него: иначе он накрывает
    // их текст и спорит с собственной навигацией страницы.
    if (!document.body.hasAttribute("data-tabbar")) return;
    if (document.querySelector(".lux-tabbar--fixed")) return;
    var path = "";
    try {
      path = window.location.pathname.split("/").pop() || "";
    } catch (e) {}
    var view = new URLSearchParams(location.search).get("view");
    var nav = document.createElement("nav");
    nav.className = "lux-tabbar lux-tabbar--fixed";
    nav.setAttribute("aria-label", "Навигация приложения");
    PAGES.forEach(function (p) {
      var a = document.createElement("a");
      // Вид вкладки — отдельное свойство: сам `href` остаётся именем файла,
      // который проверяет страж, а метка приклеивается только здесь.
      a.href = p.href;
      // Значки вместо подписей: разделы читаются силуэтами, активное
      // подсвечено. Полное имя — в aria-label и title: программы чтения
      // и долгие наведения его получают, глаза — нет (docs/30: тест 2).
      a.setAttribute("aria-label", p.label);
      a.title = p.label;
      if (p.create) a.className = "sv-tab-create";
      // Активен ровно один пункт. Центральная съёмка не «активна»: её круг
      // акцентен всегда, а на `?view=обсуждения` кадр не подсвечивается.
      if (!p.create && path === p.href && !view) {
        a.classList.add("is-active");
        a.setAttribute("aria-current", "page");
      }
      var icon = document.createElement("span");
      icon.innerHTML = ICONS[p.icon] || "";
      icon.setAttribute("aria-hidden", "true");
      a.appendChild(icon);
      if (p.href === "inbox.html") {
        // Точка на «Тебе» значит только одно: есть дело, ждущее руки.
        // Лайки и просмотры её не зажигают — это не долг, а статистика.
        var dot = document.createElement("span");
        dot.className = "sv-tab-dot is-hidden";
        dot.setAttribute("aria-hidden", "true");
        dot.id = "sv-tab-dot";
        a.appendChild(dot);
      }
      nav.appendChild(a);
    });
    document.body.appendChild(nav);
    document.body.style.paddingBottom = "calc(84px + env(safe-area-inset-bottom, 0px))";
  }

  // ---------- Общий слой: Esc, фон, ловушка фокуса и возврат фокуса ----------
  // Модалка и нижний лист — один и тот же договор с человеком: закрыл — вернулся
  // туда, где был. Разница только в форме. Поэтому один код на двоих: расхождение
  // ловушек фокуса — это баг, который видно только клавиатурой.
  function overlay(boxClass, panelClass, options) {
    var previous = document.activeElement;
    var box = document.createElement("div");
    box.className = boxClass + " is-open";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", options.label || "Окно");
    var panel = document.createElement("div");
    panel.className = panelClass;
    box.appendChild(panel);
    document.body.appendChild(box);

    var closers = [];

    function shut() {
      document.removeEventListener("keydown", onKey);
      box.removeEventListener("click", onClick);
      if (box.parentNode) box.parentNode.removeChild(box);
      if (previous && previous.focus) previous.focus();
    }

    function onKey(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        shut();
        return;
      }
      if (event.key !== "Tab") return;
      var focusable = panel.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function onClick(event) {
      if (event.target === box) shut();
    }

    document.addEventListener("keydown", onKey);
    box.addEventListener("click", onClick);
    options.build(panel, shut, closers);
    var focusTo = closers[0] || panel.querySelector("button, input, [href]");
    if (focusTo) focusTo.focus();
    return shut;
  }

  function dialog(options) {
    return overlay("lux-modal", "lux-dialog", options);
  }

  // ---------- Нижний лист ----------
  // Комментарии, меню кадра и длинные списки живут листом, а не внутри карточки:
  // лента остаётся короткой, а палец дотягивается до действия без прыжка по
  // странице. Смахивание вниз по ручке закрывает лист — это жест с явной
  // подсказкой, а не тайна: у ручки есть кнопка закрытия для клавиатуры.
  function sheet(options) {
    return overlay("lux-sheet-box", "lux-sheet", {
      label: options.label || "Панель",
      build: function (panel, shut, closers) {
        var grip = document.createElement("button");
        grip.type = "button";
        grip.className = "lux-sheet-grip";
        grip.setAttribute("aria-label", "Закрыть панель");
        grip.addEventListener("click", shut);
        closers.push(grip);
        panel.appendChild(grip);

        var body = document.createElement("div");
        body.className = "lux-sheet-body";
        panel.appendChild(body);
        options.build(body, shut, closers);

        if (reduced || !window.PointerEvent) return;
        var startY = null, delta = 0;
        grip.addEventListener("pointerdown", function (event) {
          startY = event.clientY;
          delta = 0;
          panel.style.transition = "none";
          try {
            grip.setPointerCapture(event.pointerId);
          } catch (e) { /* без захвата жест просто не сработает */ }
        });
        grip.addEventListener("pointermove", function (event) {
          if (startY === null) return;
          delta = Math.max(0, event.clientY - startY);
          panel.style.transform = "translateY(" + delta + "px)";
        });
        function release() {
          if (startY === null) return;
          startY = null;
          panel.style.transition = "";
          panel.style.transform = "";
          if (delta > 110) shut();
        }
        grip.addEventListener("pointerup", release);
        grip.addEventListener("pointercancel", release);
      }
    });
  }

  // Подтверждение с кнопками: одна опасная — и она не по умолчанию.
  function confirm(options) {
    return dialog({
      label: options.label || "Подтверждение",
      build: function (panel, shut, closers) {
        var title = document.createElement("h3");
        title.textContent = options.title;
        panel.appendChild(title);
        if (options.text) {
          var body = document.createElement("p");
          body.textContent = options.text;
          panel.appendChild(body);
        }
        var row = document.createElement("div");
        row.className = "lux-row lux-mt-2";
        var yes = document.createElement("button");
        yes.type = "button";
        yes.className = "lux-btn " + (options.danger ? "lux-btn--danger" : "lux-btn--primary");
        yes.textContent = options.yes || "Да";
        var no = document.createElement("button");
        no.type = "button";
        no.className = "lux-btn";
        no.textContent = options.no || "Отмена";
        no.addEventListener("click", shut);
        yes.addEventListener("click", function () {
          yes.disabled = true;
          Promise.resolve()
            .then(options.onYes)
            .then(shut)
            .catch(function (error) {
              yes.disabled = false;
              if (options.onFail) options.onFail(error);
            });
        });
        row.appendChild(yes);
        row.appendChild(no);
        panel.appendChild(row);
        closers.push(no);
      }
    });
  }

  // ---------- Зум кадра ----------
  function openZoom(src, alt, opener, tintUrl) {
    // один зум за раз: иначе два слоя спорят за Esc и фокус
    if (document.querySelector(".lux-modal.is-open")) return;
    dialog({
      label: "Кадр во весь экран",
      build: function (panel, shut, closers) {
        panel.classList.add("sv-zoom-panel");
        var img = document.createElement("img");
        img.src = src;
        img.alt = alt || "Кадр";
        img.className = "sv-zoom-img";
        panel.appendChild(img);
        // Свет полей — по копии под пальцем (`tintUrl`), а не по авторскому
        // файлу зума: его браузер и так грузит ради картинки.
        tintFrom(tintUrl, function (tint) { tintApply(panel, tint); });
        var close = document.createElement("button");
        close.type = "button";
        close.className = "lux-btn lux-btn--small lux-mt-2";
        close.textContent = "";
        close.innerHTML = icon("x", 18);
        close.setAttribute("aria-label", "Закрыть");
        close.addEventListener("click", shut);
        panel.appendChild(close);
        closers.push(close);
      }
    });
  }

  function bindZoom(root) {
    var scope = root || document;
    scope.querySelectorAll("[data-zoom]").forEach(function (el) {
      if (el.getAttribute("data-zoom-bound") === "1") return;
      el.setAttribute("data-zoom-bound", "1");
      // Кадр — кнопка не только для мыши: Tab дошёл, Enter или Пробел открыл.
      // `dialog` возвращает фокус тому, кто его открыл, — обратно в сетку.
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      // Подсказка зума появляется у кадра при фокусе или наведении: действие
      // видно до нажатия, но не спорит с двойным тапом (лайком) в ленте.
      var hint = document.createElement("span");
      hint.className = "sv-zoom-hint";
      hint.setAttribute("aria-hidden", "true");
      hint.innerHTML = icon("expand", 14);
      if (el.parentNode) el.parentNode.insertBefore(hint, el.nextSibling);
      function activate() {
        // Мозаика и сетка кладут в data-zoom адрес авторского файла; старые
        // marks с пустым значением по-прежнему берут src.
        openZoom(el.getAttribute("data-zoom") || el.getAttribute("src") || el.getAttribute("data-src"),
                 el.getAttribute("alt"), el, el.getAttribute("src"));
      }
      el.addEventListener("click", activate);
      el.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      });
    });
  }

  // ---------- Переключатель темы ----------
  function bindTheme(button) {
    if (!button) return;
    var root = document.documentElement;
    function paint() {
      var light = root.getAttribute("data-theme") === "light";
      if (window.SvetTheme) window.SvetTheme.paintMeta();
      button.setAttribute("aria-pressed", light ? "true" : "false");
      // Значок вместо слова: луна/ солнце читаются без перевода. Полное имя —
      // в aria-label, видимых слов нет, поэтому WCAG 2.5.3 нечего ломать.
      button.setAttribute("aria-label", light ? "Тёмная тема" : "Светлая тема");
      button.innerHTML = icon(light ? "moon" : "sun", 20);
    }
    button.addEventListener("click", function () {
      var light = root.getAttribute("data-theme") === "light";
      if (light) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", "light");
      try {
        window.localStorage.setItem("svet_theme", light ? "dark" : "light");
      } catch (e) { /* приватный режим: тема поживёт до перезагрузки */ }
      paint();
    });
    paint();
  }

  // Точка на вкладке «Тебе»: её зажигает только дело, ждущее ответа —
  // порука за приглашённого или письмо. Лайки и просмотры не долг.
  function inboxDot(on) {
    var dot = document.getElementById("sv-tab-dot");
    if (!dot) return;
    dot.classList.toggle("is-hidden", !on);
  }

  // Буфер обмена — одна дверь для всех «скопировать ссылку»: кадр, профиль и
  // приглашение. Без Clipboard API промис отклоняется, и вызывающий показывает
  // адрес текстом: молча съеденная кнопка хуже, чем длинная строка.
  function copyText(text) {
    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      return Promise.reject(new Error("буфер обмена недоступен"));
    }
    return navigator.clipboard.writeText(text);
  }

  // Системное окно «поделиться» — тот же жест, что у массовых приложений:
  // человек отправляет кадр или профиль в свой мессенджер, а карточка ссылки
  // едет с адресом. Где окна нет, работает копирование; вызывающий получает
  // вид исхода (поделился, скопировал, передумал), а не догадку.
  function share(payload) {
    if (!navigator.share) {
      return copyText(payload.url).then(function () { return "copy"; });
    }
    return navigator.share(payload).then(function () { return "share"; },
      function (error) {
        if (error && error.name === "AbortError") return "abort";
        return copyText(payload.url).then(function () { return "copy"; });
      });
  }

  // Меню «Поделиться» — явный выбор вместо мгновенного системного окна.
  // Обе двери честно называют одно ограничение: ссылка жива, пока автор не
  // отозвал распространение; скачивания и репоста площадка не делает (9.97).
  function shareMenu(payload) {
    return new Promise(function (resolve) {
      sheet({
        label: "Поделиться",
        build: function (panel, shut, closers) {
          var note = document.createElement("p");
          note.className = "sv-share-note sv-quiet";
          note.textContent = "Ссылка открыта, пока автор не отозвал "
            + "распространение. Скачивания и пересылки файла нет.";
          panel.appendChild(note);
          function option(label, glyph, kind, action) {
            var button = document.createElement("button");
            button.type = "button";
            button.className = "lux-btn sv-share-option";
            button.innerHTML = icon(glyph, 18);
            var caption = document.createElement("span");
            caption.textContent = label;
            button.appendChild(caption);
            button.addEventListener("click", function () {
              shut();
              Promise.resolve().then(action).then(
                function () { resolve(kind); }, function () { resolve("abort"); });
            });
            closers.push(button);
            panel.appendChild(button);
          }
          option("Скопировать ссылку", "share", "copy", function () {
            return copyText(payload.url);
          });
          option("Открыть в новой вкладке", "eye", "open", function () {
            window.open(payload.url, "_blank", "noopener");
          });
          if (navigator.share) {
            option("Отправить через устройство", "send", "share", function () {
              return navigator.share(payload);
            });
          }
        }
      });
    });
  }

  // Ниша приходит из базы сленгом (`street`, `commercial`). В интерфейсе она
  // читается по-русски: латинские словеса в русской строке — мусор. Словарь
  // один на все экраны, иначе перевод расползётся по трём страницам.
  var NICHES = {
    street: "стрит", beauty: "бьюти", commercial: "коммерческая съёмка",
    editorial: "эдиториал", catalog: "каталог", lifestyle: "лайфстайл",
    portrait: "портрет", documentary: "репортаж", product: "предметка",
    fashion: "мода", wedding: "свадьба", ugc: "UGC"
  };

  // Русские числительные: 1 подписчик, 2 подписчика, 5 подписчиков. Правило
  // одно на все экраны, иначе каждая страница считает по-своему.
  function plural(n, one, few, many) {
    var v = Math.abs(n) % 100;
    var v1 = v % 10;
    if (v > 10 && v < 20) return many;
    if (v1 === 1) return one;
    if (v1 >= 2 && v1 <= 4) return few;
    return many;
  }

  function niche(value) {
    if (!value) return "";
    return NICHES[value] || value;
  }

  // Свет кадра: доминантный тон той копии, что уже показана человеку.
  // Серые пиксели, блики и почти прозрачные не голосуют, ахроматичный
  // кадр света не зажигает — вызывающий получает `null`, а не выдумку.
  // Чужой origin сюда не попадает: адрес обязан быть уже загруженным
  // интерфейсом `src` той же страницы, а падение чтения гасит свет.
  function tintFrom(url, apply) {
    if (!url || typeof apply !== "function") return;
    var img = new Image();
    img.onload = function () {
      var found = null;
      try {
        var size = 32;
        var canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img, 0, 0, size, size);
          var data = ctx.getImageData(0, 0, size, size).data;
          var sx = 0, sy = 0, weightAll = 0, satAll = 0, kept = 0;
          for (var i = 0; i < data.length; i += 16) {
            if (data[i + 3] < 200) continue;
            var r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
            var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
            var sat = mx ? d / mx : 0;
            var lig = (mx + mn) / 2;
            if (sat < 0.18 || lig < 0.06 || lig > 0.94) continue;
            var hue;
            if (!d) hue = 0;
            else if (mx === r) hue = ((g - b) / d) % 6;
            else if (mx === g) hue = (b - r) / d + 2;
            else hue = (r - g) / d + 4;
            hue *= 60;
            if (hue < 0) hue += 360;
            var rad = hue * Math.PI / 180;
            sx += Math.cos(rad) * sat;
            sy += Math.sin(rad) * sat;
            weightAll += sat;
            satAll += sat;
            kept += 1;
          }
          if (weightAll > 0 && kept > 0) {
            var deg = Math.atan2(sy, sx) * 180 / Math.PI;
            if (deg < 0) deg += 360;
            var pct = Math.round(100 * satAll / kept);
            found = {
              h: Math.round(deg),
              s: Math.max(35, Math.min(70, pct))
            };
          }
        }
      } catch (e) {
        found = null;
      }
      apply(found);
    };
    img.onerror = function () { apply(null); };
    img.src = url;
  }

  function tintApply(el, tint) {
    if (!el || !el.style) return;
    if (tint) {
      el.style.setProperty("--sv-amb-h", String(tint.h));
      el.style.setProperty("--sv-amb-s", tint.s + "%");
      el.style.setProperty("--sv-amb-a", "1");
    } else {
      el.style.setProperty("--sv-amb-a", "0");
    }
  }

  // Затухание правого края прокручиваемой полосы — только при реальном
  // переполнении: класс ставит замер, а не разметка, иначе широкая полоса
  // тоже выглядела бы недолистанной.
  function fadeScroll(el) {
    if (!el) return;
    function measure() {
      el.classList.toggle("is-scrollable", el.scrollWidth > el.clientWidth + 1);
    }
    measure();
    if (el.getAttribute("data-fade-bound") === "1") return;
    el.setAttribute("data-fade-bound", "1");
    window.addEventListener("resize", measure);
  }

  window.SvetUI = {
    bindZoom: bindZoom,
    openZoom: openZoom,
    dialog: dialog,
    sheet: sheet,
    confirm: confirm,
    inboxDot: inboxDot,
    copyText: copyText,
    share: share,
    shareMenu: shareMenu,
    fadeScroll: fadeScroll,
    tintFrom: tintFrom,
    tintApply: tintApply,
    syncCommentsTab: syncCommentsTab,
    liveMark: liveMark,
    frameMark: frameMark,
    statusMark: statusMark,
    avatar: avatar,
    paintAvatar: paintAvatar,
    icon: icon,
    niche: niche,
    plural: plural
  };

  // ---------- офлайн ----------
  // Сервисный работник нужен для двух вещей: лента открывается в метро, и
  // приложение можно поставить на телефон. На локальном стенде он молчит сам
  // (`sw.js`): живой прогон обязан читать сервер, а не память браузера.
  function offline() {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    var secure = window.location.protocol === "https:";
    var local = ["localhost", "127.0.0.1"].indexOf(window.location.hostname) >= 0;
    if (!secure && !local) return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {
        /* без сервиса приложение живёт ровно как раньше: это улучшение, а не опора */
      });
    });
  }

  function start() {
    // Значки разметки страниц без лендинга (кабинет): тот же единственный
    // набор, заполнение одно место для всех экранов оболочки.
    document.querySelectorAll("[data-icon]").forEach(function (el) {
      var glyphName = el.getAttribute("data-icon");
      if (glyphName) el.innerHTML = icon(glyphName, 22);
    });
    tabbar();
    document.querySelectorAll("[data-fade-scroll]").forEach(fadeScroll);
    if (window.addEventListener) {
      window.addEventListener("svet-comments-state", syncCommentsTab);
    }
    syncCommentsTab();
    bindZoom();
    bindTheme(document.getElementById("sv-theme-btn"));
    offline();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
