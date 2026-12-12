// Свет — поиск. Один экран, одна строка ввода, два результата: люди и кадры.
// Здесь нет «похожих на вас» и ранжирования за деньги: площадка показывает тех,
// кто существует, и называет их своими цифрами (docs/30 §2, принцип 6).
(function () {
  "use strict";

  if (typeof document === "undefined" || typeof window === "undefined") return;
  var Svet = window.Svet;
  if (!Svet) return;

  var RECENT_KEY = "svet_search_recent";

  var form = document.getElementById("sv-form");
  var field = document.getElementById("sv-q");
  var interestField = document.getElementById("sv-interest");
  var notice = document.getElementById("sv-notice");
  var who = document.getElementById("sv-who");
  var recentBox = document.getElementById("sv-recent");
  var recentList = document.getElementById("sv-recent-list");
  var start = document.getElementById("sv-start");
  var none = document.getElementById("sv-none");
  var people = document.getElementById("sv-people");
  var peopleList = document.getElementById("sv-people-list");
  var directory = document.getElementById("sv-directory");
  var directoryList = document.getElementById("sv-directory-list");
  var frames = document.getElementById("sv-frames");
  var framesList = document.getElementById("sv-frames-list");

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

  function profileLink(handle) {
    return "profile.html?k=" + encodeURIComponent(handle);
  }

  function readRecent() {
    try {
      var raw = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(raw) ? raw.filter(function (x) { return typeof x === "string"; }) : [];
    } catch (e) { return []; }
  }

  function remember(q) {
    var list = readRecent().filter(function (x) { return x !== q; });
    list.unshift(q);
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
    } catch (e) { /* приватный режим: история поиска просто не сохранится */ }
    paintRecent();
  }

  function paintRecent() {
    var list = readRecent();
    recentList.innerHTML = "";
    if (!list.length) {
      recentBox.classList.add("is-hidden");
      return;
    }
    list.forEach(function (q) {
      var chip = node("button", "sv-chip", q);
      chip.type = "button";
      chip.addEventListener("click", function () {
        field.value = q;
        run(q);
      });
      recentList.appendChild(chip);
    });
    recentBox.classList.remove("is-hidden");
  }

  function personCard(row) {
    // Карточка ведёт по нику, а не по внутреннему идентификатору профиля:
    // `profile.html` открывается ником, а `p_…` — адрес базы, человеку его
    // показывать не за чем. Клубной поиск отдаёт `display_name`, витрина —
    // `name`: обе карточки рисуются одной функцией, без выдуманных имён.
    var label = row.name || row.display_name || "без имени";
    var link = node(row.handle ? "a" : "div", "sv-person");
    if (row.handle) link.href = profileLink(row.handle);
    var ava = window.SvetUI
      ? SvetUI.avatar(label, row.avatar_url, "sv-ava--small")
      : node("span", "sv-ava sv-ava--small", label.trim().charAt(0).toUpperCase());
    link.appendChild(ava);
    var body = node("span", "sv-person-body");
    var name = node("b", null, label);
    if (window.SvetUI) {
      var status = SvetUI.statusMark(row);
      if (status) name.appendChild(status);
    }
    body.appendChild(name);
    var meta = [row.handle ? "@" + row.handle : "",
                row.niche ? (window.SvetUI ? SvetUI.niche(row.niche) : row.niche) : ""]
      .filter(Boolean).join(" · ");
    if (meta) body.appendChild(node("span", "sv-meta", meta));
    // Подписчики — счётчик площадки, а не цифра аудитории из анкеты: то и
    // другое называется по-разному. Клубной поиск счётчик не отдаёт, и мы его
    // не выдумываем.
    if (row.followers !== undefined) {
      var followers = row.followers || 0;
      body.appendChild(node("span", "sv-quiet", followers
        ? followers + " " + (window.SvetUI
            ? SvetUI.plural(followers, "подписчик", "подписчика", "подписчиков")
            : "подписчиков")
        : "подписчиков пока нет"));
    }
    link.appendChild(body);
    return link;
  }

  function frameCard(item) {
    var a = node("a", "sv-frame-hit");
    a.href = "stream.html#post-" + encodeURIComponent(item.id);
    var img = node("img");
    img.src = item.image_url;
    // Описание кадра для скринридера берётся из ответа ядра:
    // поле `alt_text` или `alt` обложки. Пустое значение даёт нейтральную
    // подпись без имени и ника автора — как в ленте и в профиле.
    img.alt = Svet.frameAlt(item);
    img.loading = "lazy";
    img.decoding = "async";
    a.appendChild(img);
    return a;
  }

  // Каталог до запроса: те же люди, которых отдаёт сервер, только без
  // «похожих» и без перестановки за деньги. Если каталог пуст, остаётся
  // честная строка «начни с имени», а не выдуманные карточки.
  function paintDirectory() {
    if (Svet.state.mode !== "живой") return Promise.resolve(false);
    return Svet.profiles("", 12).then(function (answer) {
      var rows = (answer.items || []).filter(function (row) { return row.handle; });
      directoryList.innerHTML = "";
      rows.forEach(function (row) {
        directoryList.appendChild(personCard(row));
      });
      directory.classList.toggle("is-hidden", !rows.length);
      return rows.length > 0;
    }).catch(function () {
      directory.classList.add("is-hidden");
      return false;
    });
  }

  function showBeginning() {
    var hasDirectory = !directory.classList.contains("is-hidden");
    start.classList.toggle("is-hidden", hasDirectory);
    none.classList.add("is-hidden");
    people.classList.add("is-hidden");
    frames.classList.add("is-hidden");
  }

  // Интерес ищется только внутри клуба: этот запрос идёт на клубной адрес
  // `/people`, а не в гостевую витрину каталога. Гость не получает ни списка,
  // ни подсказки о том, у кого какой интерес.
  function runInterest(interest) {
    peopleList.innerHTML = "";
    framesList.innerHTML = "";
    directory.classList.add("is-hidden");
    people.classList.add("is-hidden");
    frames.classList.add("is-hidden");
    start.classList.add("is-hidden");
    none.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") {
      say("Поиск по интересам работает на живой площадке: сервер не запущен.", "bad");
      return Promise.resolve(null);
    }
    if (!Svet.state.me) {
      say("Интересы людей видны только вошедшим: сначала войди в клуб.", "bad");
      return Promise.resolve(null);
    }
    return Svet.people({interest: interest}).then(function (answer) {
      var rows = (answer && answer.items) || [];
      rows.forEach(function (row) { peopleList.appendChild(personCard(row)); });
      people.classList.toggle("is-hidden", !rows.length);
      none.classList.toggle("is-hidden", !!rows.length);
    }).catch(function (error) {
      say(Svet.hintText(error), "bad");
    });
  }

  // Тег из подписи (9.176): запрос с решёткой уходит на серверный индекс,
  // а не фильтрует первую страницу ленты в браузере.
  function runTag(word) {
    peopleList.innerHTML = "";
    framesList.innerHTML = "";
    start.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") {
      none.classList.remove("is-hidden");
      say("Поиск по тегу работает на живой площадке: сервер не запущен.", "bad");
      return Promise.resolve(null);
    }
    remember(word);
    return Svet.byTag(word).then(function (answer) {
      var rows = (answer && answer.items) || [];
      rows.forEach(function (item) { framesList.appendChild(frameCard(item)); });
      people.classList.add("is-hidden");
      frames.classList.toggle("is-hidden", !rows.length);
      none.classList.toggle("is-hidden", !!rows.length);
    }).catch(function (error) {
      say(Svet.hintText(error), "bad");
    });
  }

  // Место из карточки (9.186): текст автора ведёт на серверную выдачу
  // того же места, а не на фильтр загруженной страницы.
  function runPlace(place) {
    peopleList.innerHTML = "";
    framesList.innerHTML = "";
    start.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") {
      none.classList.remove("is-hidden");
      say("Кадры по месту показываются на живой площадке: сервер не запущен.", "bad");
      return Promise.resolve(null);
    }
    return Svet.byPlace(place).then(function (answer) {
      var rows = (answer && answer.items) || [];
      rows.forEach(function (item) { framesList.appendChild(frameCard(item)); });
      people.classList.add("is-hidden");
      frames.classList.toggle("is-hidden", !rows.length);
      none.classList.toggle("is-hidden", !!rows.length);
    }).catch(function (error) {
      say(Svet.hintText(error), "bad");
    });
  }

  function run(q) {
    var word = (q || "").trim();
    var interest = (interestField.value || "").trim();
    if (word.charAt(0) === "#") return runTag(word);
    if (word.length < 2 && interest.length < 2) {
      directory.classList.toggle("is-hidden", !directoryList.children.length);
      showBeginning();
      return Promise.resolve(null);
    }
    directory.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") {
      start.classList.add("is-hidden");
      none.classList.remove("is-hidden");
      say("Поиск по людям работает на живой площадке: сервер не запущен.", "bad");
      return Promise.resolve(null);
    }
    if (interest.length >= 2) {
      return runInterest(interest);
    }
    remember(word);
    // Слово по кадрам ищет сервер по всей видимой ленте (9.181),
    // а не фильтр загруженной первой страницы в браузере.
    return Promise.all([Svet.profiles(word), Svet.byWord(word)]).then(function (both) {
      var peopleRows = both[0].items || [];
      var frameHits = both[1].items || [];

      peopleList.innerHTML = "";
      framesList.innerHTML = "";
      peopleRows.forEach(function (row) { peopleList.appendChild(personCard(row)); });
      frameHits.forEach(function (item) { framesList.appendChild(frameCard(item)); });

      people.classList.toggle("is-hidden", !peopleRows.length);
      frames.classList.toggle("is-hidden", !frameHits.length);
      start.classList.add("is-hidden");
      none.classList.toggle("is-hidden", !(!peopleRows.length && !frameHits.length));
    }).catch(function (error) {
      say(Svet.hintText(error), "bad");
    });
  }

  var timer = null;
  function schedule() {
    if (timer) window.clearTimeout(timer);
    var value = field.value;
    timer = window.setTimeout(function () { run(value); }, 250);
  }
  field.addEventListener("input", schedule);
  interestField.addEventListener("input", schedule);

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    run(field.value);
  });

  paintRecent();

  Svet.boot().then(function (state) {
    if (state.me) {
      who.textContent = "@" + state.me.handle;
      who.href = profileLink(state.me.handle);
    }
    // Ссылка тега из подписи приводит сюда с готовым запросом.
    var asked = "";
    var place = "";
    try {
      var params = new URLSearchParams(window.location.search);
      asked = params.get("q") || "";
      place = params.get("place") || "";
    } catch (e) {}
    if (place) {
      field.value = place;
      return runPlace(place).then(function () { return paintDirectory(); });
    }
    if (asked) {
      field.value = asked;
      return run(asked).then(function () { return paintDirectory(); });
    }
    return paintDirectory();
  }).then(function (found) {
    if (!found) {
      start.classList.remove("is-hidden");
    } else {
      start.classList.add("is-hidden");
    }
  });
})();
