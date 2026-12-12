// Свет — истории: живые фото, видные сутки. Отдельный файл по политике CSP:
// инлайн-стилей и инлайн-скриптов на страницах ядра нет. Публичное слово —
// «Истории»; заимствованные имена чужих продуктов здесь не уходят наружу.
(function () {
  "use strict";

  var box = document.getElementById("sv-stories");
  var list = document.getElementById("sv-stories-list");
  var note = document.getElementById("sv-stories-note");
  var add = document.getElementById("sv-stories-add");
  var fileInput = document.getElementById("sv-story-file");
  if (!box || !list) return;

  var groups = [];
  var overlay = null;
  var openGroup = null;
  var openIndex = 0;
  var chosenPrompt = "";
  var circleOnly = document.getElementById("sv-story-circle");
  var lastFocus = null;
  // Готовые темы — те же «Идеи», что помогают начать историю. Это подсказка,
  // а не обязаловка: человек видит подпись и может стереть её перед публикацией.
  var STORY_PROMPTS = [
    "Что сегодня порадовало",
    "Кадр с обычного дня",
    "Где я сейчас",
    "Кто рядом",
    "Маленькая победа",
    "То, что хочется сохранить"
  ];

  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function initials(name) {
    return (name || "?").trim().slice(0, 1).toUpperCase();
  }

  function closeOverlay() {
    if (!overlay || !overlay.parentNode) return;
    overlay.parentNode.removeChild(overlay);
    overlay = null;
    openGroup = null;
    document.removeEventListener("keydown", onKey);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function onKey(e) {
    if (!overlay) return;
    if (e.key === "Escape") closeOverlay();
    else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === "Tab") {
      var focusable = overlay.querySelectorAll("button");
      if (!focusable.length) return;
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  }

  function step(delta) {
    if (!openGroup) return;
    var items = openGroup.items;
    if (!items.length) return;
    var buttons = overlay ? overlay.querySelectorAll("button") : [];
    var active = Array.prototype.indexOf.call(buttons, document.activeElement);
    openIndex = (openIndex + delta + items.length) % items.length;
    paintOverlay();
    // Оверлей перерисовывается целиком: без возврата фокус падает на фон
    // под aria-modal, и Tab уходит туда, где человек уже не должен быть.
    var again = overlay ? overlay.querySelectorAll("button") : [];
    if (active >= 0 && again[active]) again[active].focus();
  }

  function paintOverlay() {
    if (!overlay || !openGroup) return;
    var items = openGroup.items;
    var item = items[openIndex];
    overlay.innerHTML = "";
    var frame = node("div", "sv-story-frame");

    var img = node("img", "sv-story-img");
    img.src = item.image_url;
    img.alt = item.caption || Svet.ALT_FALLBACK;
    frame.appendChild(img);

    var caption = node("p", "sv-story-caption", item.caption || "");
    frame.appendChild(caption);

    var who = node("p", "sv-quiet",
      (openGroup.display_name || "") + " · @" + (openGroup.handle || ""));
    frame.appendChild(who);

    var controls = node("div", "sv-story-controls");
    var prev = node("button", "lux-btn lux-btn--small", "←");
    prev.type = "button";
    prev.setAttribute("aria-label", "Предыдущая история");
    prev.addEventListener("click", function () { step(-1); });
    var next = node("button", "lux-btn lux-btn--small", "→");
    next.type = "button";
    next.setAttribute("aria-label", "Следующая история");
    next.addEventListener("click", function () { step(1); });
    var shut = node("button", "lux-btn lux-btn--small", "Закрыть");
    shut.type = "button";
    shut.addEventListener("click", closeOverlay);
    controls.appendChild(prev);
    controls.appendChild(next);
    controls.appendChild(shut);

    if (openGroup.mine) {
      var pin = node("button", "lux-btn lux-btn--small",
        item.highlighted ? "Снять закреп" : "Закрепить в профиле");
      pin.type = "button";
      pin.addEventListener("click", function () {
        pin.disabled = true;
        Svet.highlightStory(item.id, !item.highlighted).then(function (answer) {
          if (answer && answer.gone) {
            openGroup.items.splice(openIndex, 1);
            if (!openGroup.items.length) { closeOverlay(); }
            else { openIndex = 0; paintOverlay(); }
            return;
          }
          item.highlighted = !!(answer && answer.highlighted);
          paintOverlay();
        }).catch(function (e) {
          pin.disabled = false;
          note.textContent = Svet.hintText(e);
          note.classList.remove("is-hidden");
        });
      });
      controls.appendChild(pin);
      var drop = node("button", "lux-btn lux-btn--small lux-btn--danger", "Убрать историю");
      drop.type = "button";
      drop.addEventListener("click", function () {
        drop.disabled = true;
        Svet.deleteStory(item.id).then(function () {
          openGroup.items.splice(openIndex, 1);
          if (!openGroup.items.length) { closeOverlay(); }
          else { openIndex = 0; paintOverlay(); }
          load();
        }).catch(function (e) {
          drop.disabled = false;
          note.textContent = Svet.hintText(e);
          note.classList.remove("is-hidden");
        });
      });
      controls.appendChild(drop);
    }
    frame.appendChild(controls);

    var closeOnBack = node("button", "sv-story-back", "×");
    closeOnBack.type = "button";
    closeOnBack.setAttribute("aria-label", "Закрыть историю");
    closeOnBack.addEventListener("click", closeOverlay);
    overlay.appendChild(closeOnBack);
    overlay.appendChild(frame);

    if (!item.viewed) {
      item.viewed = true;
      Svet.viewStory(item.id).catch(function () { /* история успела истечь */ });
    }
  }

  function open(group) {
    closeOverlay();
    lastFocus = document.activeElement;
    openGroup = group;
    openIndex = 0;
    overlay = node("div", "sv-story-overlay");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Истории " + (group.display_name || group.handle || ""));
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeOverlay();
    });
    document.body.appendChild(overlay);
    paintOverlay();
    var closeBtn = overlay.querySelector(".sv-story-back");
    if (closeBtn) closeBtn.focus();
    document.addEventListener("keydown", onKey);
  }

  function render() {
    list.innerHTML = "";
    groups.forEach(function (group) {
      var fresh = group.items.some(function (item) { return !item.viewed; });
      var button = node("button", "sv-story-ava" + (fresh ? " is-fresh" : ""));
      button.type = "button";
      button.setAttribute("aria-label",
        "Истории: " + (group.display_name || group.handle || "человек"));
      // Аватар внутри кольца: сиблинги складывались колонкой (пустое кольцо
      // сверху, квадрат снизу) — живая проба 09.12.2026 на полосе историй.
      var ring = node("span", "sv-story-ring" + (fresh ? " is-fresh" : ""));
      ring.appendChild(node("span", "sv-ava", initials(group.display_name)));
      button.appendChild(ring);
      button.appendChild(node("span", "sv-story-name", group.display_name || group.handle));
      button.addEventListener("click", function () { open(group); });
      list.appendChild(button);
    });
    var empty = groups.length === 0;
    note.classList.toggle("is-hidden", !empty);
    if (empty) note.textContent = "Историй пока нет — они живут сутки и исчезают.";
    if (window.SvetUI && SvetUI.fadeScroll) SvetUI.fadeScroll(list);
  }

  function load() {
    return Svet.stories().then(function (data) {
      groups = (data && data.groups) || [];
      render();
    }).catch(function () {
      groups = [];
      render();
    });
  }

  function paintPrompts() {
    var boxPrompts = document.getElementById("sv-story-prompts");
    if (!boxPrompts) return;
    // Темы — приглашение, а не задание: пропуск ничего не меняет и не
    // наказывается (ADR-38-02). Подсказка доступна и программам чтения экрана.
    var invite = "Идеи для истории — выбери или пропусти. Пропуск ничего не меняет.";
    boxPrompts.title = invite;
    boxPrompts.setAttribute("aria-label", invite);
    if (!boxPrompts.hasChildNodes()) {
      STORY_PROMPTS.forEach(function (text) {
        var chip = node("button", "sv-story-prompt", text);
        chip.type = "button";
        chip.setAttribute("aria-pressed", "false");
        chip.addEventListener("click", function () {
          chosenPrompt = (chosenPrompt === text) ? "" : text;
          paintPrompts();
        });
        boxPrompts.appendChild(chip);
      });
    }
    // Не пересоздаём кнопки: элемент с фокусом остаётся на месте после выбора.
    Array.prototype.forEach.call(boxPrompts.children, function (chip, i) {
      var on = STORY_PROMPTS[i] === chosenPrompt;
      chip.classList.toggle("is-active", on);
      chip.setAttribute("aria-pressed", String(on));
    });
  }

  if (add && fileInput) {
    add.addEventListener("click", function () { fileInput.click(); });
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (!file) return;
      add.disabled = true;
      Svet.publishStory(file, chosenPrompt, circleOnly.checked ? "circle" : "all").then(function () {
        add.disabled = false;
        return load();
      }).catch(function (e) {
        add.disabled = false;
        note.textContent = Svet.hintText(e);
        note.classList.remove("is-hidden");
      });
    });
  }

  // Лента ждёт этот промис и берёт кольца из того же ответа: истории живут
  // выше кадров, а второй запрос и повторная отрисовка полосы дня после ленты
  // сдвигали всё вниз (CLS на Slow 4G).
  var ready = Svet.boot().then(function (state) {
    if (state.mode !== "живой") { box.hidden = true; return; }
    box.hidden = false;
    // Сервер отвечает — ещё не значит, что человек вошёл. Гость видит ленту
    // историй, но не элементы публикации: кнопку «+», круг и готовые темы.
    // Показываем одну честную строку-приглашение вместо элементов, которые
    // привели бы к диалогу файла и только потом к отказу (задача 9.56).
    var circleLabel = circleOnly && circleOnly.parentNode;
    var guestInvite = document.getElementById("sv-stories-guest");
    var promptsBox = document.getElementById("sv-story-prompts");
    var promptTitle = document.getElementById("sv-story-prompt-title");
    if (!state.me) {
      if (add) add.classList.add("is-hidden");
      if (circleLabel) circleLabel.classList.add("is-hidden");
      if (promptsBox) promptsBox.classList.add("is-hidden");
      if (promptTitle) promptTitle.classList.add("is-hidden");
      if (guestInvite) guestInvite.classList.remove("is-hidden");
      return load();
    }
    if (add) add.classList.remove("is-hidden");
    if (circleLabel) circleLabel.classList.remove("is-hidden");
    if (guestInvite) guestInvite.classList.add("is-hidden");
    // «Кадр дня» уже назван в блоке «Сегодня». Здесь другая подсказка — идея
    // для истории, чтобы одно и то же слово не звучало на экране дважды.
    if (promptTitle) {
      promptTitle.textContent = "Идея для истории — выбери, если хочешь";
      promptTitle.classList.remove("is-hidden");
    }
    paintPrompts();
    return load();
  }).catch(function () { box.hidden = true; });
  window.SvetStories = {
    ready: ready,
    handles: function () {
      return groups.map(function (group) { return group.handle; })
        .filter(function (handle) { return !!handle; });
    }
  };
})();
