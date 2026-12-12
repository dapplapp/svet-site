// Свет — съёмка и пачка кадров. Камера добавляет по одному снимку, альбом —
// сразу несколько; порядок важен, потому что первый кадр становится обложкой.
// Черновик хранится только на этом устройстве и не уходит на сервер сам.
(function () {
  "use strict";

  if (typeof document === "undefined" || typeof window === "undefined") return;
  var Svet = window.Svet;
  if (!Svet) return;

  var MAX = 10;
  var DRAFT_KEY = "svet.compose.draft.v1";

  var notice = document.getElementById("sv-notice");
  var loginNote = document.getElementById("sv-login-note");
  var uploadHint = document.getElementById("sv-upload-hint");
  var shadowNote = document.getElementById("sv-shadow-note");
  var shadowText = document.getElementById("sv-shadow-text");
  var upload = document.getElementById("sv-upload");
  var done = document.getElementById("sv-done");
  var doneTitle = document.getElementById("sv-done-title");
  var who = document.getElementById("sv-who");

  var shoot = document.getElementById("sv-shoot");
  var firstHint = document.getElementById("sv-first-hint");
  var firstHintClose = document.getElementById("sv-first-hint-close");
  var FIRST_HINT_KEY = "svet.first.hint.v1";
  var pick = document.getElementById("sv-pick");
  var camera = document.getElementById("sv-camera");
  var album = document.getElementById("sv-file");
  var pickList = document.getElementById("sv-pick-list");
  var pickHint = document.getElementById("sv-pick-hint");
  var caption = document.getElementById("sv-caption");
  var counter = document.getElementById("sv-counter");
  var albumName = document.getElementById("sv-album");
  var weekly = document.getElementById("sv-weekly");
  var live = document.getElementById("sv-live");
  var send = document.getElementById("sv-send");
  var again = document.getElementById("sv-again");
  var draftBar = document.getElementById("sv-draft-bar");
  var draftText = document.getElementById("sv-draft-text");
  var draftReset = document.getElementById("sv-draft-reset");

  // Пачка в порядке публикации: [{file, url}]. Первый элемент — обложка.
  var chosen = [];
  var restoring = false;
  var draftNoticeTimer = null;

  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function say(text, kind) {
    notice.textContent = text;
    notice.classList.remove("is-hidden", "is-ok", "is-bad");
    notice.classList.add(kind === "ok" ? "is-ok" : "is-bad");
    if (kind === "ok") setTimeout(function () { notice.classList.add("is-hidden"); }, 5000);
  }

  function draftStatus(text, showReset) {
    if (!draftBar || !draftText) return;
    if (!text) {
      draftBar.classList.add("is-hidden");
      return;
    }
    draftText.textContent = text;
    draftBar.classList.remove("is-hidden");
    if (draftReset) draftReset.classList.toggle("is-hidden", showReset === false);
  }

  function hasDraftContent() {
    return chosen.length > 0 || !!caption.value || !!(albumName && albumName.value);
  }

  function clearDraft(silent) {
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* нет хранилища — не мешаем */ }
    if (!silent) draftStatus("", false);
  }

  function fileFromDataUrl(url, name, type) {
    var parts = String(url).split(",");
    if (parts.length < 2) throw new Error("bad");
    var head = parts[0];
    var body = parts[1];
    var mime = type || (head.match(/data:(.*?);base64/) || [null, "image/jpeg"])[1];
    var bin = atob(body);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var blob = new Blob([bytes], { type: mime });
    try {
      return new File([blob], name || "draft.jpg", { type: mime });
    } catch (e) {
      blob.name = name || "draft.jpg";
      return blob;
    }
  }

  function saveDraft() {
    if (restoring) return;
    if (!hasDraftContent()) {
      clearDraft(true);
      draftStatus("", false);
      return;
    }
    try {
      var items = [];
      chosen.forEach(function (item) {
        if (isVideo(item.file)) return; // видео в черновик не сохраняем (слишком тяжёлое)
        if (!item.url || String(item.url).indexOf("data:") !== 0) return;
        items.push({
          url: item.url,
          name: item.file && item.file.name ? item.file.name : "draft.jpg",
          type: item.file && item.file.type ? item.file.type : "image/jpeg"
        });
      });
      var payload = {
        v: 1,
        caption: caption.value || "",
        album: albumName ? (albumName.value || "") : "",
        items: items
      };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      var hasVideo = chosen.some(function (it) { return isVideo(it.file); });
      draftStatus(hasVideo
        ? "Черновик сохранён (видео на устройстве не хранится — добавь его перед публикацией)."
        : "Черновик сохранён на этом устройстве.", true);
    } catch (e) {
      draftStatus("Черновик не сохранился: на устройстве не хватило места.", true);
    }
  }

  function scheduleSave() {
    if (restoring) return;
    if (draftNoticeTimer) clearTimeout(draftNoticeTimer);
    draftNoticeTimer = setTimeout(function () {
      draftNoticeTimer = null;
      saveDraft();
    }, 250);
  }

  function resettingDraftState() {
    chosen = [];
    caption.value = "";
    if (albumName) albumName.value = "";
    live.checked = false;
    paintCounter();
    renderList();
  }

  function restoreDraft() {
    var raw;
    try { raw = localStorage.getItem(DRAFT_KEY); } catch (e) { return Promise.resolve(false); }
    if (!raw) return Promise.resolve(false);
    var data;
    try { data = JSON.parse(raw); } catch (e) {
      clearDraft(true);
      say("Черновик повреждён и очищен. Можно начать заново.", "bad");
      return Promise.resolve(false);
    }
    if (!data || data.v !== 1) {
      clearDraft(true);
      return Promise.resolve(false);
    }
    restoring = true;
    try {
      caption.value = String(data.caption || "").slice(0, 500);
      if (albumName) albumName.value = String(data.album || "").slice(0, 60);
      var items = Array.isArray(data.items) ? data.items.slice(0, MAX) : [];
      chosen = [];
      items.forEach(function (it) {
        if (!it || !it.url) return;
        try {
          var file = fileFromDataUrl(it.url, it.name, it.type);
          chosen.push({ file: file, url: it.url });
        } catch (e) { /* битый кадр пропускаем */ }
      });
      paintCounter();
      renderList();
      if (hasDraftContent()) {
        draftStatus("Черновик восстановлен на этом устройстве.", true);
        restoring = false;
        return Promise.resolve(true);
      }
      clearDraft(true);
      restoring = false;
      paintCounter();
      renderList();
      return Promise.resolve(false);
    } catch (e) {
      clearDraft(true);
      resettingDraftState();
      restoring = false;
      say("Черновик не удалось восстановить. Можно начать заново.", "bad");
      return Promise.resolve(false);
    }
  }

  function paintCounter() {
    var length = caption.value.length;
    counter.textContent = length + " / 500";
    counter.classList.toggle("is-near", length > 450);
  }

  caption.addEventListener("input", function () {
    paintCounter();
    scheduleSave();
  });
  if (albumName) albumName.addEventListener("input", scheduleSave);

  function paintHint() {
    if (!chosen.length) {
      pickHint.classList.add("is-hidden");
      pickHint.textContent = "";
      return;
    }
    pickHint.classList.remove("is-hidden");
    pickHint.textContent = chosen.length === 1
      ? "Один элемент — обложка публикации."
      : "Элементов: " + chosen.length + " из " + MAX + ". Первый — обложка; порядок можно поменять.";
  }

  function isVideo(file) {
    var t = (file && (file.type || "")).toLowerCase();
    if (t.indexOf("video/") === 0) return true;
    var n = ((file && file.name) || "").toLowerCase();
    return n.endsWith(".mp4") || n.endsWith(".webm");
  }

  function renderList() {
    pickList.innerHTML = "";
    chosen.forEach(function (item, index) {
      var cell = node("figure", "sv-pick-item");
      if (isVideo(item.file)) {
        var box = node("div", "sv-video-pick");
        box.setAttribute("aria-label", index === 0 ? "Обложка (видео)" : "Видео " + (index + 1));
        box.appendChild(node("span", "lux-badge sv-video-badge", "видео"));
        var name = (item.file && item.file.name) ? item.file.name : "видео";
        box.appendChild(node("p", "sv-meta", name));
        cell.appendChild(box);
      } else {
        var img = node("img");
        img.src = item.url;
        img.alt = index === 0 ? "Обложка публикации" : "Кадр " + (index + 1);
        cell.appendChild(img);
      }
      var bar = node("div", "sv-pick-bar");
      if (index === 0) bar.appendChild(node("span", "lux-badge is-on sv-pill", "обложка"));
      var tools = node("div", "sv-pick-tools");
      var left = node("button", "lux-btn lux-btn--small", "←");
      left.type = "button";
      left.title = "Раньше";
      left.setAttribute("aria-label", "Передвинуть элемент " + (index + 1) + " раньше");
      left.disabled = index === 0;
      left.addEventListener("click", function () { move(index, -1); });
      var right = node("button", "lux-btn lux-btn--small", "→");
      right.type = "button";
      right.title = "Позже";
      right.setAttribute("aria-label", "Передвинуть элемент " + (index + 1) + " позже");
      right.disabled = index === chosen.length - 1;
      right.addEventListener("click", function () { move(index, 1); });
      var del = node("button", "lux-btn lux-btn--small", "Убрать");
      del.type = "button";
      del.setAttribute("aria-label", "Убрать элемент " + (index + 1) + " из публикации");
      del.addEventListener("click", function () { remove(index); });
      tools.appendChild(left);
      tools.appendChild(right);
      tools.appendChild(del);
      bar.appendChild(tools);
      cell.appendChild(bar);
      pickList.appendChild(cell);
    });
    paintHint();
  }

  function move(index, delta) {
    var next = index + delta;
    if (next < 0 || next >= chosen.length) return;
    var tmp = chosen[index];
    chosen[index] = chosen[next];
    chosen[next] = tmp;
    renderList();
    scheduleSave();
  }

  function remove(index) {
    chosen.splice(index, 1);
    renderList();
    scheduleSave();
  }

  function readFile(file) {
    if (isVideo(file)) {
      return Promise.resolve("");
    }
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error("Файл не читается. Попробуй выложить его заново.")); };
      reader.readAsDataURL(file);
    });
  }

  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return Promise.resolve();
    var room = MAX - chosen.length;
    if (room <= 0) {
      say("В одной публикации — не больше " + MAX + " элементов. Убери лишние или выложи следующей пачкой.", "bad");
      return Promise.resolve();
    }
    if (files.length > room) {
      say("Добавлю первые " + room + " элементов: в одной публикации — не больше " + MAX + ".", "bad");
      files = files.slice(0, room);
    }
    // Файлы нормализуются и читаются по очереди, чтобы порядок выбора не терялся
    // и телефон не строил десять превью одновременно.
    var chain = Promise.resolve();
    files.forEach(function (got) {
      chain = chain.then(function () {
        return Svet.normalize(got).then(function (file) {
          return readFile(file).then(function (url) {
            chosen.push({ file: file, url: url });
          });
        }).catch(function (error) {
          say((error && error.message) || "Файл не читается.", "bad");
        });
      });
    });
    return chain.then(function () { renderList(); scheduleSave(); });
  }

  function watch(input) {
    input.addEventListener("change", function () {
      addFiles(input.files).then(function () { input.value = ""; });
    });
  }

  watch(camera);
  watch(album);

  // Подсказка в момент действия, а не до него: при первом нажатии «Снять кадр»
  // показываем одну короткую фразу рядом с камерой. Закрытие запоминается —
  // больше подсказка не мешает (pull revelation, NN/g).
  function hintSeen() {
    try { return window.localStorage.getItem(FIRST_HINT_KEY) === "1"; }
    catch (e) { return false; }
  }
  function markHintSeen() {
    try { window.localStorage.setItem(FIRST_HINT_KEY, "1"); } catch (e) {}
  }
  if (firstHintClose) {
    firstHintClose.addEventListener("click", function () {
      markHintSeen();
      if (firstHint) firstHint.classList.add("is-hidden");
    });
  }
  // Иконка рядом с текстом: действие читается и по знаку, и по подписи.
  if (window.SvetUI) {
    shoot.classList.add("sv-compose-entry");
    pick.classList.add("sv-compose-entry");
    shoot.innerHTML = SvetUI.icon("camera", 18) + "<span>Снять кадр</span>";
    pick.innerHTML = SvetUI.icon("folder", 18) + "<span>Из альбома</span>";
  }
  shoot.addEventListener("click", function () {
    if (firstHint && !hintSeen()) firstHint.classList.remove("is-hidden");
    camera.click();
  });
  pick.addEventListener("click", function () { album.click(); });

  function release() {
    send.disabled = false;
    send.textContent = "Выложить";
  }

  function resetForm() {
    chosen = [];
    camera.value = "";
    album.value = "";
    caption.value = "";
    if (albumName) albumName.value = "";
    live.checked = false;
    clearDraft();
    renderList();
    paintCounter();
    done.classList.add("is-hidden");
    upload.classList.remove("is-hidden");
    shoot.focus();
  }

  again.addEventListener("click", resetForm);

  function resetQuietly() {
    chosen = [];
    camera.value = "";
    album.value = "";
    caption.value = "";
    if (albumName) albumName.value = "";
    live.checked = false;
    clearDraft();
    renderList();
    paintCounter();
  }

  if (draftReset) {
    draftReset.addEventListener("click", function () {
      resettingDraftState();
      clearDraft();
      say("Черновик сброшен.", "ok");
    });
  }

  if (weekly) {
    weekly.addEventListener("change", function () {
      if (!weekly.checked) return;
      if (!caption.value) {
        var d = new Date();
        caption.value = "Кадры недели · " + d.toLocaleDateString("ru-RU") + " · место · съёмка: ";
      }
      counter.textContent = caption.value.length + " / 500";
    });
  }

  send.addEventListener("click", function () {
    if (!chosen.length) return say("Сними кадр или выбери файл из альбома.", "bad");
    if (weekly && weekly.checked && (chosen.length < 3 || chosen.length > 5)) {
      return say("Недельная подборка — от 3 до 5 кадров одной съёмки.", "bad");
    }
    if (!live.checked) {
      return say("Подтверди, что это живая съёмка — иначе нельзя.", "bad");
    }
    send.disabled = true;
    send.textContent = "Загружаю...";
    var files = chosen.map(function (item) { return item.file; });
    var folder = albumName ? albumName.value : "";
    var placeEl = document.getElementById("sv-place");
    var whenEl = document.getElementById("sv-publish-at");
    var trackEl = document.getElementById("sv-track");
    var when = whenEl && whenEl.value ? new Date(whenEl.value).toISOString() : "";
    var tracks = [];
    if (trackEl && trackEl.files && trackEl.files[0]) {
      tracks = files.map(function () { return null; });
      tracks[0] = trackEl.files[0];
    }
    var extra = {
      place: placeEl ? placeEl.value : "",
      publishAt: when,
      tracks: tracks
    };
    Svet.publish(files, caption.value, live.checked, folder, function (text) {
      say(text, "ok");
    }, extra).then(function () {
      release();
      // Профиль открыт с регистрации: кадр уходит в ленту и до поруки.
      doneTitle.textContent = files.length > 1 ? "Кадры в ленте" : "Кадр в ленте";
      upload.classList.add("is-hidden");
      notice.classList.add("is-hidden");
      done.classList.remove("is-hidden");
      resetQuietly();
    }).catch(function (error) {
      release();
      say(Svet.hintText(error), "bad");
    });
  });

  Svet.boot().then(function (state) {
    if (!state.me) {
      upload.classList.add("is-hidden");
      // Технические подробности нужны тому, кто вошёл и держит камеру.
      // Гостю оставляем одну честную карточку входа (визуальный проход 17.11).
      if (uploadHint) uploadHint.classList.add("is-hidden");
      loginNote.classList.remove("is-hidden");
      return;
    }
    if (uploadHint) uploadHint.classList.remove("is-hidden");
    who.classList.add("is-hidden");
    upload.classList.remove("is-hidden");
    var wait = state.me["ожидает"];
    if (wait) {
      shadowText.textContent = "Выложи " + wait["нужно"] + " " +
        (wait["нужно"] === 1 ? "живой кадр" : "живых кадра") + " — у тебя " +
        wait["кадров"] + ". Кадры уже видны людям; код и слово поручителя "
        + "откроют клуб с биржей и агентством.";
      shadowNote.classList.remove("is-hidden");
    }
    restoreDraft().then(function (restored) {
      if (!restored) {
        paintCounter();
        paintHint();
      }
    });
  });
})();
