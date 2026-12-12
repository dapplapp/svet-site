// Свет — клиент живых данных: лента, лайки, подписки, кадры, аккаунт.
// Контракт: docs/23-api.md. Если сервер не отвечает (страница открыта с диска,
// сервер не запущен), клиент честно переходит в режим демо на локальных данных
// и помечает его на экране. Никаких сторонних библиотек и внешних запросов.
var Svet = (function () {
  "use strict";

  var API = "/api/v1";
  // Нейтральная подпись кадра для скринридера (L2): один адрес для ленты,
  // профиля и поиска. Имя человека в `alt` не уходит — оно есть рядом в карточке.
  var ALT_FALLBACK = "живой кадр автора";
  var demoWanted = false;
  try {
    demoWanted = new window.URLSearchParams(window.location.search).get("demo") === "1";
  } catch (e) { demoWanted = false; }
  var state = { mode: "демо", me: null, demo: demoWanted };
  var booted = null;   // один ответ `/health` + `/me` на страницу
  var DEMO_SHOTS = [
    { img: "img/model-1.svg", who: "anja", name: "Аня (демо)", cap: "первая TFP · стритстайл" },
    { img: "img/model-2.svg", who: "maja", name: "Майя (демо)", cap: "дуэт недели · переход" },
    { img: "img/model-3.svg", who: "kira", name: "Кира (демо)", cap: "каталог · шоурум" },
    { img: "img/hero.svg", who: "anja", name: "Аня (демо)", cap: "челлендж #СветКадр" }
  ];

  function request(method, path, body) {
    var init = { method: method, headers: {}, credentials: "same-origin" };
    if (body instanceof FormData) {
      init.body = body;
    } else if (body !== undefined && body !== null) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    return fetch(API + path, init).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        return { status: response.status, data: data };
      });
    });
  }

  function fail(result) {
    var data = result.data || {};
    var err = new Error(data.message || "Сервер не ответил (" + result.status + ")");
    err.status = result.status;
    err.code = data.error;
    throw err;
  }

  function ok(result) {
    if (result.status >= 400) return fail(result);
    return result.data;
  }

  // ---------- демо-режим: локальные данные, честно помеченные ----------

  function localGet(key, fallback) {
    try {
      var raw = window.localStorage.getItem("svet_demo_" + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function localSet(key, value) {
    try { window.localStorage.setItem("svet_demo_" + key, JSON.stringify(value)); } catch (e) {}
  }

  function demoFeed() {
    var liked = localGet("likes", {});
    return DEMO_SHOTS.map(function (shot, index) {
      return {
        id: "demo" + index, caption: shot.cap + " · демо-кадр, плейсхолдер, не фото",
        image: shot.img, image_url: shot.img, handle: shot.who, display_name: shot.name,
        likes: 4 + index * 3 + (liked["demo" + index] ? 1 : 0), comments_count: 0,
        comments: [], liked_by_me: !!liked["demo" + index], following_author: false,
        created_at: "", demo: true
      };
    });
  }

  function demoToggleLike(id) {
    var liked = localGet("likes", {});
    liked[id] = !liked[id];
    localSet("likes", liked);
    return !!liked[id];
  }

  // ---------- маленькая копия кадра ----------
  // Копию строит устройство автора: сервер на стандартной библиотеке не перекодирует
  // картинки, а 2,5 МБ на каждый просмотр стены стоят дороже самого сервера
  // (`docs/33` §7). Копия — тот же снимок, только меньше: обязательство живого
  // кадра она не меняет, и если браузер не умеет её строить, кадр уходит без копии.

  var COPY_SIDE = 1080;     // максимальная сторона копии: стена читается и с неё
  var COPY_QUALITY = 0.72;  // типовый телефонный кадр выходит 100-250 КБ

  // Расшифровать файл, не касаясь `blob:`: политика страниц ядра разрешает
  // картинки только `'self' data:`, и адрес из `createObjectURL` браузер глушит
  // ещё до загрузки. `createImageBitmap` читает сам файл, а запасной путь ведёт
  // данные через `data:` — то, что политика уже разрешает.
  function decode(file) {
    if (window.createImageBitmap) {
      return window.createImageBitmap(file, { imageOrientation: "from-image" });
    }
    return new Promise(function (resolve, reject) {
      var reader = new window.FileReader();
      reader.onload = function () {
        var img = new window.Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error("снимок не читается")); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error("снимок не читается")); };
      reader.readAsDataURL(file);
    });
  }

  // ---------- нормализация незнакомых форматов ----------
  // Телефон снимает в `HEIC`/`AVIF`, которые сервер не принимает и не умеет
  // чистить: хранить такой оригинал значило бы хранить `GPS` и `Exif`. Если
  // браузер умеет открыть файл, устройство пересохраняет его в `JPEG` —
  // метаданные при пересохранении исчезают; если не умеет, человек сразу видит
  // объяснение, а битый файл на сервер не уходит (спека `mosaic-profile`).
  var NORMAL_SIDE = 2560;
  var NORMAL_MAX_BYTES = 8 * 1024 * 1024;
  var VIDEO_MAX_BYTES = 20 * 1024 * 1024;
  var VIDEO_MAX_SECONDS = 60;
  var SERVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
  var VIDEO_TYPES = ["video/mp4", "video/webm"];
  var FORMAT_MSG = "Браузер не открывает этот формат. Выбери JPEG, PNG, WebP, MP4 или WebM — или сними кадр камерой.";

  function isVideoFile(file) {
    var t = (file && (file.type || "")).toLowerCase();
    if (VIDEO_TYPES.indexOf(t) !== -1) return true;
    var n = ((file && file.name) || "").toLowerCase();
    return n.endsWith(".mp4") || n.endsWith(".webm");
  }

  function needsNormalize(file) {
    if (isVideoFile(file)) return false;
    return SERVER_TYPES.indexOf((file.type || "").toLowerCase()) === -1;
  }

  function normalize(file) {
    if (isVideoFile(file)) {
      if ((file.size || 0) > VIDEO_MAX_BYTES) {
        return Promise.reject(new Error("Видео больше 20 МБ. Выбери ролик покороче."));
      }
      // Проверка длительности — по возможности в браузере, без blob:-адресов.
      return new Promise(function (resolve, reject) {
        try {
          var reader = new FileReader();
          reader.onerror = function () {
            reject(new Error("Браузер не открывает это видео. Выбери MP4 или WebM."));
          };
          reader.onload = function () {
            var v = document.createElement("video");
            v.preload = "metadata";
            v.muted = true;
            v.onloadedmetadata = function () {
              var dur = v.duration || 0;
              if (isFinite(dur) && dur > VIDEO_MAX_SECONDS + 0.5) {
                return reject(new Error("Видео длиннее минуты. Выбери более короткий ролик."));
              }
              resolve(file);
            };
            v.onerror = function () {
              reject(new Error("Браузер не открывает это видео. Выбери MP4 или WebM."));
            };
            v.src = reader.result;
          };
          reader.readAsDataURL(file);
        } catch (e) {
          resolve(file);
        }
      });
    }
    if (!needsNormalize(file)) return Promise.resolve(file);
    var probe = document.createElement("canvas");
    if (!probe.getContext || !probe.toBlob) {
      return Promise.reject(new Error(FORMAT_MSG));
    }
    return decode(file).catch(function () {
      throw new Error(FORMAT_MSG);
    }).then(function (source) {
      var width = source.width || source.naturalWidth || 0;
      var height = source.height || source.naturalHeight || 0;
      var side = Math.max(width, height);
      if (!side) throw new Error(FORMAT_MSG);
      var scale = side > NORMAL_SIDE ? NORMAL_SIDE / side : 1;
      probe.width = Math.max(1, Math.round(width * scale));
      probe.height = Math.max(1, Math.round(height * scale));
      var ctx = probe.getContext("2d");
      if (!ctx) throw new Error(FORMAT_MSG);
      ctx.drawImage(source, 0, 0, probe.width, probe.height);
      return new Promise(function (resolve, reject) {
        probe.toBlob(function (blob) {
          if (!blob || blob.size === 0) return reject(new Error(FORMAT_MSG));
          if (blob.size > NORMAL_MAX_BYTES) {
            return reject(new Error("Кадр после пересохранения больше 8 МБ. " +
              "Выбери снимок поменьше."));
          }
          resolve(window.File
            ? new window.File([blob], "frame.jpg", { type: "image/jpeg" })
            : blob);
        }, "image/jpeg", 0.9);
      });
    });
  }

  function makeCopy(file) {
    if (isVideoFile(file)) {
      // Постер для видео: кадр из ролика на устройстве автора, без blob:-адресов.
      return new Promise(function (resolve) {
        try {
          var reader = new FileReader();
          reader.onerror = function () { resolve(null); };
          reader.onload = function () {
            try {
              var v = document.createElement("video");
              v.preload = "auto";
              v.muted = true;
              v.playsInline = true;
              var done = false;
              function finish(blob) {
                if (done) return;
                done = true;
                resolve(blob || null);
              }
              v.addEventListener("loadeddata", function () {
                try { v.currentTime = 0; } catch (e) {}
              });
              v.addEventListener("seeked", function () {
                try {
                  var probe = document.createElement("canvas");
                  var w = v.videoWidth || 0, h = v.videoHeight || 0;
                  if (!w || !h || !probe.getContext || !probe.toBlob) return finish(null);
                  var side = Math.max(w, h);
                  var scale = side > COPY_SIDE ? COPY_SIDE / side : 1;
                  probe.width = Math.max(1, Math.round(w * scale));
                  probe.height = Math.max(1, Math.round(h * scale));
                  var ctx = probe.getContext("2d");
                  if (!ctx) return finish(null);
                  ctx.drawImage(v, 0, 0, probe.width, probe.height);
                  probe.toBlob(function (blob) { finish(blob); }, "image/jpeg", COPY_QUALITY);
                } catch (e) { finish(null); }
              });
              v.addEventListener("error", function () { finish(null); });
              setTimeout(function () { finish(null); }, 4000);
              v.src = reader.result;
            } catch (e) { resolve(null); }
          };
          reader.readAsDataURL(file);
        } catch (e) { resolve(null); }
      });
    }
    var probe = document.createElement("canvas");
    if (!probe.getContext || !probe.toBlob) return Promise.resolve(null);
    return decode(file).then(function (source) {
      var width = source.width || source.naturalWidth || 0;
      var height = source.height || source.naturalHeight || 0;
      var side = Math.max(width, height);
      if (!side) return null;
      var scale = side > COPY_SIDE ? COPY_SIDE / side : 1;
      probe.width = Math.max(1, Math.round(width * scale));
      probe.height = Math.max(1, Math.round(height * scale));
      var ctx = probe.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(source, 0, 0, probe.width, probe.height);
      return new Promise(function (resolve) {
        probe.toBlob(function (blob) {
          resolve(blob && blob.size > 0 && blob.size < file.size ? blob : null);
        }, "image/jpeg", COPY_QUALITY);
      });
    }).catch(function () {
      return null;
    });
  }

  // Описание кадра для скринридера — один адрес для карточки публикации и для
  // отдельного элемента карусели: сначала поле кадра, потом готовый `alt`
  // медиа, потом `alt` обложки из `images`. Пустое значение заменяется
  // нейтральной подписью; подписи и имени автора здесь нет.
  function frameAlt(item) {
    var custom = "";
    if (item && item.alt_text) custom = String(item.alt_text);
    if (!custom.trim() && item && item.alt) custom = String(item.alt);
    if (!custom.trim() && item && item.images && item.images.length) {
      custom = String(item.images[0].alt || "");
    }
    return custom.trim() || ALT_FALLBACK;
  }

  // ---------- наружу ----------

  return {
    state: state,
    ALT_FALLBACK: ALT_FALLBACK,
    frameAlt: frameAlt,

    // Свет кадра живёт в оболочке (`SvetUI.tintFrom`): сэмпл не обязан
    // тянуть `net.js` на страницы без него, а страница без оболочки свет
    // просто не зажигает.
    tintFrom: function (url, apply) {
      var ui = window.SvetUI;
      if (ui && ui.tintFrom) ui.tintFrom(url, apply);
      else if (typeof apply === "function") apply(null);
    },
    tintApply: function (el, tint) {
      var ui = window.SvetUI;
      if (ui && ui.tintApply) ui.tintApply(el, tint);
    },

    // Один вызов на страницу: узнаём, живой ли сервер, кто вошёл и включена ли
    // переписка. Про письмо интерфейс судит по слову сервера, а не по догадке:
    // на бою переписка стоит на тормозе до ответа юриста (docs/27 §10 №9).
    // Ответ один на страницу: каждый модуль зовёт `boot()`, но `/health` и
    // `/me` уходят один раз. Повтор читал бы те же данные и грузил сервер
    // вдвое (на одной странице их два: оболочка и лента).
    boot: function () {
      if (booted) return booted;
      booted = request("GET", "/health").then(function (result) {
        if (result.status >= 400) throw new Error("сервер не ответил");
        state.mode = "живой";
        state.dm = (result.data && result.data["переписка"]) || null;
        // Глобальный юридический тормоз `--no-comments` живёт на сервере и не
        // снимается правилом отдельного кадра. Неизвестное значение (старый
        // сервер, сбой) остаётся `null` — интерфейс трактует его как выключенное.
        state.comments = (result.data && result.data["комментарии"]) || null;
        if (typeof window !== "undefined" && window.dispatchEvent && window.Event) {
          try { window.dispatchEvent(new window.Event("svet-comments-state")); } catch (e) {}
        }
        return request("GET", "/me");
      }).then(function (result) {
        state.me = result.status < 400 ? result.data.user : null;
        return state;
      }).catch(function () {
        state.mode = "демо";
        state.me = null;
        state.dm = null;
        // Без ответа `/health` неизвестно, включены ли комментарии, — значит
        // юридический контур закрыт по умолчанию.
        state.comments = null;
        return state;
      });
      return booted;
    },

    // Второй аргумент — вид ленты. Вкладка «Обсуждения» читает тот же адрес с
    // меткой `view`: карточки разговоров приходят счётчиком и превью, а не
    // всеми репликами, чтобы лента не тащила чужие разговоры на каждый кадр.
    feed: function (cursor, view, mode) {
      if (state.mode !== "живой") return Promise.resolve({ items: demoFeed(), next_cursor: null });
      var path = "/feed?limit=12" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
      if (view === "обсуждения") path += "&view=" + encodeURIComponent(view);
      if (mode === "общее") path += "&mode=" + encodeURIComponent(mode);
      return request("GET", path).then(ok);
    },

    // Второй аргумент — чтение разговора в ленте: метка удерживает счёт
    // просмотров, который начисляется только при переходе по прямой ссылке.
    post: function (id, comments) {
      if (state.mode !== "живой") {
        return Promise.reject(new Error("в демо разговор живёт на сервере"));
      }
      var path = "/posts/" + encodeURIComponent(id) + (comments ? "?comments=1" : "");
      // Третий аргумент (`limit`) читается через `arguments`: сигнатура в две
      // строки зафиксирована стражом `test_views`, который режет тело функции
      // по её адресу. Поведение это не меняет — вызов с тремя аргументами
      // работает как `post(id, comments, limit)`.
      var limit = arguments[2];
      if (comments && limit) path += "&limit=" + encodeURIComponent(limit);
      return request("GET", path).then(ok);
    },

    user: function (handle) {
      if (state.mode !== "живой") {
        var posts = demoFeed().filter(function (p) { return p.handle === handle; });
        if (!posts.length) return Promise.reject(new Error("демо-профиля нет"));
        return Promise.resolve({
          id: handle, handle: handle, display_name: posts[0].display_name, role: "model",
          stats: { posts: posts.length, likes: 7, followers: 1, following: 0 },
          following: false, posts: posts, demo: true
        });
      }
      return request("GET", "/users/" + encodeURIComponent(handle)).then(ok);
    },

    // Интересы другого человека для страницы профиля. Только для вошедших:
    // гость получает 401, профиль без поруки или отозванное распространение — 404.
    // Ответ — `{items: ["аниме", ...]}`: только названия, без чужих id.
    userInterests: function (handle) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/users/" + encodeURIComponent(handle) + "/interests").then(ok);
    },

    // Готовые и свои названия направлений: список и выбор — только по входу,
    // гость витрины их не получает ни на одной странице.
    interests: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/interests").then(ok);
    },

    myInterests: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/me/interests").then(ok);
    },

    addInterest: function (name) {
      if (state.mode !== "живой") {
        return Promise.reject(new Error("Демо-режим: свои интересы сохраняются на живой площадке."));
      }
      return request("POST", "/interests", {name: name}).then(ok);
    },

    setInterests: function (ids) {
      if (state.mode !== "живой") {
        return Promise.reject(new Error("Демо-режим: интересы сохраняются на живой площадке."));
      }
      return request("POST", "/me/interests", {ids: ids}).then(ok);
    },

    toggleLike: function (id) {
      if (state.mode !== "живой") {
        return Promise.resolve({ liked: demoToggleLike(id) });
      }
      return request("POST", "/posts/" + id + "/like", {}).then(ok);
    },

    toggleFollow: function (handle) {
      if (state.mode !== "живой") {
        var off = localGet("follows", {});
        off[handle] = !off[handle];
        localSet("follows", off);
        return Promise.resolve({ following: !!off[handle], demo: true });
      }
      return request("POST", "/users/" + encodeURIComponent(handle) + "/follow", {}).then(ok);
    },

    // `quote` — номер реплики, на которую человек отвечает цитатой. Родитель
    // (`parent`) и цитата — разные вещи: ответ на ответ сохраняет настоящего
    // родителя, а цитата только показывает, на какие слова человек отвечал.
    comment: function (id, body, parent, quote) {
      if (state.mode !== "живой") return Promise.reject(new Error("в демо комментарии только на живом сервере"));
      var payload = { body: body };
      if (parent) payload.parent = parent;
      if (quote) payload.quote = quote;
      return request("POST", "/posts/" + id + "/comments", payload).then(ok);
    },

    // Ветка комментариев: одобрение реплики, закрепление и режим проверки
    // разговора. Право над чужими словами сервер берёт из грантов, а не из
    // того, что кнопка нарисована, — интерфейс лишь показывает доступное.
    approveComment: function (id, approve) {
      if (state.mode !== "живой") return Promise.reject(new Error("Комментарии сейчас выключены."));
      return request("POST", "/comments/" + id + "/approve", { approve: approve }).then(ok);
    },

    pinComment: function (id) {
      if (state.mode !== "живой") return Promise.reject(new Error("Комментарии сейчас выключены."));
      return request("POST", "/comments/" + id + "/pin", {}).then(ok);
    },

    commentReview: function (id, on) {
      if (state.mode !== "живой") return Promise.reject(new Error("Комментарии сейчас выключены."));
      return request("POST", "/posts/" + id + "/comments-review", { on: on }).then(ok);
    },

    report: function (id, reason) {
      if (state.mode !== "живой") return Promise.reject(new Error("в демо жалобы не работают"));
      return request("POST", "/reports", { post_id: id, reason: reason }).then(ok);
    },

    reportComment: function (id, reason) {
      if (state.mode !== "живой") {
        return Promise.reject(new Error("в демо жалобы на комментарии не работают"));
      }
      return request("POST", "/comments/" + encodeURIComponent(id) + "/report",
                     { reason: reason }).then(ok);
    },

    hideComment: function (id, reportId) {
      if (state.mode !== "живой")
        return Promise.reject(new Error("Комментарии сейчас выключены."));
      return request("POST", "/comments/" + encodeURIComponent(id) + "/remove",
                     { report_id: reportId }).then(ok);
    },

    dropComment: function (id) {
      if (state.mode !== "живой")
        return Promise.reject(new Error("Комментарии сейчас выключены."));
      return request("DELETE", "/comments/" + encodeURIComponent(id), {}).then(ok);
    },

    // Автор кадра скрывает чужую реплику под своим кадром: мягкая пометка,
    // без жалобы и без модератора.
    hideOwnComment: function (id) {
      if (state.mode !== "живой")
        return Promise.reject(new Error("Комментарии сейчас выключены."));
      return request("POST", "/comments/" + encodeURIComponent(id) + "/hide",
                     {}).then(ok);
    },

    // Жалоба на человека: тот же канал, что на кадр, но предмет — аккаунт.
    reportUser: function (handle, reason, note) {
      if (state.mode !== "живой")
        return Promise.reject(new Error("в демо жалобы на человека не работают"));
      return request("POST", "/reports",
                     {user: handle, reason: reason, note: note || ""}).then(ok);
    },

    // Пометка «живой человек»: ставит и снимает только грант гаранта.
    setVerified: function (handle, on) {
      return request("POST", "/users/" + encodeURIComponent(handle) + "/verify",
                     {on: !!on}).then(ok);
    },

    // Очередь модерации: открытые жалобы вместе с тем, о чём они.
    reports: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/reports").then(ok);
    },

    // Разобранные жалобы: кем/когда/почему закрыта. Журнал действий живёт
    // 92 суток, а след — столько же, сколько жалоба (решение №65).
    closedReports: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/reports/closed").then(ok);
    },

    closeReport: function (id, note) {
      return request("POST", "/reports/" + encodeURIComponent(id) + "/close",
                     { note: note || "" }).then(ok);
    },

    takeDown: function (postId, reportId) {
      return request("POST", "/posts/" + encodeURIComponent(postId) + "/remove",
                     { report_id: reportId }).then(ok);
    },

    // Публикация: один кадр или пачка. Каждое фото нормализуется и получает
    // маленькую копию на устройстве, пары уходят в том же порядке — первый кадр
    // становится обложкой. `files` — File или массив File.
    // onPhase — необязательный обработчик честного статуса для долгой операции:
    // подготовка файла → построение копии → отправка. Не меняет контракт ответа.
    publish: function (files, caption, live, album, onPhase, extra) {
      extra = extra || {};
      if (state.mode !== "живой") return Promise.reject(new Error("сервер не запущен"));
      var phase = typeof onPhase === "function" ? onPhase : function () {};
      var list = Array.isArray(files) ? files.slice() : [files];
      var prepared = [];
      function step(index) {
        if (index >= list.length) return Promise.resolve(prepared);
        phase("Готовлю кадр " + (index + 1) + " из " + list.length);
        return normalize(list[index]).then(function (author) {
          phase("Строю копию для ленты");
          return makeCopy(author).then(function (copy) {
            prepared.push({ author: author, copy: copy });
            return step(index + 1);
          });
        });
      }
      return step(0).then(function (pairs) {
        phase("Отправляю");
        var form = new FormData();
        pairs.forEach(function (pair, index) {
          form.append("photo", pair.author);
          if (pair.copy) form.append("preview", pair.copy, "copy.jpg");
          var track = (extra.tracks || [])[index];
          if (track) form.append("track", track, "subs.vtt");
        });
        form.append("caption", caption || "");
        form.append("live", live ? "1" : "0");
        if (album) form.append("album", album);
        if (extra.place) form.append("place", extra.place);
        if (extra.publishAt) form.append("publish_at", extra.publishAt);
        return request("POST", "/posts", form).then(ok);
      });
    },

    // Истории: живое фото на сутки. Те же normalize/makeCopy, что у кадров, —
    // авторский файл и маленькая копия строятся на устройстве, не на сервере.
    stories: function () {
      return request("GET", "/stories").then(ok);
    },
    rewind: function () {
      return request("GET", "/rewind").then(ok);
    },
    circle: function () {
      return request("GET", "/circle").then(ok);
    },
    circleAdd: function (handle) {
      return request("POST", "/circle/" + encodeURIComponent(handle)).then(ok);
    },
    circleRemove: function (handle) {
      return request("DELETE", "/circle/" + encodeURIComponent(handle)).then(ok);
    },
    publishStory: function (file, caption, audience) {
      if (state.mode !== "живой") return Promise.reject(new Error("сервер не запущен"));
      return normalize(file).then(function (author) {
        return makeCopy(author).then(function (copy) {
          var form = new FormData();
          form.append("photo", author);
          if (copy) form.append("preview", copy, "copy.jpg");
          form.append("caption", caption || "");
          form.append("audience", audience === "circle" ? "circle" : "all");
          form.append("live", "1");
          return request("POST", "/stories", form).then(ok);
        });
      });
    },
    viewStory: function (id) {
      return request("POST", "/stories/" + encodeURIComponent(id) + "/view").then(ok);
    },
    deleteStory: function (id) {
      return request("DELETE", "/stories/" + encodeURIComponent(id)).then(ok);
    },
    highlightStory: function (id, on) {
      return request("POST", "/stories/" + encodeURIComponent(id) + "/highlight",
                     {on: !!on}).then(ok);
    },

    // Тихие счётчики (L3): своя настройка показа числа лайков. По умолчанию
    // скрыто; число всё равно считается ядром и видно автору по гранту.
    showLikeCount: function (show) {
      return request("POST", "/me/like-count", {show: !!show}).then(ok);
    },

    // Правило комментариев на своём кадре (L4): «участники клуба» или
    // «выключены». Старые реплики при «выключены» остаются читаемыми.
    setCommentsMode: function (id, mode) {
      return request("POST", "/posts/" + encodeURIComponent(id) + "/comments-mode",
                     {mode: mode}).then(ok);
    },

    // Правка подписи, описания для скринридера и папки своей публикации.
    // `fields` — только изменённые поля; чужая публикация не откроется.
    editPost: function (id, fields) {
      return request("POST", "/posts/" + encodeURIComponent(id) + "/edit",
                     fields || {}).then(ok);
    },

    // Назначить обложкой один из кадров карусели (порядок просмотра не меняется).
    setCover: function (id, position) {
      return request("POST", "/posts/" + encodeURIComponent(id) + "/cover",
                     { position: position }).then(ok);
    },

    // Перенести свой кадр в папку или убрать подпись (папка — личная).
    movePost: function (id, album) {
      return request("POST", "/posts/" + encodeURIComponent(id) + "/album",
                     { album: album || "" }).then(ok);
    },

    // Закрепление своего кадра в сетке профиля: не больше трёх, открепление
    // возвращает кадр в общий порядок.
    pinPost: function (id, on) {
      return request("POST", "/posts/" + encodeURIComponent(id) + "/pin",
                     { on: on !== false }).then(ok);
    },

    // Ручной порядок сетки профиля: позиция считается с нуля, влияет только на
    // сетку хозяина.
    setPostPosition: function (id, position) {
      return request("POST", "/posts/" + encodeURIComponent(id) + "/position",
                     { position: position }).then(ok);
    },

    // Личный архив: убрать публикацию из публичного профиля или вернуть её.
    archivePost: function (id, on) {
      return request("POST", "/posts/" + encodeURIComponent(id) + "/archive",
                     { on: on !== false }).then(ok);
    },

    // Архив владельца профиля (только свой).
    userArchive: function (handle) {
      return request("GET", "/users/" + encodeURIComponent(handle) + "?view=archive").then(ok);
    },

    // Нормализация незнакомых форматов на устройстве: превью и публикация
    // показывают и отправляют один и тот же пересохранённый кадр.
    normalize: normalize,

    login: function (handle, password) {
      return request("POST", "/login", { handle: handle, password: password })
        .then(function (result) {
          var data = ok(result);
          state.me = data.user;
          state.mode = "живой";
          return data.user;
        });
    },

    signup: function (payload) {
      return request("POST", "/signup", payload).then(function (result) {
        var data = ok(result);
        state.me = data.user;
        state.mode = "живой";
        return data.user;
      });
    },

    logout: function () {
      return request("POST", "/logout", {}).then(function () { state.me = null; });
    },

    // Смена пароля: текущий нужен, чтобы чужой телефон не сменил его молча.
    // Сервер гасит остальные сеансы, этот остаётся.
    changePassword: function (current, next) {
      return request("POST", "/me/password",
                     {current: current, new: next});
    },

    // Имя и «о себе»: ник не меняется, это адрес профиля и вход в клуб.
    updateProfile: function (displayName, bio) {
      return request("POST", "/me/profile",
                     {display_name: displayName, bio: bio}).then(function (result) {
        var data = ok(result);
        state.me = data.user;
        return data.user;
      });
    },

    // Своя роль в каталоге: только из списка, который человек выбирает сам
    // (`SELF_ROLES`). Роли витрины «агентство» и «гарант» здесь не доступны —
    // их назначает владелец, и эта смена не даёт прав над чужими данными.
    changeRole: function (role) {
      if (state.mode !== "живой") {
        return Promise.reject(new Error(
          "Демо-режим: роль меняется только на живой площадке."));
      }
      return request("POST", "/me/role", {role: role}).then(function (result) {
        var data = ok(result);
        state.me = data.user;
        return data.user;
      });
    },

    // Аватар — свой живой кадр или пустая строка (инициал).
    setAvatar: function (postId) {
      return request("POST", "/me/avatar", {post_id: postId || ""})
        .then(function (result) {
          var data = ok(result);
          state.me = data.user;
          return data.user;
        });
    },

    dropPost: function (id) {
      return request("DELETE", "/posts/" + encodeURIComponent(id), {}).then(ok);
    },

    dropAccount: function () {
      return request("DELETE", "/account").then(function () { state.me = null; });
    },

    // Согласия: версия на сервере, человек выбирает только документ.
    // Ответ сервера (`consents`) и есть источник правды — переспрашиваем его,
    // а не додумываем состояние локально.
    revokeConsent: function (doc) {
      return request("POST", "/consents/revoke", { doc: doc }).then(function (result) {
        var data = ok(result);
        return request("GET", "/me").then(function (again) {
          var fresh = ok(again);
          state.me = fresh.user;
          return data;
        });
      });
    },

    acceptConsent: function (doc) {
      return request("POST", "/consents", { doc: doc }).then(function () {
        return request("GET", "/me").then(function (result) {
          var data = ok(result);
          state.me = data.user;
          return data.user;
        });
      });
    },

    // Режимы (docs/12 §9 №38): включает сам человек, и каждый открывает только
    // его собственные возможности. Право над чужими данными здесь получить
    // нельзя в принципе — его выдаёт владелец вне HTTP.
    setMode: function (kind, on) {
      if (state.mode !== "живой") {
        return Promise.reject(new Error(
          "Демо-режим: режим включается только на живой площадке."));
      }
      return request("POST", "/modes", { kind: kind, on: on !== false })
        .then(function (result) {
          var data = ok(result);
          return request("GET", "/me").then(function (again) {
            var fresh = ok(again);
            state.me = fresh.user;
            return data;
          });
        });
    },

    // Ростер агентства (docs/13 §8.7). Приглашение — ещё не ростер: права на
    // анкету появляется только после подтверждения модели.
    roster: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/roster").then(ok);
    },

    invite: function (handle) {
      return request("POST", "/roster/invites", { model: handle }).then(ok);
    },

    confirmInvite: function (id, fields) {
      return request("POST", "/roster/invites/" + encodeURIComponent(id) + "/confirm",
                     fields ? { fields: fields } : {}).then(ok);
    },

    declineInvite: function (id) {
      return request("POST", "/roster/invites/" + encodeURIComponent(id) + "/decline", {})
        .then(ok);
    },

    leaveRoster: function (id) {
      return request("DELETE", "/roster/" + encodeURIComponent(id)).then(ok);
    },

    reportInvite: function (id, reason) {
      return request("POST", "/roster/invites/" + encodeURIComponent(id) + "/report",
                     { reason: reason }).then(ok);
    },

    // Инвайт-вход закрытого клуба (TODO 8.8): коды выдаёт человек, гасит новичок,
    // оживляет порука. Квота — погашения, у владельца без счёта.
    issueInviteCode: function () {
      return request("POST", "/invites", {}).then(ok);
    },

    // Код, который дал человек внутри: открытый профиль привязывает
    // приглашение, а не входит в клуб. Вход — после живого кадра и поруки.
    // Обёртка возвращает ответ сервера, чтобы страница обновила /me.
    claimClubInvite: function (code) {
      return request("POST", "/club/invite", { code: code }).then(ok);
    },

    myInviteCodes: function () {
      if (state.mode !== "живой") {
        return Promise.resolve({ codes: [], quota: 3, used: 0, left: 0,
                                 unlimited: false, "ждут": [] });
      }
      return request("GET", "/invites").then(ok);
    },

    confirmShadow: function (code) {
      return request("POST", "/invites/" + encodeURIComponent(code) + "/confirm",
                     {}).then(ok);
    },

    refuseShadow: function (code) {
      return request("POST", "/invites/" + encodeURIComponent(code) + "/refuse",
                     {}).then(ok);
    },

    inviteTree: function () {
      if (state.mode !== "живой") return Promise.resolve({ "приведённые": [] });
      return request("GET", "/invites/tree").then(ok);
    },

    handshakes: function (handle) {
      if (state.mode !== "живой") return Promise.resolve({ "рукопожатия": null });
      return request("GET", "/users/" + encodeURIComponent(handle) + "/handshakes")
        .then(ok);
    },

    myGrants: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/me/grants").then(ok);
    },

    myViews: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/me/views").then(ok);
    },

    myEvents: function (cursor) {
      if (state.mode !== "живой") return Promise.resolve({ items: [], unread: 0, next: null });
      var path = "/me/events?limit=30";
      if (cursor) path += "&cursor=" + encodeURIComponent(cursor);
      return request("GET", path).then(ok);
    },

    markEventsRead: function (beforeId) {
      if (state.mode !== "живой") return Promise.resolve({ ok: true, unread: 0 });
      var body = {};
      if (beforeId) body.before_id = beforeId;
      return request("POST", "/me/events/read", body).then(ok);
    },

    pushConfig: function () {
      if (state.mode !== "живой") return Promise.resolve({ enabled: false, public_key: "" });
      return request("GET", "/push/config").then(ok);
    },

    pushSubscriptions: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/me/push/subscriptions").then(ok);
    },

    pushSubscribe: function (subscription) {
      return request("POST", "/push/subscribe", { subscription: subscription }).then(ok);
    },

    pushUnsubscribe: function (endpoint) {
      return request("POST", "/push/unsubscribe", { endpoint: endpoint }).then(ok);
    },

    // Витрина агентств (docs/23 §0.4): публичная и слепая — счётчики
    // и рейтинг, ни имён моделей, ни их идентификаторов. Без сервера
    // честно отдаём пусто: выдумывать агентства в демо нельзя.
    agents: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/agents").then(ok);
    },

    // Каталог людей для поиска. `q` — слово, ник или ниша; без сервера
    // честно отдаём пусто: выдуманных людей в демо нет (№60).
    profiles: function (q, limit) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      var path = "/profiles?limit=" + (limit || 24);
      if (q) path += "&q=" + encodeURIComponent(q);
      return request("GET", path).then(ok);
    },

    // Кадры по тегу подписи (9.176): серверный индекс, предикат общей ленты.
    byTag: function (tag) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      var clean = String(tag || "").replace(/^#+/, "");
      if (!clean) return Promise.resolve({ items: [] });
      return request("GET", "/tags/" + encodeURIComponent(clean)).then(ok);
    },

    byWord: function (word) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      if (!word || String(word).trim().length < 2) return Promise.resolve({ items: [] });
      return request("GET", "/search/frames?q=" + encodeURIComponent(word)).then(ok);
    },

    // Кадры одного места текстом автора (9.186): предикат ленты и тега.
    byPlace: function (place) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      var clean = String(place || "").trim();
      if (clean.length < 2) return Promise.resolve({ items: [] });
      return request("GET", "/place/" + encodeURIComponent(clean)).then(ok);
    },

    // Поиск людей по интересу — только внутри клуба: сервер требует вход и
    // отдаёт живых авторов с активным распространением. Гостевая витрина
    // здесь не участвует — она не знает ни интересов, ни этого адреса.
    people: function (opts) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      var interest = (opts && opts.interest || "").trim();
      if (!interest) return Promise.resolve({ items: [] });
      var path = "/people?interest=" + encodeURIComponent(interest);
      if (opts && opts.limit) path += "&limit=" + encodeURIComponent(opts.limit);
      return request("GET", path).then(ok);
    },

    // Книга сделок человека: только свои — чужие переговоры это коммерческая
    // тайна, а не каталог (docs/23 §2).
    deals: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/deals").then(ok);
    },

    block: function (handle, on) {
      var verb = on ? "block" : "unblock";
      return request("POST", "/users/" + encodeURIComponent(handle) + "/" + verb, {}).then(ok);
    },

    // Мут без блокировки (9.175): тихий отказ, человек о нём не узнаёт.
    mute: function (handle, on) {
      var verb = on ? "mute" : "unmute";
      return request("POST", "/users/" + encodeURIComponent(handle) + "/" + verb, {}).then(ok);
    },

    // Свои скрытые слова (9.175): список принадлежит одному человеку.
    hiddenWords: function () {
      if (state.mode !== "живой") return Promise.resolve({ words: [] });
      return request("GET", "/me/hidden-words").then(ok);
    },
    addHiddenWord: function (word) {
      return request("POST", "/me/hidden-words", { word: word }).then(ok);
    },
    removeHiddenWord: function (word) {
      return request("DELETE", "/me/hidden-words", { word: word }).then(ok);
    },

    // Партнёрская метка кадра (9.177): предложение автора, решение бренда.
    partnerPropose: function (postId, handle) {
      return request("POST", "/posts/" + encodeURIComponent(postId) + "/partner",
                     { handle: handle }).then(ok);
    },
    partnerDecide: function (postId, accept) {
      return request("POST", "/posts/" + encodeURIComponent(postId) + "/partner/decision",
                     { accept: accept }).then(ok);
    },
    partnerRemove: function (postId) {
      return request("DELETE", "/posts/" + encodeURIComponent(postId) + "/partner", {}).then(ok);
    },
    partnerProposals: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/me/partner-proposals").then(ok);
    },

    // Двухфакторный вход (9.178): второй шаг входа и кабинет.
    loginTotp: function (challenge, code) {
      return request("POST", "/login/totp",
                     { challenge: challenge, code: code }).then(ok);
    },
    totpStart: function () {
      return request("POST", "/me/totp/start", {}).then(ok);
    },
    totpConfirm: function (code) {
      return request("POST", "/me/totp/confirm", { code: code }).then(ok);
    },
    myPostStats: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/me/post-stats").then(ok);
    },
    tokensBalance: function () {
      if (state.mode !== "живой") return Promise.resolve({ balance: 0, услуги: [] });
      return request("GET", "/tokens/balance").then(ok);
    },
    spendTokens: function (service) {
      return request("POST", "/me/tokens/spend", { service: service }).then(ok);
    },

    totpDisable: function (password, code) {
      return request("POST", "/me/totp/disable",
                     { password: password, code: code }).then(ok);
    },

    // Закладки: сервер — правда, браузер — кэш. Первая фаза жила только в
    // браузере; после входа локальное молча переезжает на сервер.
    save: function (id) {
      if (state.mode !== "живой") {
        var list = [];
        try {
          list = JSON.parse(window.localStorage.getItem("svet_saves") || "[]");
        } catch (e) { list = []; }
        var at = list.indexOf(id);
        if (at >= 0) list.splice(at, 1);
        else list.push(id);
        try {
          window.localStorage.setItem("svet_saves", JSON.stringify(list.slice(-200)));
        } catch (e) {}
        return Promise.resolve({ saved: at < 0, demo: true });
      }
      return request("POST", "/posts/" + encodeURIComponent(id) + "/save", {}).then(ok);
    },

    mySaves: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/saves").then(ok);
    },

    syncSaves: function () {
      if (state.mode !== "живой" || !state.me) return Promise.resolve(null);
      var local = [];
      try {
        local = JSON.parse(window.localStorage.getItem("svet_saves") || "[]");
      } catch (e) { local = []; }
      if (!Array.isArray(local)) local = [];
      return request("GET", "/saves").then(ok).then(function (answer) {
        var mine = {};
        (answer.items || []).forEach(function (item) { mine[item.id] = true; });
        var chain = Promise.resolve(null);
        local.filter(function (id) { return !mine[id]; }).slice(0, 200)
          .forEach(function (id) {
            chain = chain.then(function () {
              return request("POST", "/posts/" + encodeURIComponent(id) + "/save", {})
                .then(ok).catch(function () { return null; });
            });
          });
        return chain.then(function () {
          return request("GET", "/saves").then(ok);
        }).then(function (fresh) {
          var ids = (fresh.items || []).map(function (item) { return item.id; });
          try {
            window.localStorage.setItem("svet_saves", JSON.stringify(ids.slice(-200)));
          } catch (e) {}
          return fresh;
        });
      }).catch(function () { return null; });
    },

    saveCollections: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/saves/collections").then(ok);
    },

    createSaveCollection: function (title) {
      return request("POST", "/saves/collections", { title: title }).then(ok);
    },

    renameSaveCollection: function (id, title) {
      return request("POST", "/saves/collections/" + encodeURIComponent(id),
                     { title: title }).then(ok);
    },

    deleteSaveCollection: function (id) {
      return request("DELETE", "/saves/collections/" + encodeURIComponent(id)).then(ok);
    },

    saveCollection: function (id) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/saves/collections/" + encodeURIComponent(id)).then(ok);
    },

    addToSaveCollection: function (id, postId) {
      return request("POST", "/saves/collections/" + encodeURIComponent(id) + "/items",
                     { post_id: postId }).then(ok);
    },

    removeFromSaveCollection: function (id, postId) {
      return request("DELETE",
                     "/saves/collections/" + encodeURIComponent(id) + "/items/" +
                     encodeURIComponent(postId)).then(ok);
    },

    // Переписка закрытого клуба: нити только из общего контекста.
    threads: function () {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/threads").then(ok);
    },

    threadMessages: function (tid) {
      if (state.mode !== "живой") return Promise.resolve({ items: [] });
      return request("GET", "/threads/" + encodeURIComponent(tid) + "/messages")
        .then(ok);
    },

    sendMessage: function (tid, body) {
      return request("POST", "/threads/" + encodeURIComponent(tid) + "/messages",
                     { body: body }).then(ok);
    },

    closeThread: function (tid) {
      return request("POST", "/threads/" + encodeURIComponent(tid) + "/close", {})
        .then(ok);
    },

    markRead: function (tid, lastId) {
      return request("POST", "/threads/" + encodeURIComponent(tid) + "/read",
                     { last_id: lastId || 0 }).then(ok);
    },

    setDmMode: function (mode) {
      return request("POST", "/me/dm-mode", { mode: mode }).then(ok);
    },

    reportMessage: function (mid, reason) {
      return request("POST", "/messages/" + encodeURIComponent(mid) + "/report",
                     { reason: reason }).then(ok);
    },

    stats: function () {
      if (state.mode !== "живой") return Promise.resolve(null);
      return request("GET", "/stats").then(ok);
    },

    // Очередь «хочу в клуб» (8.10): счётчик спроса и своя кнопка.
    clubQueue: function () {
      if (state.mode !== "живой") return Promise.resolve(null);
      return request("GET", "/club/queue").then(ok);
    },
    joinClubQueue: function () {
      return request("POST", "/club/queue", {}).then(ok);
    },
    leaveClubQueue: function () {
      return request("DELETE", "/club/queue").then(ok);
    },

    // Книга замеров владельца (9.9): только по гранту владельца.
    ownerBook: function () {
      if (state.mode !== "живой") return Promise.resolve(null);
      return request("GET", "/owner/book").then(ok);
    },
    closeOwnerMonth: function () {
      return request("POST", "/owner/book/close", {}).then(ok);
    },

    // Своя анкета в базе (9.8): человек видит её без гранта, агент — только по
    // адресному разрешению через ростер.
    myAnketa: function () {
      if (state.mode !== "живой") return Promise.resolve(null);
      return request("GET", "/me/anketa").then(ok);
    },
    saveAnketa: function (values) {
      return request("POST", "/me/anketa", values).then(ok);
    },

    // Свои формы на сайте (9.63): анонимно, без внешних сервисов.
    submitSiteForm: function (kind, values) {
      return request("POST", "/forms/" + kind, values).then(ok);
    },

    // Русские окончания числительных: 1 кадр, 2 кадра, 11 кадров.
    plural: function (n, one, few, many) {
      var tail = n % 100, last = n % 10;
      if (tail > 4 && tail < 20) return many;
      if (last === 1) return one;
      if (last > 1 && last < 5) return few;
      return many;
    },

    // «3 часа назад» по-русски, с правильными окончаниями.
    ago: function (iso) {
      var then = Date.parse(iso);
      if (isNaN(then)) return "";
      var mins = Math.max(0, Math.round((Date.now() - then) / 60000));
      function form(n, one, few, many) {
        var tail = n % 100, last = n % 10;
        if (tail > 4 && tail < 20) return many;
        if (last === 1) return one;
        if (last > 1 && last < 5) return few;
        return many;
      }
      if (mins < 1) return "только что";
      if (mins < 60) return mins + " " + form(mins, "минуту", "минуты", "минут") + " назад";
      var hours = Math.round(mins / 60);
      if (hours < 24) return hours + " " + form(hours, "час", "часа", "часов") + " назад";
      var days = Math.round(hours / 24);
      if (days < 30) return days + " " + form(days, "день", "дня", "дней") + " назад";
      return new Date(then).toLocaleDateString("ru-RU");
    },

    // Одинаковые русские подписи для ошибок по кодам статуса.
    hintText: function (error) {
      if (!error) return "Что-то не получилось.";
      if (error.status === 401) return "Сначала войди в аккаунт.";
      // 403 — не стена, а причина: сервер её уже знает и пишет по-русски. Живой
      // прогон 25.10.2026: первый человек площадки (её заводит `db.py first`,
      // согласий она не ставила) выкладывает кадр и читает «Это может сделать не
      // каждый.», тогда как сервер отвечает «Нужно активное согласие: photo, pd,
      // age. Подтверди его в кабинете или верни отзыв.» Человек без кадра, а
      // значит без `p`, остаётся с фразой, из которой не понять, что делать.
      // Общей строкой держим только тот случай, когда причину назван быть не
      // может: тогда у ответа нет текста, и подставлять нечего.
      if (error.status === 403) return error.message || "Это может сделать не каждый.";
      if (error.status === 413) return "Файл слишком большой.";
      if (error.status === 415) return "Подходит только живое фото: jpeg, png или webp.";
      if (error.status === 429) return "Слишком часто. Подожди минуту.";
      return error.message || "Сервер не отвечает.";
    }
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = Svet;
