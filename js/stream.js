// Свет — лента кадров: состояние, оптимистичные действия, жалоба, полоса дня.
// Файл внешний нарочно: на страницах ядра инлайн-скрипты запрещены политикой.
// Съёмка живёт на своей странице (`compose.html`): лента — для чтения.
(function () {
  "use strict";

  var feed = document.getElementById("sv-feed");
  var empty = document.getElementById("sv-empty");
  var moreWrap = document.getElementById("sv-more-wrap");
  var more = document.getElementById("sv-more");
  var notice = document.getElementById("sv-notice");
  var demoNote = document.getElementById("sv-demo-note");
  var demoLive = document.getElementById("sv-demo-live");
  var demoOffline = document.getElementById("sv-demo-offline");
  var demoFollowHintShown = false;
  var end = document.getElementById("sv-end");
  var pill = document.getElementById("sv-new-pill");
  var moderation = document.getElementById("sv-moderation");
  var modList = document.getElementById("sv-moderation-list");
  var modClosed = document.getElementById("sv-moderation-closed");
  var cursor = null;
  var loaded = 0;
  var done = false;            // идти дальше некуда: курсор кончился
  var loading = false;         // одна очередь за страницей, а не веер запросов
  var seen = {};
  var stateRef = null;         // нужен, чтобы после снятия кадра перерисовать всё
  var allItems = [];               // всё подгруженное — для полосы дня
  var storyHandles = {};           // авторы с живой историей на сегодня
  var reducedMotion = false;   // отклики пальца тогда тоже молчат
  try {
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) { /* старый браузер: считаем, что движение разрешено */ }
  var firstSave = true;        // подсказка про «Сохранённое» — один раз за сеанс
  var STREAM_SCROLL_KEY = "svet.stream.scroll.v1";
  // Один потолок на всю ветку: глубина отрисовки и кнопки ответа считают его
  // из одного места. Три уровня — 0, 1 и 2; сервер глубже не принимает.
  var MAX_BRANCH_DEPTH = 2;
  // Пересланная ссылка: `stream.html#post-<id>`. Кадр мог не попасть в первую
  // страницу ленты, поэтому его читают отдельно по `GET /posts/{id}` и ставят
  // первым. Иначе «поделиться кадром» ведёт в верх ленты, а не в кадр.
  var linked = /^#post-([a-zA-Z0-9_]{4,24})$/.exec(window.location.hash || "");
  var requestedId = linked ? linked[1] : "";

  // ---------- сохранения: первая фаза в браузере, переезд на сервер позже ----------
  function savedIds() {
    try {
      var raw = window.localStorage.getItem("svet_saves");
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function isSaved(id) {
    return savedIds().indexOf(id) >= 0;
  }
  function toggleSaved(id) {
    var list = savedIds();
    var at = list.indexOf(id);
    if (at >= 0) list.splice(at, 1);
    else list.push(id);
    try { window.localStorage.setItem("svet_saves", JSON.stringify(list.slice(-200))); } catch (e) {}
    return at < 0;
  }

  // ---------- полоса дня: тема дня и авторы, выложившие сегодня ----------
  // Это не конвейер историй: кадр остаётся в профиле навсегда, полоса показывает
  // только сегодняшний день. Тема дня — единственный ежедневный повод снять, и
  // она не наказывает за пропуск: пропустил — значит пропустил.
  var PROMPTS = [
    "свет из окна", "тень и линия", "улица без людей", "цвет дня",
    "руки", "отражение без телефона", "первый час утра", "вечерний свет",
    "деталь одежды", "одна краска", "дверь", "движение", "тихое место",
    "свет и вода", "пятна", "профиль в три четверти"
  ];

  function promptOfDay() {
    var now = new Date();
    var born = new Date(now.getFullYear(), 0, 0);
    var day = Math.floor((now.getTime() - born.getTime()) / 86400000);
    return PROMPTS[Math.abs(day) % PROMPTS.length];
  }

  function isToday(iso) {
    try {
      var then = Date.parse(iso);
      return !isNaN(then) && (Date.now() - then) < 24 * 3600 * 1000;
    } catch (e) { return false; }
  }

  function dayFace(item, cls) {
    var link = document.createElement("a");
    link.className = "sv-day-item" + (cls ? " " + cls : "");
    link.href = "profile.html?k=" + encodeURIComponent(item.handle);
    var ring = document.createElement("span");
    ring.className = "sv-day-ring";
    var face = document.createElement("span");
    face.className = "sv-ava";
    face.textContent = (item.display_name || item.handle || "?").trim().charAt(0).toUpperCase();
    face.setAttribute("aria-hidden", "true");
    ring.appendChild(face);
    if (isToday(item.created_at)) link.classList.add("is-fresh");
    if (storyHandles[item.handle]) link.classList.add("has-story");
    var nick = document.createElement("span");
    nick.className = "sv-day-name";
    nick.textContent = "@" + item.handle;
    link.appendChild(ring);
    link.appendChild(nick);
    return link;
  }

  function paintToday() {
    var box = document.getElementById("sv-today-list");
    var note = document.getElementById("sv-today-note");
    if (!box) return;
    box.innerHTML = "";

    var me = stateRef && stateRef.me;
    var theme = node("a", "sv-day-item sv-day-prompt");
    theme.href = me ? "compose.html" : "login.html";
    var ring = node("span", "sv-day-ring");
    if (window.SvetUI) {
      ring.innerHTML = SvetUI.icon("plus", 20);
    } else {
      ring.textContent = "+";
    }
    ring.setAttribute("aria-hidden", "true");
    var name = node("span", "sv-day-name", me ? "Кадр дня" : "Тема дня");
    theme.appendChild(ring);
    theme.appendChild(name);
    // Тема — приглашение снять, а не задание: её можно пропустить без последствий.
    theme.title = "Тема дня: " + promptOfDay() + " — можно пропустить.";
    box.appendChild(theme);

    var order = [];
    var byHandle = {};
    allItems.forEach(function (item) {
      if (!item.handle || byHandle[item.handle]) return;
      byHandle[item.handle] = item;
      order.push(item);
    });
    order = order.slice(0, 12);
    order.forEach(function (item) { box.appendChild(dayFace(item)); });
    if (note) note.classList.toggle("is-hidden", !!order.length);
  }

  // Тема дня звучит один раз на странице — иначе она шёпотом перекрикивает ленту.
  function showThemeOnce() {
    var key = "svet_theme_seen";
    var today = new Date().toISOString().slice(0, 10);
    try {
      if (window.localStorage.getItem(key) === today) return;
      window.localStorage.setItem(key, today);
    } catch (e) { return; }
    say("Тема дня — «" + promptOfDay() + "». Один кадр, без серии и без гонок.", "ok");
  }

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

  // Верх ленты собирается из ответов сервера. Он показан одним разом, когда
  // готов: иначе «Сегодня», истории и приглашение клуба сдвигали друг друга
  // и всё, что ниже (CLS на Slow 4G). Класс стоит в разметке, здесь снимается.
  function revealStream() {
    var box = document.getElementById("sv-stream");
    if (box) box.classList.remove("sv-booting");
  }

  // `--no-comments` — юридический тормоз всей площадки, а не настройка кадра.
  // Сервер сообщает его в `/health`. Неизвестное значение приравнено к
  // выключенному: пока ответа нет, вкладка и кнопки ветки не открываются.
  function branchAllowed() {
    return !!(Svet.state && Svet.state.comments === "включены");
  }

  // Действия автора кадра с веткой: одобрение, отказ и закрепление. Одновременно
  // открыт только один лист, поэтому контекст живёт здесь, а не в лишнем
  // аргументе commentRow — его сигнатура зафиксирована стражем.
  var branchCtx = {};

  // ---------- карточка ----------

  function initials(name) {
    return (name || "?").trim().charAt(0).toUpperCase();
  }

  function isHandleChar(ch) {
    return /[0-9A-Za-zА-Яа-яЁё_.]/.test(ch || "");
  }

  function appendMentionText(parent, text) {
    var s = String(text || "");
    var re = /@([a-z0-9а-я_.]{3,32})|#([^\d\W][\w]{1,31})/ig;
    var last = 0;
    var m;
    while ((m = re.exec(s))) {
      var start = m.index;
      var before = start > 0 ? s.charAt(start - 1) : "";
      if (isHandleChar(before)) continue;
      if (start > last) parent.appendChild(document.createTextNode(s.slice(last, start)));
      var a;
      if (m[2]) {
        a = node("a", "sv-mention", "#" + m[2]);
        a.href = "search.html?q=" + encodeURIComponent("#" + m[2]);
      } else {
        a = node("a", "sv-mention", "@" + m[1]);
        a.href = profileLink(m[1]);
      }
      parent.appendChild(a);
      last = start + m[0].length;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
  }

  // Разговор живёт нижним листом, а не внутри карточки: лента остаётся
  // короткой, а ветка на двадцать реплик не растягивает страницу в три экрана.
  // Карточка показывает только последнюю реплику и счётчик.
  //
  // Ответы живут одним уровнем: сервер прилепляет ответ на ответ к корню, а
  // лист рисует корень и его реплики с отступом. Так ветка остаётся читаемой на
  // телефоне, а не уезжает лесенкой вправо за экран.
  function commentRow(comment, onReply, onReport, onRemove, onHide, depth) {
    var li = node("li", depth ? "sv-comment is-reply" : "sv-comment");
    if (depth >= 2) li.classList.add("sv-comment--deep");
    var who = node("a", null, "@" + comment.handle);
    who.href = profileLink(comment.handle);
    li.appendChild(who);
    li.appendChild(document.createTextNode(" "));
    appendMentionText(li, comment.body);
    // Закреплённая реплика помечена словом: значок-эмодзи здесь не годится,
    // его рисует вендор, а не дизайн-система (docs/30 §4).
    if (comment.pinned) li.appendChild(node("span", "sv-pinned", " · закреплено"));
    // Цитата — ссылка, а не копия: сервер отдаёт `quote` только когда оригинал
    // жив и виден. Иначе остаётся честная пометка без текста и без ника.
    if (comment.quote && comment.quote.hidden) {
      li.appendChild(node("span", "sv-quote-hidden", " · Цитата скрыта"));
    } else if (comment.quote && comment.quote.body) {
      li.appendChild(node("span", "sv-quote", " · Цитата @" +
                          comment.quote.handle + ": " + comment.quote.body));
    }
    var mine = !!(Svet.state.me && Svet.state.me.handle === comment.handle);
    // Автор кадра ведёт очередь «на проверке» и закрепляет реплику. Обе кнопки
    // появляются только по его гранту и при включённых комментариях.
    if (branchCtx.author && branchCtx.approve && branchAllowed() && comment.id
        && comment.state === "на проверке") {
      var yes = node("button", "sv-reply", "Одобрить");
      yes.type = "button";
      yes.setAttribute("aria-label", "Одобрить реплику @" + comment.handle);
      yes.addEventListener("click", function () { branchCtx.approve(comment, true); });
      li.appendChild(yes);
      var no = node("button", "sv-reply", "Отклонить");
      no.type = "button";
      no.setAttribute("aria-label", "Отклонить реплику @" + comment.handle);
      no.addEventListener("click", function () { branchCtx.approve(comment, false); });
      li.appendChild(no);
    }
    if (branchCtx.author && branchCtx.pin && branchAllowed() && comment.id
        && comment.state !== "на проверке") {
      var toggle = node("button", "sv-reply",
                        comment.pinned ? "Открепить" : "Закрепить");
      toggle.type = "button";
      toggle.setAttribute("aria-label",
        (comment.pinned ? "Открепить" : "Закрепить") + " реплику @" + comment.handle);
      toggle.addEventListener("click", function () { branchCtx.pin(comment); });
      li.appendChild(toggle);
    }
    // Ветка рисуется до потолка; на последнем уровне «Ответить» скрыто —
    // сервер всё равно склеил бы четвёртый уровень в корень.
    // При выключенных комментариях ручек ветки нет вообще.
    if (onReply && comment.id && depth < MAX_BRANCH_DEPTH && branchAllowed()) {
      var answer = node("button", "sv-reply", "Ответить");
      answer.type = "button";
      answer.setAttribute("aria-label", "Ответить @" + comment.handle);
      answer.addEventListener("click", function () { onReply(comment); });
      li.appendChild(answer);
      // Цитата держит номер реплики, на слова которой человек отвечает,
      // а родителем остаётся та реплика, под которой нажата кнопка.
      var cite = node("button", "sv-reply", "Цитировать");
      cite.type = "button";
      cite.setAttribute("aria-label", "Цитировать @" + comment.handle);
      cite.addEventListener("click", function () { onReply(comment, true); });
      li.appendChild(cite);
    }
    if (onHide && comment.id && !mine) {
      var hide = node("button", "sv-report", "Скрыть");
      hide.type = "button";
      hide.setAttribute("aria-label", "Скрыть комментарий @" + comment.handle +
                                      " под своим кадром");
      hide.addEventListener("click", function () { onHide(comment); });
      li.appendChild(hide);
    }
    if (onReport && comment.id && !mine) {
      var flag = node("button", "sv-report", "Пожаловаться");
      flag.type = "button";
      flag.setAttribute("aria-label", "Пожаловаться на комментарий @" + comment.handle);
      flag.addEventListener("click", function () { onReport(comment); });
      li.appendChild(flag);
    }
    if (onRemove && comment.id && mine) {
      var remove = node("button", "sv-remove", "Удалить");
      remove.type = "button";
      remove.setAttribute("aria-label", "Удалить свой комментарий");
      remove.addEventListener("click", function () { onRemove(comment); });
      li.appendChild(remove);
    }
    return li;
  }

  // Реплики собираются по корню ветки: сервер присылает `root_id`, а старые
  // данные без него разбираются через `parent_id`. Глубина ограничена двумя
  // уровнями — дальше сервер всё равно склеивает ответ в корень. Осиротевшая
  // реплика становится своим корнем и не пропадает из листа.
  function renderComments(list, item, onReply, onReport, onRemove, onHide) {
    list.innerHTML = "";
    var comments = item.comments || [];
    var byRoot = {}, roots = [];
    comments.forEach(function (comment) {
      var key = comment.root_id || comment.parent_id || comment.id;
      if (!byRoot[key]) { byRoot[key] = []; roots.push(key); }
      byRoot[key].push(comment);
    });
    roots.forEach(function (key) {
      // Закреплённая реплика идёт первой в своей ветке, остальные сохраняют
      // хронологический порядок сервера (сортировка устойчивая).
      byRoot[key].sort(function (a, b) {
        return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      });
      byRoot[key].forEach(function (comment) {
        var depth = Math.min(MAX_BRANCH_DEPTH, Number(comment.depth || 0));
        list.appendChild(commentRow(comment, onReply, onReport, onRemove, onHide, depth));
      });
    });
    if (item.demo && !comments.length) {
      list.appendChild(node("li", null,
        "В демо комментарии живут на сервере — войди и напиши."));
    }
    return list;
  }

  // Ссылки на карточку, которые надо перекрасить после чужого действия:
  // счётчик в ряду кнопок и строку-подглядывание. Один словарь — одна правда
  // о том, сколько комментариев человек уже видит.
  var bits = {};

  function paintComments(item) {
    var ref = bits[item.id];
    if (!ref) return;
    var total = item.comments_count || (item.comments || []).length;
    paintDiscuss(ref.discuss, total);
    // Последняя реплика под кадром: лента отдаёт её отдельной строкой
    // (`last_comment`), а не всеми репликами, — иначе карточка тащила бы
    // весь разговор на каждый кадр страницы. Если разговор уже прочитан
    // листом (или человек написал/убрал реплику), список свежее строки
    // ленты: строка не имеет права отставать от счётчика, а пустой список
    // после скрытия последней реплики обязан погасить и её.
    var last = null;
    if (item.comments) {
      var tail = item.comments[item.comments.length - 1];
      if (tail) last = {body: tail.body, handle: tail.handle};
    } else if (item.last_comment) {
      last = item.last_comment;
    }
    ref.peek.textContent = last ? "@" + last.handle + " " + last.body : "";
    ref.peek.classList.toggle("is-hidden", !last);
    ref.open.textContent = item.comments_mode === "off"
      ? "Комментарии выключены"
      : (total ? "Открыть комментарии: " + total
                                 : "Написать первым");
    // Третий аргумент — булев, а не `undefined`: `classList.toggle` без значения
    // переключает класс, и у живого кадра без реплик «Написать первым» гасла
    // (живая проба 08.11.2026). Прячем её только в демо: там разговор на сервере.
    ref.open.classList.toggle("is-hidden", !!(item.demo && !total));
  }

  function openComments(item) {
    SvetUI.sheet({
      label: "Комментарии к кадру @" + item.handle,
      build: function (panel, shut, closers) {
        var head = node("div", "sv-sheet-head");
        head.appendChild(node("b", null, "Комментарии"));
        var headCount = node("span", "sv-meta",
          String(item.comments_count || (item.comments || []).length) + " всего");
        head.appendChild(headCount);
        panel.appendChild(head);

        var list = node("ul", "sv-list");
        var reply = null;
        var input = null;
        var replyNote = null;
        // Автор кадра отвечает за пространство под своим лицом: он может
        // скрыть чужую реплику, не дожидаясь модератора. Это не жалоба и не
        // удаление: строка и журнал остаются (author-comment-care).
        var iAmAuthor = !!(Svet.state.me && Svet.state.me.handle === item.handle);

        // Очередь «на проверке» видна автору кадра: эти реплики не входят в
        // счётчик ленты, но их надо разобрать, а не ждать молча.
        var pending = node("div", "sv-pending is-hidden");
        panel.appendChild(pending);
        // Очередь приходит отдельным полем полного ответа и только автору
        // кадра: в `item.comments` ожидающих реплик нет по построению сервера.
        // У каждой строки своя пара кнопок — решать надо каждую, а не «все
        // разом», и не ждать решения молча.
        function paintPending() {
          var queue = (item.review_queue || []);
          pending.innerHTML = "";
          if (queue.length && iAmAuthor && branchAllowed()) {
            pending.appendChild(node("div", "sv-pending-head",
              "На проверке: " + queue.length + " · одобри или отклони"));
            queue.forEach(function (comment) {
              var row = node("div", "sv-pending-row");
              row.appendChild(node("span", "sv-pending-who", "@" + comment.handle));
              row.appendChild(document.createTextNode(" " + (comment.body || "")));
              var yes = node("button", "sv-reply", "Одобрить");
              yes.type = "button";
              yes.setAttribute("aria-label", "Одобрить реплику @" + comment.handle);
              yes.addEventListener("click", function () { decide(comment, true); });
              row.appendChild(yes);
              var no = node("button", "sv-reply", "Отклонить");
              no.type = "button";
              no.setAttribute("aria-label", "Отклонить реплику @" + comment.handle);
              no.addEventListener("click", function () { decide(comment, false); });
              row.appendChild(no);
              pending.appendChild(row);
            });
          }
          pending.classList.toggle("is-hidden",
                                   !queue.length || !iAmAuthor || !branchAllowed());
        }

        // Решение по одной строке очереди. Ожидающая реплика никогда не входила
        // в `comments_count`, поэтому счётчик не трогаем ни при одобрении, ни
        // при отказе — сервер пришлёт свежее число на следующем чтении кадра.
        function decide(comment, approve) {
          Svet.approveComment(comment.id, approve).then(function (answer) {
            item.review_queue = (item.review_queue || []).filter(function (c) {
              return c !== comment && c.id !== comment.id;
            });
            item.comments = (item.comments || []).filter(function (c) {
              return c !== comment && c.id !== comment.id;
            });
            paintPending();
            paintComments(item);
            paintList(null);
            say(approve ? "Реплика одобрена." : "Реплика отклонена.", "ok");
          }).catch(function (error) { say(Svet.hintText(error), "bad"); });
        }

        // Кнопки одобрения и закрепления достаются только автору кадра: сервер
        // всё равно проверит грант, но интерфейс не должен обещать чужое право.
        branchCtx = {
          author: iAmAuthor,
          approve: function (comment, approve) { decide(comment, approve); },
          pin: function (comment) {
            Svet.pinComment(comment.id).then(function (answer) {
              var on = !!(answer && answer.pinned);
              (item.comments || []).forEach(function (c) { c.pinned = false; });
              comment.pinned = on;
              paintList(null);
              say(on ? "Реплика закреплена." : "Реплика откреплена.", "ok");
            }).catch(function (error) { say(Svet.hintText(error), "bad"); });
          }
        };

        function setReply(comment, quoted) {
          // Раньше ответ на ответ прилипал к корню: сервер хранил только
          // `parent_id`, равный корню, и вторая ветка не жила. Теперь корень —
          // отдельное поле `root_id`, а родитель — та реплика, под которой
          // нажата кнопка. Оптимистичная строка сразу встаёт на своё место.
          reply = {id: comment.id, handle: comment.handle};
          reply.quote = quoted ? comment.id : null;
          reply.depth = Math.min(MAX_BRANCH_DEPTH, Number(comment.depth || 0) + 1);
          reply.root = comment.root_id || comment.parent_id || comment.id;
          if (input) {
            input.placeholder = (quoted ? "Цитата @" : "Ответ @") + comment.handle;
            input.focus();
          }
          if (replyNote) {
            replyNote.textContent = (quoted ? "Цитата @" : "Ответ @")
              + comment.handle + " · отменить";
            replyNote.classList.remove("is-hidden");
          }
        }

        function clearReply() {
          reply = null;
          if (input) input.placeholder = "Скажи по-человечески";
          if (replyNote) replyNote.classList.add("is-hidden");
        }

        function removeComment(comment) {
          SvetUI.confirm({
            label: "Удаление комментария",
            title: "Удалить свой комментарий?",
            text: "Текст исчезнет из листа. Ответы под ним останутся и станут " +
                  "корнями; след уже поданной жалобы сохранится.",
            yes: "Удалить",
            no: "Не надо",
            danger: true,
            onYes: function () {
              return Svet.dropComment(comment.id).then(function () {
                item.comments = (item.comments || []).filter(function (c) {
                  if (c === comment || c.id === comment.id) return false;
                  if (c.parent_id === comment.id) c.parent_id = null;
                  return true;
                });
                item.comments_count = Math.max(0, (item.comments_count || 1) - 1);
                headCount.textContent = String(item.comments_count) + " всего";
                paintList(null);
                paintComments(item);
                say("Комментарий удалён.", "ok");
              });
            },
            onFail: function (error) { say(Svet.hintText(error), "bad"); }
          });
        }

        function hideComment(comment) {
          SvetUI.confirm({
            label: "Скрытие комментария",
            title: "Скрыть реплику @" + comment.handle + "?",
            text: "Она исчезнет из листа. Строка и журнал останутся, ответы " +
                  "под ней не пропадут. Автор реплики не получит уведомления.",
            yes: "Скрыть",
            no: "Оставь",
            danger: true,
            onYes: function () {
              return Svet.hideOwnComment(comment.id).then(function () {
                item.comments = (item.comments || []).filter(function (c) {
                  return c !== comment && c.id !== comment.id;
                });
                item.comments_count = Math.max(0, (item.comments_count || 1) - 1);
                headCount.textContent = String(item.comments_count) + " всего";
                paintList(null);
                paintComments(item);
                say("Реплика скрыта. След остался в журнале.", "ok");
              });
            },
            onFail: function (error) { say(Svet.hintText(error), "bad"); }
          });
        }

        // Лента отдаёт счётчик, но не сами реплики: разговор читается только
        // по адресу кадра. Без этого запроса лист показывал пустоту даже там,
        // где люди уже говорили, — и это было видно лишь после перезагрузки.
        function paintList(note) {
          paintPending();
          renderComments(list, item, item.demo ? null : setReply,
                         item.demo ? null : reportComment,
                         item.demo ? null : removeComment,
                         item.demo || !iAmAuthor ? null : hideComment);
          if (note) {
            list.appendChild(node("li", null, note));
          } else if (!item.demo
                     && (item.comments_count > (item.comments || []).length
                         || item.hidden_replies > 0)) {
            // Дальше первой страницы лист не листает: сначала честно говорим
            // числом, а свёрнутые ответы раскрываем по просьбе человека.
            var moreLine = node("li", "sv-more-replies-line");
            moreLine.appendChild(node("span", null,
              "Показаны последние " + (item.comments || []).length
              + " из " + item.comments_count + "."));
            // Счёт берётся только из `hidden_replies`: сервер считает видимые
            // реплики, а не разницу счётчика и окна — в неё попали бы скрытые.
            if (item.hidden_replies > 0 && branchAllowed() && Svet.state.me) {
              var expand = node("button", "sv-reply sv-more-replies",
                "Ещё " + item.hidden_replies + " "
                + Svet.plural(item.hidden_replies, "ответ", "ответа", "ответов"));
              expand.type = "button";
              expand.setAttribute("aria-label",
                "Показать ещё " + item.hidden_replies + " ответов");
              expand.addEventListener("click", function () {
                expand.disabled = true;
                expand.textContent = "Загружаю…";
                // Метка `comments=1` не начисляет просмотр, а `limit=100`
                // догружает свёрнутые ответы — не новая поездка по ссылке.
                Svet.post(item.id, true, 100).then(function (full) {
                  item.comments = full.comments || [];
                  // Сервер считает скрытые тем же окном, что и выдачу: после
                  // догрузки старых ответов их всё ещё может остаться больше
                  // одного окна, и «Ещё» обязано сказать правду (задача 9.96).
                  item.hidden_replies = full.hidden_replies || 0;
                  item.comments_count = Math.max(full.comments_count || 0,
                                                 item.comments.length);
                  headCount.textContent = String(item.comments_count) + " всего";
                  paintComments(item);
                  paintList(null);
                }).catch(function (error) {
                  expand.disabled = false;
                  expand.textContent = "Ещё " + item.hidden_replies + " ответов";
                  say(Svet.hintText(error), "bad");
                });
              });
              moreLine.appendChild(expand);
            }
            list.appendChild(moreLine);
          }
        }

        paintList(item.demo ? null : "Загружаю разговор…");
        panel.appendChild(list);
        if (!item.demo) {
          // Разговор в ленте — не переход по ссылке: метка гасит счёт просмотров.
          Svet.post(item.id, true).then(function (fresh) {
            // Пока шёл запрос, человек мог успеть написать свою строку:
            // её не теряем, а серверные реплики ставим перед ней. Уже
            // подтверждённые строки придут с сервера и не задвоятся.
            var pending = (item.comments || []).filter(function (c) { return !c.id; });
            item.comments = (fresh.comments || []).concat(pending);
            // Очередь одобрения приходит только в полном ответе и только автору:
            // карточка ленты её не несёт, поэтому берём её здесь, до отрисовки.
            item.review_queue = fresh.review_queue || [];
            // Счётчик берётся свежий: старый счётчик ленты мог пережить
            // скрытие реплики модератором и врать «показаны 3 из 5», где
            // никаких двух старых нет. Список (с оптимистичными строками)
            // не даёт занизить счётчик при гонке с собственной отправкой.
            item.comments_count = Math.max(fresh.comments_count || 0,
                                           item.comments.length);
            // Карточка ленты не несёт остаток скрытых ответов: без него
            // кнопки «Ещё» просто не появляется, и старые реплики недоступны.
            item.hidden_replies = fresh.hidden_replies || 0;
            headCount.textContent = String(item.comments_count) + " всего";
            paintComments(item);
            if (list.isConnected) paintList(null);
          }).catch(function (error) {
            if (list.isConnected) {
              paintList("Разговор не загрузился: " + error.message);
            }
          });
        }
        // При «выключены» список старых реплик выше уже нарисован и читается,
        // а форма новых скрыта. Глобальный юридический тормоз `--no-comments`
        // живёт в конфигурации ядра и этим правилом кадра не снимается.
        if (item.demo || item.comments_mode === "off") return;
        if (!branchAllowed()) return;

        var form = node("form", "sv-sheet-form");
        var fieldId = "sv-c-" + item.id;
        var label = node("label", "lux-visually-hidden",
                         "Твой комментарий к кадру или ответ");
        label.setAttribute("for", fieldId);
        input = node("textarea", "lux-input");
        input.id = fieldId;
        input.rows = 1;
        input.maxLength = 500;
        input.placeholder = "Скажи по-человечески";
        input.required = true;
        replyNote = node("button", "sv-reply-cancel is-hidden", "");
        replyNote.type = "button";
        replyNote.setAttribute("aria-label", "Отменить ответ");
        replyNote.addEventListener("click", clearReply);
        var btn = node("button", "lux-btn lux-btn--small lux-btn--primary", "Отправить");
        btn.type = "submit";
        form.appendChild(label);
        form.appendChild(replyNote);
        form.appendChild(input);
        form.appendChild(btn);
        closers.push(input);
        form.addEventListener("submit", function (event) {
          event.preventDefault();
          var text = input.value.trim();
          if (!text) return;
          var parent = reply ? reply.id : null;
          var quote = reply ? reply.quote : null;
          var near = reply ? reply : {};
          var me = Svet.state.me ? Svet.state.me.handle : "ты";
          // Реплика появляется сразу, а сервер подтверждает её следом: ожидание
          // ответа в 200 мс человек читает как «не отправилось». Корень и
          // глубина берутся из ответа — иначе новая строка прыгала бы после
          // перерисовки с первого уровня на второй.
          var mine = {handle: me, body: text, parent_id: parent,
                      depth: near.depth || 0, root_id: near.root || undefined};
          if (quote) mine.quote_comment_id = quote;
          item.comments = (item.comments || []).concat([mine]);
          item.comments_count = (item.comments_count || 0) + 1;
          paintList(null);
          headCount.textContent = String(item.comments_count) + " всего";
          paintComments(item);
          input.value = "";
          clearReply();
          btn.disabled = true;
          // Цитата уходит отдельным аргументом: без неё сервер получает
          // прежний вызов, и старый контракт не ломается.
          var sent = quote
            ? Svet.comment(item.id, text, parent, quote)
            : Svet.comment(item.id, text, parent);
          sent.then(function (added) {
            // Сервер вернул id — строка перестаёт быть безымянной: у неё
            // появляется кнопка «Ответить», как у любой другой. Если запрос
            // листа успел принести ту же реплику, оставляем одну.
            if (added && added.id) {
              mine.id = added.id;
              mine.parent_id = parent;
              item.comments = item.comments.filter(function (c) {
                return c === mine || c.id !== added.id;
              });
              paintList(null);
            }
            btn.disabled = false;
            paintComments(item);
          }).catch(function (error) {
            // Откат: убираем свою строку и честную причину, а не молчание.
            item.comments.pop();
            item.comments_count = Math.max(0, (item.comments_count || 1) - 1);
            paintList(null);
            headCount.textContent = String(item.comments_count) + " всего";
            paintComments(item);
            btn.disabled = false;
            input.value = text;
            say(Svet.hintText(error), "bad");
          });
        });
        // Форма строится в памяти вместе со списком — и ровно там бы и
        // осталась, если бы не этот шаг: без него лист комментариев показывает
        // чужие реплики и не даёт свою (живая проба 06.11).
        panel.appendChild(form);
      }
    });
  }

  function report(item) {
    if (item.demo) return say("В демо жалобы не работают: их принимает сервер.", "bad");
    var reasons = [
      ["не живое фото", "похоже на сгенерированную картинку"],
      ["чужой кадр без разрешения", "фото принадлежит другому человеку"],
      ["оскорбление, травля", "переход на личности"],
      ["реклама без маркировки", "оплата за размещение, пометки нет"],
      ["запрещённое законом", "то, что нельзя публиковать"],
    ];
    SvetUI.dialog({
      label: "Жалоба на кадр",
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "На что жалуетесь"));
        panel.appendChild(node("p", "sv-quiet",
          "Разбирает человек из агентства. Если кадр нарушает правила — мы его снимаем, а автору приходит вестка; он может возразить."));
        var select = node("select", "lux-select");
        select.setAttribute("aria-label", "Причина жалобы");
        reasons.forEach(function (pair) {
          var option = node("option", null, pair[0]);
          option.value = pair[0];
          select.appendChild(option);
        });
        panel.appendChild(select);
        var row = node("div", "lux-row lux-mt-2");
        var send = node("button", "lux-btn lux-btn--primary", "Отправить жалобу");
        send.type = "button";
        var cancel = node("button", "lux-btn", "Отмена");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        send.addEventListener("click", function () {
          send.disabled = true;
          Svet.report(item.id, select.value).then(function () {
            shut();
            say("Жалоба ушла модератору. Разбор увидишь в уведомлениях.", "ok");
          }).catch(function (error) {
            send.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        row.appendChild(send);
        row.appendChild(cancel);
        panel.appendChild(row);
        closers.push(cancel);
      }
    });
  }

  function reportComment(comment) {
    var reasons = [
      ["оскорбление, травля", "переход на личности"],
      ["чужие персональные данные", "адрес, телефон, интимные сведения"],
      ["реклама без маркировки", "оплата за размещение, пометки нет"],
      ["запрещённое законом", "то, что нельзя публиковать"],
    ];
    SvetUI.dialog({
      label: "Жалоба на комментарий @" + comment.handle,
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "Что не так в комментарии"));
        panel.appendChild(node("p", "sv-quiet",
          "Разбирает человек из агентства, не алгоритм. Комментарий может быть скрыт, а жалоба — закрыта с объяснением."));
        var select = node("select", "lux-select");
        select.setAttribute("aria-label", "Причина жалобы на комментарий");
        reasons.forEach(function (pair) {
          var option = node("option", null, pair[0]);
          option.value = pair[0];
          option.title = pair[1];
          select.appendChild(option);
        });
        panel.appendChild(select);
        var row = node("div", "lux-row lux-mt-2");
        var send = node("button", "lux-btn lux-btn--primary", "Отправить жалобу");
        send.type = "button";
        var cancel = node("button", "lux-btn", "Отмена");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        send.addEventListener("click", function () {
          send.disabled = true;
          Svet.reportComment(comment.id, select.value).then(function () {
            shut();
            say("Жалоба на комментарий ушла модератору.", "ok");
          }).catch(function (error) {
            send.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        row.appendChild(send);
        row.appendChild(cancel);
        panel.appendChild(row);
        closers.push(cancel);
      }
    });
  }


  function profileLink(handle) {
    return "profile.html?k=" + encodeURIComponent(handle);
  }

  // Тихие счётчики (L3): число рисуется только тем, кому ядро его показало.
  // Кнопка лайка остаётся у всех — скрываем именно цифру, а не действие.
  function paintLike(like, liked, total, visible) {
    like.setAttribute("aria-pressed", liked ? "true" : "false");
    if (visible === false) {
      like.setAttribute("aria-label", liked ? "Убрать лайк" : "Нравится");
      like.innerHTML = SvetUI.icon("heart", 20);
      return;
    }
    like.setAttribute("aria-label", "Нравится: " + total);
    like.innerHTML = SvetUI.icon("heart", 20);
    like.appendChild(node("span", null, String(total)));
  }

  // Отклик пальца там, где действие уже совершено: лайк, подписка, сохранение.
  // Вибрация — не украшение: человек смотрит на кадр, а не на кнопку, и касание
  // говорит ему «записалось» без второго взгляда. Браузер без поддержки молчит.
  function tap(ms) {
    if (reducedMotion) return;
    if (navigator.vibrate) { try { navigator.vibrate(ms || 8); } catch (e) {} }
  }

  function doLike(item, like) {
    // Fail-closed: поле всегда выставляется `public_post`, старых ответов без
    // него нет. Отсутствующее поле значит «не показывать число», а не «показать».
    var visible = item.likes_visible === true;
    var wasLiked = like.getAttribute("aria-pressed") === "true";
    var wasCount = parseInt(like.textContent.replace(/\D/g, ""), 10) || 0;
    // оптимистично: отклик сразу, при отказе серверного — откат. Цифру не
    // показываем и из ответа лайка: скрытие не должно обходиться одним тапом.
    paintLike(like, !wasLiked, wasCount + (wasLiked ? -1 : 1), visible);
    tap();
    Svet.toggleLike(item.id).then(function (answer) {
      paintLike(like, answer.liked, answer.likes === undefined
        ? wasCount + (answer.liked ? 1 : -1) : answer.likes, visible);
    }).catch(function (error) {
      paintLike(like, wasLiked, wasCount, visible);
      if (Svet.state.demo && !Svet.state.me && error && error.status === 401) {
        say("Без регистрации отметку не сохранить. Зарегистрируйся без кода — и отмечай.", "ok");
      } else {
        say(Svet.hintText(error), "bad");
      }
    });
  }

  // Подписка — одна функция на кнопку в шапке и на смахивание вправо: два
  // входа, один предикат и один откат. Разные дороги к одному действию не
  // имеют права по-разному считать результат.
  function setFollow(btn, on) {
    btn.textContent = on ? "Ты подписан" : "Подписаться";
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }

  function toggleFollow(item, btn) {
    var was = btn.getAttribute("aria-pressed") === "true";
    setFollow(btn, !was);
    tap();
    item.following_author = !was;
    Svet.toggleFollow(item.handle).then(function (answer) {
      setFollow(btn, answer.following);
      item.following_author = answer.following;
      if (answer.demo) {
        if (!demoFollowHintShown) {
          demoFollowHintShown = true;
          say("В демо подписка работает только на этом устройстве. После регистрации будет твоя.", "ok");
        }
      } else if (answer.following && !was) {
        say("Ты подписан на @" + item.handle + ". Отменить — той же кнопкой.", "ok");
      }
    }).catch(function (error) {
      setFollow(btn, was);
      item.following_author = was;
      if (Svet.state.demo && !Svet.state.me && error && error.status === 401) {
        say("Без регистрации подписку не сохранить. Зарегистрируйся без кода — и подписывайся.", "ok");
      } else {
        say(Svet.hintText(error), "bad");
      }
    });
  }

  function burst(shot) {
    var heart = shot.querySelector(".sv-burst");
    if (!heart) return;
    heart.classList.remove("is-show");
    void heart.offsetWidth;
    heart.classList.add("is-show");
    window.setTimeout(function () { heart.classList.remove("is-show"); }, 750);
  }

  function paintDiscuss(btn, total) {
    btn.setAttribute("aria-label", "Обсуждение: " + total);
    btn.innerHTML = SvetUI.icon("bubble", 20);
    btn.appendChild(node("span", null, String(total)));
  }

  function shareShot(item) {
    var url = window.location.origin + window.location.pathname +
              "#post-" + item.id;
    // На телефоне — системное окно «поделиться»: тот же жест, что у массовых
    // приложений. На компьютере адрес копируется, и человек видит тот же тост,
    // что и раньше.
    SvetUI.shareMenu({title: "Кадр на «Свет»", url: url}).then(function (kind) {
      if (kind === "abort") return;
      say(kind === "share" ? "Ссылка отправлена." : "Ссылка на кадр скопирована.", "ok");
    }, function () {
      say(url, "bad");
    });
  }

  // Меню из трёх точек: жалоба и ссылка живут здесь, а не в шапке.
  function menu(item, own) {
    SvetUI.dialog({
      label: "Действия с кадром",
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "Кадр @" + item.handle));
        var box = node("div", "sv-menu");
        var go = node("button", "lux-btn", "Перейти в профиль");
        go.type = "button";
        go.addEventListener("click", function () {
          window.location.href = profileLink(item.handle);
        });
        box.appendChild(go);
        var copy = node("button", "lux-btn", "Поделиться");
        copy.type = "button";
        copy.addEventListener("click", function () { shut(); shareShot(item); });
        box.appendChild(copy);
        if (!own) {
          var flag = node("button", "lux-btn", "Пожаловаться");
          flag.type = "button";
          flag.addEventListener("click", function () { shut(); report(item); });
          box.appendChild(flag);
        }
        var cancel = node("button", "lux-btn lux-btn--primary", "Закрыть");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        box.appendChild(cancel);
        panel.appendChild(box);
        closers.push(cancel);
      }
    });
  }

  // ---------- смахивание вправо: подписаться ----------
  // Жест повторяет кнопку, а не заменяет её: у подписки остаётся видимая
  // подпись, поэтому смахивание — ускорение для тех, кто о нём знает, а не
  // лотерея для остальных. Порог один на весь файл; подсказка под пальцем
  // растёт вместе с движением, и человек видит границу до срабатывания.
  var SWIPE_MIN = 110;

  function bindSwipe(card, shot, item, follow) {
    if (!window.PointerEvent) return;
    var startX = 0, startY = 0, dx = 0, active = false, dragging = false;

    // Живая проба мышью (1440) поймала тишину: пока палец — это палец, браузер
    // тащит картинку сам. Под курсором первое же движение превращается в
    // перетаскивание файла, `pointermove` после `dragstart` не приходит, и жест
    // молчит ровно там, где его видно. Отдаём движение себе: картинку здесь
    // никто не вытаскивает, ей это не назначение.
    shot.addEventListener("dragstart", function (event) {
      event.preventDefault();
    });

    shot.addEventListener("pointerdown", function (event) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      // Палец на кнопке или ссылке — это их действие, не наше.
      if (event.target.closest && event.target.closest("button, a, input, textarea, select")) return;
      startX = event.clientX;
      startY = event.clientY;
      dx = 0;
      active = true;
      dragging = false;
    });

    shot.addEventListener("pointermove", function (event) {
      if (!active) return;
      var mx = event.clientX - startX;
      var my = event.clientY - startY;
      if (!dragging) {
        if (Math.abs(mx) < 12) return;
        if (Math.abs(mx) < Math.abs(my) * 1.4) { active = false; return; }
        dragging = mx > 0;
        if (!dragging) { active = false; return; }
      }
      dx = Math.max(0, Math.min(mx, SWIPE_MIN * 1.4));
      shot.style.setProperty("--sv-swipe", (dx / SWIPE_MIN).toFixed(2));
    });

    function release() {
      if (!active) return;
      active = false;
      shot.style.removeProperty("--sv-swipe");
      var pressed = follow.getAttribute("aria-pressed") === "true";
      if (dragging && dx >= SWIPE_MIN && !pressed) toggleFollow(item, follow);
      dragging = false;
      dx = 0;
    }

    shot.addEventListener("pointerup", release);
    shot.addEventListener("pointercancel", release);
  }

  function render(item, order) {
    if (seen[item.id]) return null;
    seen[item.id] = true;

    var card = node("article", "lux-card sv-card");
    card.setAttribute("data-id", item.id);
    card.id = "post-" + item.id;

    var head = node("header", "sv-head");
    head.appendChild(window.SvetUI
      ? SvetUI.avatar(item.display_name, item.author_avatar_url)
      : node("span", "sv-ava", initials(item.display_name)));
    var who = node("div", "sv-who");
    var name = node("a", "sv-name", "@" + item.handle);
    name.href = profileLink(item.handle);
    who.appendChild(name);
    who.appendChild(node("span", "sv-meta", item.display_name));
    if (item.place) {
      // Место текстом автора (9.186): подпись ведёт на выдачу того же места.
      var placeLink = node("a", "sv-meta", item.place);
      placeLink.href = "search.html?place=" + encodeURIComponent(item.place);
      who.appendChild(placeLink);
    }
    if (window.SvetUI) {
      var status = SvetUI.statusMark(item);
      if (status) name.appendChild(status);
    }
    head.appendChild(who);
    head.appendChild(node("span", "sv-grow"));

    var own = !!(Svet.state.me && Svet.state.me.handle === item.handle);
    var follow;
    if (own) {
      follow = node("span", "lux-badge", "твой кадр");
    } else {
      follow = node("button", "lux-btn lux-btn--small",
                    item.following_author ? "Ты подписан" : "Подписаться");
      follow.type = "button";
      follow.setAttribute("aria-pressed", item.following_author ? "true" : "false");
      follow.addEventListener("click", function () { toggleFollow(item, follow); });
    }
    var mark = null;
    if (item.image) {
      mark = node("img", "sv-live-shot");
      mark.src = "img/live-mark.svg";
      mark.alt = "Кадр с реальной съёмки, без генерации";
      // Знак — локальное правило формата, не автоматическая экспертиза
      // подлинности: подсказка честно называет его источник (ADR-38-04).
      mark.title = "Знак площадки: кадр с реальной съёмки, без генерации. "
        + "Это правило формата, не автоматическая проверка подлинности.";
      mark.width = 92;
      mark.height = 20;
    }

    var dots = node("button", "sv-menu-btn");
    // Меню кадра рисует значок из общего набора, а не символ `⋯`: текстовая
    // троеточия — это шрифт вендора, а не наш вектор (docs/30 §4).
    dots.innerHTML = SvetUI.icon("ellipsis", 20);
    dots.type = "button";
    dots.setAttribute("aria-label", "Действия с кадром @" + item.handle);
    dots.addEventListener("click", function () { menu(item, own); });
    head.appendChild(dots);
    if (mark) head.insertBefore(mark, dots);
    card.appendChild(head);

    var like = node("button", "sv-like");
    like.type = "button";
    paintLike(like, item.liked_by_me, item.likes, item.likes_visible === true);
    like.addEventListener("click", function () { doLike(item, like); });

    var images = (item.images && item.images.length)
      ? item.images
      : [{ kind: item.media_kind || "photo", image_url: item.image_url,
           alt: Svet.frameAlt(item), video_url: item.video_url,
           poster_url: item.poster_url }];
    var carousel = images.length > 1;

    var shot = node("div", "sv-shot" + (carousel ? " sv-shot--carousel" : ""));
    var heart = node("div", "sv-burst");
    heart.innerHTML = SvetUI.icon("heart", 72, true);
    heart.setAttribute("aria-hidden", "true");

    function isVideoEntry(entry) {
      return (entry && (entry.kind === "video" || entry.video_url));
    }

    // Зум в ленте не открываем: она показывает маленькую копию, а кадр целиком
    // смотрится в мозаике профиля. Одиночный тап ничего не делает, двойной — лайк.
    function bindTap(el, isVideo) {
      var lastTap = 0;
      el.addEventListener("click", function () {
        if (isVideo) return; // видео управляется своим плеером
        var now = Date.now();
        if (now - lastTap < 320) {
          lastTap = 0;
          doLike(item, like);
          burst(shot);
        } else {
          lastTap = now;
        }
      });
    }

    function renderMedia(entry, i, eager) {
      if (isVideoEntry(entry)) {
        var video = node("video", "sv-video");
        video.src = entry.video_url || entry.image_url;
        if (entry.poster_url || entry.image_url) video.poster = entry.poster_url || entry.image_url;
        video.controls = true;
        video.playsInline = true;
        video.preload = eager ? "metadata" : "none";
        // Автозапуска нет: глушить звук насильно незачем — человек жмёт play
        // сам и вправе услышать ролик как снято.
        video.setAttribute("aria-label", "Видео: " + Svet.frameAlt(entry));
        if (entry.subtitle_url) {
          var track = document.createElement("track");
          track.kind = "subtitles";
          track.label = "Русские";
          track.srclang = "ru";
          track.src = entry.subtitle_url;
          video.appendChild(track);
        }
        bindTap(video, true);
        return video;
      }
      var img = node("img");
      img.src = entry.image_url;
      img.alt = (carousel ? ("Кадр " + (i + 1) + " из " + images.length + ": ") : "Кадр: ") +
        Svet.frameAlt(entry);
      img.loading = eager ? "eager" : "lazy";
      img.decoding = "async";
      img.draggable = false;
      if (eager) img.setAttribute("fetchpriority", "high");
      bindTap(img, false);
      return img;
    }

    if (!carousel) {
      var single = renderMedia(images[0], 0, order < 2);
      shot.appendChild(single);
      shot.appendChild(heart);
      // Смахни вправо — подпишешься. У видео/карусели жест занят управлением, поэтому
      // свайп-подписка остаётся только у одиночного фото.
      if (!own && !item.demo && !isVideoEntry(images[0])) {
        var swipe = node("div", "sv-swipe");
        if (window.SvetUI) swipe.innerHTML = SvetUI.icon("plus", 20);
        swipe.appendChild(node("span", null, "Подписаться"));
        swipe.setAttribute("aria-hidden", "true");
        shot.appendChild(swipe);
        bindSwipe(card, shot, item, follow);
      }
    } else {
      var track = node("div", "sv-carousel");
      track.setAttribute("aria-label", "Карусель: " + images.length + " элементов");
      images.forEach(function (entry, i) {
        var slide = node("div", "sv-slide");
        slide.appendChild(renderMedia(entry, i, order < 2 && i === 0));
        track.appendChild(slide);
      });
      shot.appendChild(track);
      shot.appendChild(heart);
      var pager = node("div", "sv-carousel-pager", "1 / " + images.length);
      pager.setAttribute("aria-live", "polite");
      shot.appendChild(pager);
      var prev = node("button", "sv-carousel-btn sv-carousel-prev", "‹");
      prev.type = "button";
      prev.setAttribute("aria-label", "Предыдущий элемент");
      var next = node("button", "sv-carousel-btn sv-carousel-next", "›");
      next.type = "button";
      next.setAttribute("aria-label", "Следующий элемент");
      function pageIndex() {
        var w = track.clientWidth || 1;
        return Math.max(0, Math.min(images.length - 1, Math.round(track.scrollLeft / w)));
      }
      function preloadAround(i) {
        [i - 1, i + 1].forEach(function (n) {
          if (n < 0 || n >= images.length || !images[n]) return;
          if (isVideoEntry(images[n])) return;
          var src = images[n].image_url;
          if (!src) return;
          var pre = new Image();
          pre.decoding = "async";
          pre.src = src;
        });
      }
      function paintPager() {
        var i = pageIndex();
        pager.textContent = (i + 1) + " / " + images.length;
        prev.disabled = i <= 0;
        next.disabled = i >= images.length - 1;
        preloadAround(i);
      }
      function go(delta) {
        var w = track.clientWidth || 1;
        track.scrollBy({ left: delta * w, behavior: reducedMotion ? "auto" : "smooth" });
      }
      prev.addEventListener("click", function (e) { e.stopPropagation(); go(-1); });
      next.addEventListener("click", function (e) { e.stopPropagation(); go(1); });
      track.addEventListener("scroll", function () {
        window.requestAnimationFrame(paintPager);
      }, { passive: true });
      paintPager();
      shot.appendChild(prev);
      shot.appendChild(next);
    }
    card.appendChild(shot);

    if (item.caption) {
      var cap = node("p", "sv-cap");
      var hl = node("a", "sv-cap-name", "@" + item.handle);
      hl.href = profileLink(item.handle);
      cap.appendChild(hl);
      cap.appendChild(document.createTextNode(" "));
      appendMentionText(cap, item.caption);
      if (item.edited_at) cap.appendChild(node("span", "sv-meta", " · изменено"));
      card.appendChild(cap);
    } else if (item.edited_at) {
      var capE = node("p", "sv-cap sv-meta");
      capE.textContent = "изменено";
      card.appendChild(capE);
    }

    if (item.partner) {
      var support = node("p", "sv-cap sv-meta");
      support.appendChild(document.createTextNode("При поддержке "));
      var brand = node("a", "sv-mention", "@" + item.partner);
      brand.href = profileLink(item.partner);
      support.appendChild(brand);
      card.appendChild(support);
    }

    var actions = node("div", "sv-actions");
    actions.appendChild(like);
    var discuss = node("button", "sv-ghost");
    discuss.type = "button";
    paintDiscuss(discuss, item.comments_count || 0);
    actions.appendChild(discuss);
    var share = node("button", "sv-ghost");
    share.type = "button";
    share.innerHTML = SvetUI.icon("share", 20);
    share.type = "button";
    share.setAttribute("aria-label", "Поделиться кадром @" + item.handle);
    share.addEventListener("click", function () { shareShot(item); });
    actions.appendChild(share);
    var liveSave = !!(Svet.state.me && !item.demo);
    var savedNow = liveSave ? !!item.saved_by_me : isSaved(item.id);
    var save = node("button", "sv-ghost");
    save.type = "button";

    function paintSave(on) {
      save.innerHTML = SvetUI.icon("star", 20, on);
      save.setAttribute("aria-pressed", on ? "true" : "false");
      save.setAttribute("aria-label", on ? "Кадр сохранён" : "Сохранить кадр");
      save.title = on ? "Найдёшь в «Я → Сохранённое»" : "Сохранить кадр";
    }

    paintSave(savedNow);
    save.addEventListener("click", function () {
      // Закладка — тоже оптимистичная: звезда горит сразу, сервер только
      // подтверждает. Откат возвращает именно то состояние, что было.
      paintSave(!(save.getAttribute("aria-pressed") === "true"));
      tap();
      var want = save.getAttribute("aria-pressed") === "true";
      if (!liveSave) {
        var local = toggleSaved(item.id);
        item.saved_by_me = local;
        return;
      }
      Svet.save(item.id).then(function (answer) {
        var now = !!(answer && answer.saved);
        paintSave(now);
        item.saved_by_me = now;
        if (now && firstSave) {
          firstSave = false;
          say("Сохранённое лежит в твоём аккаунте: «Я» → «Сохранённое».", "ok");
        }
      }).catch(function (error) {
        paintSave(want ? false : true);
        say(Svet.hintText(error), "bad");
      });
    });
    actions.appendChild(save);
    var stamp;
    if (!item.demo) {
      stamp = node("time", "sv-meta", Svet.ago(item.created_at));
      stamp.setAttribute("datetime", item.created_at);
      stamp.title = new Date(item.created_at).toLocaleString("ru-RU");
    } else {
      stamp = node("span", "sv-meta", "демо");
    }
    // Подписка живёт рядом с датой внизу карточки: шапка остаётся только про
    // автора, а действие не спорит со знаком правила формата (решение №127).
    actions.appendChild(follow);
    actions.appendChild(stamp);
    card.appendChild(actions);

    // Подглядывание в разговор: одна последняя реплика и счётчик. Весь лист
    // открывается по кнопке — карточка не превращается в ветку на три экрана.
    var peek = node("p", "sv-peek is-hidden");
    var open = node("button", "sv-peek-btn");
    open.type = "button";
    open.addEventListener("click", function () { openComments(item); });
    var talk = node("div", "lux-mt-1");
    talk.appendChild(open);
    talk.appendChild(peek);
    card.appendChild(talk);
    bits[item.id] = { discuss: discuss, peek: peek, open: open };
    paintComments(item);

    discuss.addEventListener("click", function () { openComments(item); });

    if (!reducedMotion && order < 6) {
      card.classList.add("sv-reveal", "sv-delay-" + Math.min(order, 5));
    }

    feed.appendChild(card);
    return card;
  }

  // ---------- загрузка ----------

  function paint(data) {
    // Полоса дня растёт от ответа сервера. Если дорисовать её после карточек,
    // всё видимое ниже съезжает на её высоту (CLS 0.67 на Slow 4G), поэтому
    // она занимает место первой, а карточки встают уже под ней.
    paintToday();
    // Скелетоны первой загрузки уходят именно здесь, с приходом данных:
    // раньше они стирались до запроса, и лента стояла пустым местом.
    if (!loaded) feed.innerHTML = "";
    (data.items || []).forEach(function (item, index) {
      allItems.push(item);
      render(item, index);
    });
    loaded += (data.items || []).length;
    empty.classList.toggle("is-hidden", loaded > 0);
    cursor = data.next_cursor || null;
    done = !cursor;
    moreWrap.classList.toggle("is-hidden", !cursor);
    // «Ты посмотрел всё» говорим только про непустую ленту: пустая площадка и
    // прочитанная лента — разные вещи, и сваливать их в одну строку значит
    // врать человеку про первую.
    end.classList.toggle("is-hidden", !(done && loaded > 0));
    feed.setAttribute("aria-busy", "false");
  }

  function load() {
    // До ответа сервера режим ещё «демо»: ранний скролл иначе нарисует
    // заглушки, поставит `done` и закроет живую ленту до перезагрузки.
    // Загрузка клиента обещания не роняет (на ошибке садится в демо), так
    // что все вызовы — кнопка, повтор, скролл, старт — ждут одного ответа;
    // флаги занятости и конца перепроверяются уже после ожидания.
    return Svet.boot().then(function () {
      if (loading || done) return null;
      loading = true;
      more.disabled = true;
      more.textContent = "Минуточку...";
      // Возвращаем цепочку: без этого `load().then(...)` после модераторского
      // решения падает («undefined is not a promise»), а кадр уже снят — то есть
      // интерфейс врёт о неудаче там, где всё получилось.
      return Svet.feed(cursor, null, feedMode()).then(paint).catch(function (error) {
        feed.setAttribute("aria-busy", "false");
        // Ошибка первой загрузки — не пустая лента: скелетоны уходят, а на
        // месте пустоты ошибка с повтором. Успешная пустота остаётся прежней.
        if (!loaded && empty) {
          feed.innerHTML = "";
          var errorBox = document.getElementById("sv-feed-error");
          var defaultBox = document.getElementById("sv-empty-default");
          if (errorBox) errorBox.classList.remove("is-hidden");
          if (defaultBox) defaultBox.classList.add("is-hidden");
          empty.classList.remove("is-hidden");
        }
        say(Svet.hintText(error), "bad");
      }).then(function () {
        loading = false;
        more.disabled = false;
        more.textContent = "Показать ещё";
      });
    });
  }

  more.addEventListener("click", load);

  // Повтор после ошибки первой загрузки: вернуть честную пустоту на место,
  // а дальше лента решает сама — придёт ответ или снова ошибка.
  var feedRetry = document.getElementById("sv-feed-retry");
  if (feedRetry) {
    feedRetry.addEventListener("click", function () {
      var errorBox = document.getElementById("sv-feed-error");
      var defaultBox = document.getElementById("sv-empty-default");
      if (errorBox) errorBox.classList.add("is-hidden");
      if (defaultBox) defaultBox.classList.remove("is-hidden");
      if (empty) empty.classList.add("is-hidden");
      load();
    });
  }

  // Автоподгрузка по краю экрана: человек листает, а не кликает. Кнопка
  // остаётся — ей пользуются клавиатура и тот, у кого скролл не доходит.
  window.addEventListener("scroll", function () {
    if (done || loading) return;
    var edge = window.innerHeight + window.scrollY;
    if (edge > document.body.offsetHeight - 600) load();
  }, { passive: true });

  // ---------- свежие кадры: пилюля, а не прыжок ----------
  // Переспрашивать сервер лента имеет право только тогда, когда человек в неё
  // возвращается: таймерный поллинг жрёт трафик площадки и ничего не даёт
  // тому, кто ушёл читать другое. Прыжок вверх без спроса — кража прочитанного.
  var pending = [];

  function checkFresh() {
    if (Svet.state.mode !== "живой") return Promise.resolve(null);
    return Svet.feed(null, null, feedMode()).then(function (answer) {
      pending = (answer.items || []).filter(function (item) { return !seen[item.id]; });
      pill.classList.toggle("is-hidden", !pending.length);
      if (pending.length) {
        pill.textContent = "Новых кадров: " + pending.length + " — показать";
      }
      return pending.length;
    }).catch(function () { return null; });
  }

  pill.addEventListener("click", function () {
    pending.slice().reverse().forEach(function (item) {
      var card = render(item, 0);
      if (!card) return;
      allItems.unshift(item);
      loaded += 1;
      feed.insertBefore(card, feed.firstChild);
    });
    pending = [];
    pill.classList.add("is-hidden");
    empty.classList.add("is-hidden");
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  });

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") checkFresh();
  });

  // Право над чужими данными даёт только грант владельца (`db/db.py grant`), а не
  // роль витрины: с 2026-09-30 сервер проверяет `moderator_grants`, и интерфейс
  // обязан показывать очередь тому же человеку, иначе панель появляется у того, у
  // кого 403, и исчезает у владельца с ролью «model» (docs/12 §9 №38).
  function isModerator(state) {
    var grants = (state && state.me && state.me["полномочия"]) || [];
    return !!(state && state.mode === "живой" && grants.length);
  }

  function modRow(item) {
    var row = node("div", "sv-mod");
    if (item.image_url) {
      var img = node("img");
      img.src = item.image_url;
      img.alt = "Кадр, на который пожаловались: " + (item.caption || "без подписи");
      img.loading = "lazy";
      row.appendChild(img);
    }
    var text = node("div", "sv-mod-text");
    text.appendChild(node("b", null, item.reason || "без причины"));
    var meta = node("p", "sv-meta");
    var who = item.kind === "комментарий"
      ? (item.comment_author_handle || "автор удалён")
      : item.kind === "человек"
        ? (item.user_handle || item.user_ref || "аккаунт удалён")
        : (item.author_handle || "автор удалён");
    meta.textContent = "@" + who +
      (item.created_at ? " · " + Svet.ago(item.created_at) : "");
    text.appendChild(meta);
    if (item.comment_body) {
      text.appendChild(node("p", "sv-quiet", "Комментарий: «" + item.comment_body + "»"));
    } else if (item.kind === "комментарий") {
      text.appendChild(node("p", "sv-quiet", "Комментарий удалён; след жалобы сохранён."));
    } else if (item.kind === "человек") {
      text.appendChild(node("p", "sv-quiet", item.user_deleted
        ? "Аккаунт удалён; след жалобы сохранён."
        : "Пометка «живой человек»: " +
          (item.user_verified ? "стоит" : "не стоит") + "."));
    }
    row.appendChild(text);

    var actions = node("div", "sv-mod-actions");
    if (item.kind === "человек" && item.user_handle && item.user_verified) {
      var unverify = node("button", "lux-btn lux-btn--small lux-btn--danger",
                          "Снять пометку");
      unverify.type = "button";
      unverify.setAttribute("aria-label",
        "Снять пометку живого человека с @" + item.user_handle);
      unverify.addEventListener("click", function () {
        SvetUI.confirm({
          label: "Снятие пометки",
          title: "Снять пометку живого человека?",
          text: "Аккаунт и кадры останутся. Пометка «живой человек» исчезнет " +
                "из ленты, профиля и поиска; жалоба останется открытой до решения.",
          yes: "Снять",
          no: "Оставь",
          danger: true,
          onYes: function () {
            unverify.disabled = true;
            return Svet.setVerified(item.user_handle, false).then(function () {
              say("Пометка снята. Жалоба ждёт решения.", "ok");
              return reloadAll();
            }).catch(function (error) {
              unverify.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          },
          onFail: function (error) {
            unverify.disabled = false;
            say(Svet.hintText(error), "bad");
          }
        });
      });
      actions.appendChild(unverify);
    }
    if (item.kind === "комментарий" && item.comment_id) {
      var hide = node("button", "lux-btn lux-btn--small lux-btn--danger",
                      "Скрыть комментарий");
      hide.type = "button";
      hide.setAttribute("aria-label", "Скрыть комментарий по жалобе " + item.id);
      hide.addEventListener("click", function () {
        SvetUI.confirm({
          label: "Скрытие комментария",
          title: "Скрыть этот комментарий?",
          text: "Комментарий исчезнет из листа, строка и след разбора останутся; " +
                "ответы под ним не исчезнут.",
          yes: "Скрыть",
          no: "Не надо",
          danger: true,
          onYes: function () {
            hide.disabled = true;
            return Svet.hideComment(item.comment_id, item.id).then(function () {
              say("Комментарий скрыт, жалоба закрыта.", "ok");
              return reloadAll();
            }).catch(function (error) {
              hide.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          },
          onFail: function (error) { hide.disabled = false; say(Svet.hintText(error), "bad"); }
        });
      });
      actions.appendChild(hide);
    } else if (item.kind === "кадр" && item.shot_id) {
      var down = node("button", "lux-btn lux-btn--small lux-btn--danger", "Снять кадр");
      down.type = "button";
      down.setAttribute("aria-label", "Снять кадр по жалобе " + item.id);
      down.addEventListener("click", function () {
        SvetUI.confirm({
          label: "Снятие кадра",
          title: "Снять этот кадр?",
          text: "Кадр исчезает из ленты сразу. Файл остаётся в карантине 30 дней — " +
                "автор успевает возразить, а жалоба закрывается.",
          yes: "Снять",
          no: "Не надо",
          danger: true,
          onYes: function () {
            down.disabled = true;
            return Svet.takeDown(item.shot_id, item.id).then(function () {
              say("Кадр снят, жалоба закрыта.", "ok");
              return reloadAll();
            }).catch(function (error) {
              down.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          },
          onFail: function (error) { down.disabled = false; say(Svet.hintText(error), "bad"); }
        });
      });
      actions.appendChild(down);
    }
    var close = node("button", "lux-btn lux-btn--small", "Закрыть жалобу");
    close.type = "button";
    close.setAttribute("aria-label", "Закрыть жалобу " + item.id + " без скрытия предмета");
    close.addEventListener("click", function () {
      SvetUI.dialog({
        label: "Закрытие жалобы",
        build: function (panel, shut, closers) {
          panel.appendChild(node("h3", null, "Чем закрываем"));
          panel.appendChild(node("p", "sv-quiet",
            "Заметка остаётся в деле жалобы. Если предмет нарушает правила — " +
            "убери его, а не закрывай сигнал."));
          var note = node("input", "lux-input");
          note.type = "text";
          note.maxLength = 300;
          note.setAttribute("aria-label", "Заметка модератора");
          panel.appendChild(note);
          var row2 = node("div", "lux-row lux-mt-2");
          var yes = node("button", "lux-btn lux-btn--primary", "Закрыть");
          yes.type = "button";
          var no = node("button", "lux-btn", "Отмена");
          no.type = "button";
          no.addEventListener("click", shut);
          yes.addEventListener("click", function () {
            yes.disabled = true;
            Svet.closeReport(item.id, note.value.trim()).then(function () {
              shut();
              say("Жалоба закрыта.", "ok");
              return reloadAll();
            }).catch(function (error) {
              yes.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          row2.appendChild(yes);
          row2.appendChild(no);
          panel.appendChild(row2);
          closers.push(note);
        }
      });
    });
    actions.appendChild(close);
    row.appendChild(actions);
    return row;
  }

  function moderationRender(items) {
    modList.innerHTML = "";
    if (!items.length) {
      modList.appendChild(node("p", "sv-quiet", "Открытых жалоб нет."));
      return;
    }
    items.forEach(function (item) { modList.appendChild(modRow(item)); });
  }

  function closedRender(items) {
    if (!modClosed) return;
    modClosed.innerHTML = "";
    if (!items.length) {
      modClosed.appendChild(node("p", "sv-quiet", "Разобранных жалоб нет."));
      return;
    }
    items.forEach(function (item) {
      var when = String(item.closed_at || "").slice(0, 16).replace("T", " ");
      var text = (item.reason || "жалоба") + " — закрыта " +
        (item.closed_by || "неизвестно") + (when ? " " + when : "");
      if (item.note) text += ". " + item.note;
      modClosed.appendChild(node("p", "sv-meta", text));
    });
  }

  function moderationLoad() {
    var state = stateRef;
    if (!isModerator(state)) {
      moderation.classList.add("is-hidden");
      return Promise.resolve(null);
    }
    moderation.classList.remove("is-hidden");
    return Svet.reports().then(function (answer) {
      moderationRender(answer.items || []);
      return Svet.closedReports();
    }).then(function (answer) {
      closedRender(answer.items || []);
    }).catch(function (error) { say(Svet.hintText(error), "bad"); });
  }

  // Перезапуск ленты после модераторского решения: кадр исчез, счётчики тоже.
  function reloadAll() {
    feed.innerHTML = "";
    cursor = null;
    loaded = 0;
    done = false;
    loading = false;
    pending = [];
    seen = {};
    bits = {};
    allItems = [];
    pill.classList.add("is-hidden");
    end.classList.add("is-hidden");
    return load().then(moderationLoad);
  }

  // Очередь «хочу в клуб» (8.10): только вошедшему, без чужих имён.
  // Кнопка показывает своё состояние; число ждущих — спрос, а не анкета.
  var queueBound = false;
  function queueBlock() {
    var box = document.getElementById("sv-queue-note");
    var text = document.getElementById("sv-queue-text");
    var joinBtn = document.getElementById("sv-queue-join");
    var leaveBtn = document.getElementById("sv-queue-leave");
    if (!box || !joinBtn || !leaveBtn) { return; }
    if (!queueBound) {
      queueBound = true;
      var codeLink = node("a", "lux-btn lux-btn--small",
                          "Ввести код в настройках");
      codeLink.href = "settings.html#sv-club-invite";
      box.appendChild(codeLink);
      joinBtn.addEventListener("click", function () {
        Svet.joinClubQueue().then(showQueue).catch(function () { showQueue(); });
      });
      leaveBtn.addEventListener("click", function () {
        Svet.leaveClubQueue().then(showQueue).catch(function () { showQueue(); });
      });
    }
    function showQueue(answer) {
      var state = answer || {};
      var waiting = state["ждут"] || 0;
      var mine = !!state["я_в_очереди"];
      text.textContent = mine
        ? "Ты в очереди. Приглашение даёт человек внутри — попроси код у автора " +
          "кадра. В очереди " + waiting + " " +
          Svet.plural(waiting, "человек", "человека", "человек") + "; имён там нет." +
          " Очередь только показывает спрос и сама код не выдаёт."
        : "Приглашение даёт человек внутри. Можно попросить код у автора кадра " +
          "или встать в очередь — она видна участникам, но в ней нет имён и контактов." +
          (waiting ? " Сейчас ждут " + waiting + " " +
            Svet.plural(waiting, "человека", "человек", "человек") + "." : "") +
          " Очередь только показывает спрос и сама код не выдаёт.";
      joinBtn.classList.toggle("is-hidden", mine);
      leaveBtn.classList.toggle("is-hidden", !mine);
    }
    Svet.clubQueue().then(showQueue).catch(function () { /* без сервера блок молчит */ });
  }

  function chrome(state) {
    stateRef = state;
    moderationLoad();
    var badge = document.getElementById("sv-mode");
    badge.textContent = state.mode === "живой" ? "живая лента" : "демо без регистрации";
    var demoShown = state.mode !== "живой" || (state.demo && !state.me);
    demoNote.classList.toggle("is-hidden", !demoShown);
    if (demoLive) demoLive.classList.toggle("is-hidden", state.mode !== "живой");
    if (demoOffline) demoOffline.classList.toggle("is-hidden", state.mode === "живой");
    var who = document.getElementById("sv-who");
    var shadow = document.getElementById("sv-shadow-note");
    if (state.me) {
      who.textContent = "@" + state.me.handle;
      who.href = "profile.html?k=" + encodeURIComponent(state.me.handle);
      // Тень обязана знать, чего от неё ждут, и почему её никто не видит:
      // сервер это говорит честно, интерфейс не имеет права молчать
      // (docs/12 §9 №47).
      var wait = state.me["ожидает"];
      if (wait && state.me["пригласил"]) {
        var line = "Выложи " + wait["нужно"] + " " +
          (wait["нужно"] === 1 ? "живой кадр" : "живых кадров") + " — у тебя " +
          wait["кадров"] + ". Пока @" + state.me["пригласил"] +
          " не подтвердит, что это ты, клубные возможности закрыты. " +
          "Кадры уже видны людям. Не подтвердит за " + wait["дней"] +
          " дней — приглашение снимется, профиль и кадры останутся.";
        document.getElementById("sv-shadow-text").textContent = line;
        shadow.classList.remove("is-hidden");
      } else {
        shadow.classList.add("is-hidden");
      }
      // Точка на колокольчике: дела, а не статистика. Считает сервер, а не
      // догадка интерфейса — список живёт на странице «Тебе».
      if (state.me["активен"] && window.SvetUI && SvetUI.inboxDot) {
        Svet.myInviteCodes().then(function (answer) {
          SvetUI.inboxDot(!!(answer["ждут"] || []).length);
        }).catch(function () { /* без точки лента живёт как обычно */ });
      }
      if (!state.me["активен"] && !state.me["пригласил"]) {
        queueBlock();
      } else {
        document.getElementById("sv-queue-note").classList.add("is-hidden");
      }
      var install = document.getElementById("sv-install-note");
      if (install) {
        var standalone = window.matchMedia &&
          window.matchMedia("(display-mode: standalone)").matches;
        install.classList.toggle("is-hidden", !!standalone);
      }
    } else {
      who.textContent = "Войти";
      who.href = "login.html";
      shadow.classList.add("is-hidden");
      document.getElementById("sv-queue-note").classList.add("is-hidden");
      document.getElementById("sv-install-note").classList.add("is-hidden");
      document.getElementById("sv-club-note").classList.toggle("is-hidden", demoShown);
    }
  }

  // ---------- старт ----------
  // Съёмка ушла на свою страницу (`compose.html`): форма высотой в экран
  // внутри ленты превращала чтение в анкету. Здесь остаются только кадры,
  // а «снять» — это центральная кнопка таббара и ссылка в пустом состоянии.

  function saveStreamScroll() {
    try {
      sessionStorage.setItem(STREAM_SCROLL_KEY, String(window.scrollY || 0));
    } catch (e) { /* приватный режим: позиция просто не сохранится */ }
  }

  function restoreStreamScroll() {
    if (requestedId) return;
    var y = 0;
    try { y = parseInt(sessionStorage.getItem(STREAM_SCROLL_KEY) || "0", 10) || 0; } catch (e) { y = 0; }
    if (y > 0) {
      window.requestAnimationFrame(function () {
        window.scrollTo(0, y);
      });
    }
  }

  window.addEventListener("pagehide", saveStreamScroll);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") saveStreamScroll();
  });

  function currentLinkedId() {
    var m = /^#post-([a-zA-Z0-9_]{4,24})$/.exec(window.location.hash || "");
    if (m) return m[1];
    // Карточка вкладки «Обсуждения» ведёт на кадр по `?post=`, а не по якорю:
    // якорь остаётся ссылкой «поделиться», этот адрес — переходом из разговора.
    var asked = new URLSearchParams(location.search).get("post");
    return asked && /^[a-zA-Z0-9_]{4,24}$/.test(asked) ? asked : "";
  }

  function openLinkedPost() {
    requestedId = currentLinkedId();
    if (!requestedId) return Promise.resolve(null);
    var existing = document.getElementById("post-" + requestedId);
    if (existing) {
      existing.scrollIntoView({behavior: reducedMotion ? "auto" : "smooth",
                               block: "start"});
      return Promise.resolve(existing);
    }
    if (Svet.state.mode !== "живой") return Promise.resolve(null);
    return Svet.post(requestedId).then(function (item) {
      if (seen[item.id]) {
        var ready = document.getElementById("post-" + item.id);
        if (ready) ready.scrollIntoView({behavior: reducedMotion ? "auto" : "smooth", block: "start"});
        return ready || null;
      }
      var card = render(item, 0);
      if (!card) return null;
      feed.insertBefore(card, feed.firstChild);
      empty.classList.add("is-hidden");
      card.scrollIntoView({behavior: reducedMotion ? "auto" : "smooth",
                           block: "start"});
      return card;
    }).catch(function () {
      say("Кадр не найден: его сняли или удалили. Показываю ленту.", "bad");
      return null;
    });
  }

  window.addEventListener("hashchange", function () {
    if (currentLinkedId()) openLinkedPost();
  });

  // ---------- вкладка «Обсуждения» ----------
  // Тот же адрес ленты с меткой `view`. Разговоры не открываются здесь листом:
  // карточка ведёт на кадр, а счётчик ответов говорит, что там обсуждают.
  // Гость клуба видит честный вход, а не витрину чужих реплик.
  function bootDiscussions() {
    var box = document.getElementById("sv-stream");
    if (!box) return false;
    var view = new URLSearchParams(location.search).get("view");
    if (view !== "обсуждения") return false;
    var modeSeg = document.getElementById("sv-feed-mode");
    if (modeSeg) modeSeg.classList.add("is-hidden");
    booting.then(function (state) {
      // Шапка обязана знать вошедшего и во вкладке: иначе человек читает
      // «Войти» вместо своего ника. Это делает общая для всех экранов chrome.
      chrome(state);
      var holder = node("div", "sv-discussions");
      // `--no-comments` и неизвестное значение гасят вкладку целиком — на бою
      // без письменного разрешения юридический контур не открывается.
      if (!branchAllowed()) {
        box.innerHTML = '<h1 class="sv-title">Обсуждения</h1>';
        box.appendChild(node("p", "sv-quiet", "Обсуждения сейчас закрыты."));
        revealStream();
        return null;
      }
      if (!Svet.state.me) {
        // Гость получает пустой список без имён и признаков разговоров.
        box.innerHTML = '<h1 class="sv-title">Обсуждения</h1>';
        box.appendChild(node("p", "sv-quiet",
          "Разговоры идут внутри клуба. Войди, чтобы их читать."));
        revealStream();
        return null;
      }
      box.innerHTML = '<h1 class="sv-title">Обсуждения</h1>';
      box.appendChild(holder);
      revealStream();
      return Svet.feed(null, "обсуждения").then(function (page) {
        (page.items || []).forEach(function (c) {
          var a = document.createElement("a");
          a.className = "sv-discussion-card";
          a.href = "stream.html?post=" + encodeURIComponent(c.post_id);
          var image = c.preview
            ? document.createElement("img") : null;
          if (image) {
            image.src = c.preview;
            image.alt = "Кадр, вокруг которого идёт разговор";
            image.width = 56;
            image.height = 56;
            image.loading = "lazy";
            a.appendChild(image);
          }
          var text = node("span", "sv-discussion-text");
          text.textContent = "@" + c.handle + " " + c.body
            + " · ответов: " + c.reply_count;
          a.appendChild(text);
          holder.appendChild(a);
        });
        if (!(page.items || []).length) {
          holder.appendChild(node("p", "sv-quiet", "Разговоров пока нет."));
        }
      });
    }).catch(function (error) {
      box.appendChild(node("p", "sv-quiet", Svet.hintText(error)));
    });
    return true;
  }

  // ---------- старт ----------
  // `booting` поднимается один раз: вкладка проверяется синхронно по адресу,
  // а вопрос «кто пришёл» решается внутри после ответа сервера.
  // ---------- чьи кадры: свои подписки или общее ----------
  // Подписка на первого автора раньше обрывала ленту до своих: общее
  // оставалось только у тех, кто ни на кого не подписан. `?mode=общее` —
  // осознанный выход из своих, сегмент виден лишь вошедшему.
  function feedMode() {
    return new URLSearchParams(location.search).get("mode") === "общее"
      ? "общее" : "";
  }

  function syncFeedMode() {
    var seg = document.getElementById("sv-feed-mode");
    if (!seg) return;
    seg.classList.toggle("is-hidden", !Svet.state.me);
    var all = feedMode() === "общее";
    var own = document.getElementById("sv-mode-own");
    var everyone = document.getElementById("sv-mode-all");
    if (own) {
      if (all) own.removeAttribute("aria-current");
      else own.setAttribute("aria-current", "page");
    }
    if (everyone) {
      if (all) everyone.setAttribute("aria-current", "page");
      else everyone.removeAttribute("aria-current");
    }
  }

  var booting = Svet.boot();
  function boot() {
    if (bootDiscussions()) return;
    return booting.then(function (state) {
      chrome(state);
      syncFeedMode();
      // Кольцо вокруг лица заполняется только там, где есть живая история:
      // ответ берётся у модуля историй, который уже спросил сервер, а не
      // вторым запросом. Полоса дня перерисовывается до ленты, а не после.
      var stories = window.SvetStories;
      if (stories) {
        stories.ready.then(function () {
          storyHandles = {};
          stories.handles().forEach(function (handle) { storyHandles[handle] = true; });
          paintToday();
        }).catch(function () { /* история недоступна — кольцо не зажигаем */ });
      }
      // Тихий переезд закладок первой фазы: что лежало в браузере — уезжает
      // в аккаунт, молча и без двойников (сервер уже знает своё).
      if (Svet.syncSaves) Svet.syncSaves();
      // Истории живут выше кадров; их блок сначала занимает место, потом
      // рисуется лента. Иначе первая страница карточек съезжала бы вниз
      // на высоту полосы историй (CLS на Slow 4G).
      return (stories ? stories.ready : Promise.resolve()).then(function () {
        return load();
      }).then(function () {
        // Показываем один раз и только когда всё на своих местах: верх собран,
        // первая страница карточек нарисована. Показ отложен на кадр: рост
        // и снятие класса в одном кадре браузер считает сдвигом видимого.
        window.requestAnimationFrame(function () {
          window.requestAnimationFrame(revealStream);
        });
      });
    }).then(function () {
      showThemeOnce();
      return openLinkedPost();
    }).then(function () {
      restoreStreamScroll();
      // Свежие кадры не переспрашиваем сразу после первой страницы: это тот же
      // запрос второй раз. Пилюля обновляется при возврате на вкладку
      // (`visibilitychange`) и по кнопке.
    });
  }
  boot();
})();
