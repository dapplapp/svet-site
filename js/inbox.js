// Свет — «Тебе». Дела, которые ждут руки, и активность вокруг твоих кадров.
// Красная точка зажигается по тому, что требует внимания (порука, письма,
// непрочитанные события). Просмотры анкеты — знание про себя, а не долг.
(function () {
  "use strict";

  if (typeof document === "undefined" || typeof window === "undefined") return;
  var Svet = window.Svet;
  if (!Svet) return;

  var TYPES = { casting: "Кастинг", duet: "Дуэт", promo: "Промо" };

  var notice = document.getElementById("sv-notice");
  var who = document.getElementById("sv-who");
  var refresh = document.getElementById("sv-refresh");
  var loginNote = document.getElementById("sv-login-note");
  var quiet = document.getElementById("sv-quiet");

  var need = document.getElementById("sv-need");
  var needList = document.getElementById("sv-need-list");
  var codesLine = document.getElementById("sv-codes");
  var activity = document.getElementById("sv-activity");
  var activityList = document.getElementById("sv-activity-list");
  var deals = document.getElementById("sv-deals");
  var dealsList = document.getElementById("sv-deals-list");
  var mail = document.getElementById("sv-mail");
  var mailList = document.getElementById("sv-mail-list");
  var mailNote = document.getElementById("sv-mail-note");
  var views = document.getElementById("sv-views");
  var viewsList = document.getElementById("sv-views-list");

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

  function money(kop) {
    var rub = Math.round((kop || 0) / 100);
    return rub ? rub.toLocaleString("ru-RU") + " ₽" : "договорная";
  }

  function row(text, note, href) {
    var li = node("li");
    var line = node("span", "sv-row-main", text);
    li.appendChild(line);
    if (note) li.appendChild(node("span", "sv-meta", note));
    if (href) {
      var a = node("a", "sv-row-go", "Открыть");
      a.href = href;
      li.appendChild(a);
    }
    return li;
  }

  function profileLink(handle) {
    return "profile.html?k=" + encodeURIComponent(handle);
  }

  function inviteLink(code) {
    return window.location.origin + "/login.html?invite=" + encodeURIComponent(code);
  }

  function inviteAction(answer) {
    var free = (answer.codes || []).filter(function (c) { return !c.used; })[0];
    if (!free && !answer.unlimited && !answer.left) return null;
    var btn = node("button", "lux-btn lux-btn--small lux-btn--primary",
                   "Скопировать приглашение");
    btn.type = "button";
    btn.title = "Ссылка откроет вход с уже вписанным кодом.";
    btn.addEventListener("click", function () {
      btn.disabled = true;
      var work = free
        ? Promise.resolve(free.code)
        : Svet.issueInviteCode().then(function (born) { return born.code; });
      work.then(function (code) {
        var url = inviteLink(code);
        return SvetUI.copyText(url).then(function () {
          free = null;
          say("Ссылка-приглашение скопирована: отправь её тому, кого знаешь.", "ok");
        }, function () {
          say("Скопируй ссылку вручную: " + url, "bad");
        });
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () {
        btn.disabled = false;
      });
    });
    return btn;
  }

  function show(box, list, items) {
    list.innerHTML = "";
    items.forEach(function (item) { list.appendChild(item); });
    box.classList.toggle("is-hidden", !items.length);
    return items.length > 0;
  }

  function paintInvites(answer) {
    var waiting = answer["ждут"] || [];
    var left = answer.unlimited ? null : answer.left;
    codesLine.textContent = answer.unlimited
      ? "У тебя коды без счёта: ты владелец площадки."
      : "Свободных кодов: " + (left || 0) + " из " + answer.quota +
        ". Код — не валюта: он открывается заново, когда приглашённый оживает.";
    var rows = waiting.map(function (item) {
      return row("@" + item.handle + " — " + (item.name || "без имени"),
                 "кадров " + item.photos + " из " + item["нужно"] +
                 ": ждёт твоего слова",
                 "settings.html#sv-invites");
    });
    var action = inviteAction(answer);
    if (action) {
      var li = node("li", "sv-invite-go");
      li.appendChild(action);
      rows.unshift(li);
    }
    return show(need, needList, rows);
  }

  function eventText(ev) {
    var whoName = ev.actor_name ? ("@" + ev.actor_handle) : "Кто-то";
    if (ev.kind === "like") return whoName + " оценил(а) твой кадр";
    if (ev.kind === "comment") return whoName + " оставил(а) комментарий";
    if (ev.kind === "reply") return whoName + " ответил(а) на комментарий";
    if (ev.kind === "follow") return whoName + " подписался(ась) на тебя";
    if (ev.kind === "mention") return whoName + " упомянул(а) тебя";
    return whoName;
  }

  function eventHref(ev) {
    if (ev.kind === "follow" && ev.actor_handle) return profileLink(ev.actor_handle);
    if (ev.post_id) return "stream.html#post-" + ev.post_id;
    return null;
  }

  function paintActivity(answer) {
    var items = (answer && answer.items) || [];
    var rows = items.map(function (ev) {
      var text = eventText(ev);
      var note = [];
      if (ev.comment_body) note.push("«" + ev.comment_body + "»");
      if (ev.post_caption && (ev.kind === "like" || ev.kind === "comment" || ev.kind === "reply")) {
        note.push(ev.post_caption);
      }
      if (!ev.read_at) note.push("новое");
      var li = row(text, note.join(" · "), eventHref(ev));
      if (!ev.read_at) li.classList.add("is-unread");
      return li;
    });
    return show(activity, activityList, rows);
  }

  function paintDeals(answer) {
    var rows = (answer.items || []).map(function (item) {
      var other = item.model_handle || item.agent_handle ||
        item.party_b || item.party_a;
      return row((TYPES[item.type] || item.type) + " · " + item.status,
                 money(item.amount_kop) + (other ? " · @" + other : ""),
                 other ? profileLink(other) : "");
    });
    return show(deals, dealsList, rows);
  }

  function paintMail(answer) {
    if (Svet.state.dm !== "включена") {
      mail.classList.remove("is-hidden");
      mailNote.textContent = "Переписка выключена на этом сервере до письменного " +
        "ответа юриста. Это не поломка: так площадка держит обещание.";
      mailList.innerHTML = "";
      return false;
    }
    mailNote.textContent = "";
    var rows = (answer.items || []).map(function (item) {
      var unread = item["непрочитанных"] || 0;
      return row(item["последнее"] ? String(item["последнее"]).slice(0, 70) : "Нить",
                 unread ? unread + " новых" : "прочитано",
                 "dm.html");
    });
    return show(mail, mailList, rows);
  }

  function paintViews(answer) {
    var rows = (answer.items || []).map(function (item) {
      return row("@" + item.viewer_handle + " — " + (item.viewer_name || "без имени"),
                 Svet.ago(item.created_at),
                 profileLink(item.viewer_handle));
    });
    return show(views, viewsList, rows);
  }

  function load() {
    if (Svet.state.mode !== "живой") {
      say("Сервер не запущен: дела видно только на живой площадке.", "bad");
      quiet.classList.remove("is-hidden");
      return Promise.resolve(null);
    }
    refresh.disabled = true;
    return Promise.all([
      Svet.myInviteCodes().catch(function () { return { codes: [], "ждут": [], quota: 0, left: 0 }; }),
      Svet.deals().catch(function () { return { items: [] }; }),
      Svet.threads().catch(function () { return { items: [] }; }),
      Svet.myViews().catch(function () { return { items: [] }; }),
      Svet.myEvents().catch(function () { return { items: [], unread: 0 }; })
    ]).then(function (all) {
      var busy = [
        paintInvites(all[0]),
        paintDeals(all[1]),
        paintMail(all[2]),
        paintViews(all[3]),
        paintActivity(all[4])
      ].some(function (x) { return x; });
      quiet.classList.toggle("is-hidden", busy);
      var unreadEvents = (all[4] && all[4].unread) || 0;
      if (unreadEvents > 0 && Svet.markEventsRead) {
        Svet.markEventsRead().catch(function () { return null; });
      }
      if (window.SvetUI && SvetUI.inboxDot) {
        SvetUI.inboxDot(!!((all[0]["ждут"] || []).length ||
          (all[2].items || []).some(function (t) { return (t["непрочитанных"] || 0) > 0; }) ||
          unreadEvents > 0));
      }
      return busy;
    }).catch(function (error) {
      say(Svet.hintText(error), "bad");
    }).then(function () {
      refresh.disabled = false;
    });
  }

  refresh.addEventListener("click", load);

  Svet.boot().then(function (state) {
    if (!state.me) {
      loginNote.classList.remove("is-hidden");
      refresh.classList.add("is-hidden");
      return;
    }
    who.textContent = "@" + state.me.handle;
    who.href = profileLink(state.me.handle);
    load();
  });
})();
