// Свет — письма закрытого клуба: нити, окно, отправка, жалоба, дверь.
(function () {
  "use strict";

  var notice = document.getElementById("sv-notice");
  var loginNote = document.getElementById("sv-login-note");
  var modeBox = document.getElementById("sv-dm-mode");
  var modeBtns = document.getElementById("sv-dm-mode-btns");
  var threadsBox = document.getElementById("sv-threads");
  var threadsEmpty = document.getElementById("sv-threads-empty");
  var windowBox = document.getElementById("sv-window");
  var windowTitle = document.getElementById("sv-window-title");
  var messagesBox = document.getElementById("sv-messages");
  var form = document.getElementById("sv-message-form");
  var field = document.getElementById("sv-message-field");
  var current = null;

  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function say(text, kind) {
    notice.textContent = text;
    notice.classList.remove("is-hidden", "is-ok", "is-bad");
    if (kind === "ok") notice.classList.add("is-ok");
    else if (kind === "bad") notice.classList.add("is-bad");
    if (kind === "ok") setTimeout(function () { notice.classList.add("is-hidden"); }, 5000);
  }

  var MODES = [
    ["контекст", "Только контекст", "Пишут те, с кем есть общее дело."],
    ["все", "Всем", "Дверь открыта: написать может любой вошедший."],
    ["никто", "Никому", "Закрыто совсем: новые нити не откроются."]
  ];

  function paintModes(state) {
    var mine = (state.me && state.me["письма"]) || "контекст";
    modeBtns.innerHTML = "";
    MODES.forEach(function (row) {
      var value = row[0], title = row[1], hint = row[2];
      var btn = node("button", "lux-btn lux-btn--small" +
        (mine === value ? " lux-btn--primary" : ""), title);
      btn.type = "button";
      btn.title = hint;
      btn.setAttribute("aria-pressed", mine === value ? "true" : "false");
      btn.addEventListener("click", function () {
        btn.disabled = true;
        Svet.setDmMode(value).then(function () {
          say("Дверь: " + title.toLowerCase() + ".", "ok");
          paintModes(Svet.state);
        }).catch(function (error) {
          btn.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      modeBtns.appendChild(btn);
    });
    modeBox.classList.remove("is-hidden");
  }

  function threadTitle(item) {
    var kind = { "приглашение": "приглашение", "бриф": "бриф",
                 "сделка": "сделка", "свободное": "разговор" }[item.kind] || "разговор";
    var unread = item["непрочитанных"] ? " · +" + item["непрочитанных"] : "";
    return kind + unread + (item.closed_at ? " · закрыта" : "") +
      (item["последнее"] ? " — «" + item["последнее"].slice(0, 60) + "»" : "");
  }

  function paintThreads(items) {
    threadsBox.innerHTML = "";
    threadsEmpty.classList.toggle("is-hidden", items.length > 0);
    items.forEach(function (item) {
      var li = node("li");
      var open = node("button", "sv-ghost", threadTitle(item));
      open.type = "button";
      open.addEventListener("click", function () { openWindow(item.id); });
      li.appendChild(open);
      threadsBox.appendChild(li);
    });
  }

  function reloadThreads() {
    return Svet.threads().then(function (answer) {
      paintThreads(answer.items || []);
    }).catch(function (error) { say(Svet.hintText(error), "bad"); });
  }

  function paintMessages(items) {
    messagesBox.innerHTML = "";
    if (!items.length) {
      messagesBox.appendChild(node("li", "sv-quiet", "Пока тихо. Напиши первым по делу."));
      return;
    }
    items.slice().reverse().forEach(function (m) {
      var mine = Svet.state.me && m.sender === Svet.state.me.id;
      var li = node("li");
      li.setAttribute("data-mid", m.id);
      li.appendChild(node("b", null, mine ? "ты" : "собеседник"));
      li.appendChild(document.createTextNode(m.body === null
        ? " (сообщение снято гарантом по жалобе)"
        : " " + m.body));
      if (!mine && m.body !== null) {
        var flag = node("button", "sv-ghost");
        flag.type = "button";
        flag.innerHTML = SvetUI.icon("flag", 18);
        flag.type = "button";
        flag.setAttribute("aria-label", "Пожаловаться на сообщение " + m.id);
        flag.addEventListener("click", function () { reportMessage(m.id); });
        li.appendChild(document.createTextNode(" "));
        li.appendChild(flag);
      }
      messagesBox.appendChild(li);
    });
  }

  function reportMessage(mid) {
    SvetUI.dialog({
      label: "Жалоба на сообщение",
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "На что жалуешься"));
        panel.appendChild(node("p", "sv-quiet",
          "Жалоба уходит гаранту в общую очередь. Снятие — только по ней."));
        var input = node("input", "lux-input");
        input.type = "text";
        input.maxLength = 200;
        input.placeholder = "Причина";
        input.setAttribute("aria-label", "Причина жалобы на сообщение");
        panel.appendChild(input);
        var row = node("div", "lux-row lux-mt-2");
        var send = node("button", "lux-btn lux-btn--primary", "Отправить жалобу");
        send.type = "button";
        var cancel = node("button", "lux-btn", "Отмена");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        send.addEventListener("click", function () {
          send.disabled = true;
          Svet.reportMessage(mid, input.value.trim() || "нарушение").then(function () {
            shut();
            say("Жалоба ушла гаранту.", "ok");
          }).catch(function (error) {
            send.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        row.appendChild(send);
        row.appendChild(cancel);
        panel.appendChild(row);
        closers.push(input);
      }
    });
  }

  function openWindow(tid) {
    current = tid;
    windowTitle.textContent = "Нить " + String(tid).slice(0, 8) + "…";
    windowBox.classList.remove("is-hidden");
    refreshWindow();
    windowBox.scrollIntoView();
  }

  function refreshWindow() {
    if (!current) return Promise.resolve(null);
    return Svet.threadMessages(current).then(function (answer) {
      paintMessages(answer.items || []);
      var top = 0;
      (answer.items || []).forEach(function (m) {
        if (m.id > top) top = m.id;
      });
      if (top) Svet.markRead(current, top).catch(function () {});
    }).catch(function (error) { say(Svet.hintText(error), "bad"); });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (!current) return;
    var text = field.value.trim();
    if (!text) return;
    field.disabled = true;
    Svet.sendMessage(current, text).then(function () {
      field.value = "";
      field.disabled = false;
      refreshWindow().then(reloadThreads);
    }).catch(function (error) {
      field.disabled = false;
      say(Svet.hintText(error), "bad");
    });
  });

  document.getElementById("sv-refresh").addEventListener("click", refreshWindow);

  document.getElementById("sv-close-thread").addEventListener("click", function () {
    if (!current) return;
    SvetUI.confirm({
      label: "Закрытие нити",
      title: "Закрыть нить?",
      text: "Новые сообщения приниматься не будут. Прочитанное останется у обеих сторон.",
      yes: "Закрыть",
      no: "Оставь",
      onYes: function () {
        return Svet.closeThread(current).then(function () {
          say("Нить закрыта.", "ok");
          current = null;
          windowBox.classList.add("is-hidden");
          return reloadThreads();
        }).catch(function (error) { say(Svet.hintText(error), "bad"); });
      }
    });
  });

  // Мост экосистемы: адрес релея закрытого клуба живёт в браузере человека,
  // сервер его не знает и не зовёт — ядро без сетевых вызовов (docs/29).
  var relayField = document.getElementById("sv-relay-url");
  try {
    relayField.value = window.localStorage.getItem("svet_relay") || "";
  } catch (e) {}
  document.getElementById("sv-relay-save").addEventListener("click", function () {
    try {
      window.localStorage.setItem("svet_relay",
        relayField.value.trim().replace(/\/+$/, ""));
    } catch (e) {}
    say("Адрес запомнен на этом устройстве.", "ok");
  });
  document.getElementById("sv-relay-open").addEventListener("click", function () {
    var base = "";
    try {
      base = window.localStorage.getItem("svet_relay") || "";
    } catch (e) {}
    if (!base) {
      say("Сначала вставь адрес релея — без него вести некуда.", "bad");
      relayField.focus();
      return;
    }
    window.open(base, "_blank", "noopener");
  });

  Svet.boot().then(function (state) {
    var badge = document.getElementById("sv-mode");
    badge.textContent = state.mode === "живой" ? "живая связь" : "демо: сервера нет";
    if (!state.me) {
      loginNote.classList.remove("is-hidden");
      return;
    }
    if (state.mode === "живой" && state.dm !== "включена") {
      say("Переписка выключена на этом сервере до письменного ответа юриста. "
        + "Это не поломка: так площадка держит обещание.", "info");
      document.getElementById("sv-dm-mode").classList.add("is-hidden");
      threadsBox.innerHTML = "";
      threadsBox.classList.add("is-hidden");
      document.getElementById("sv-window").classList.add("is-hidden");
      return;
    }
    paintModes(state);
    reloadThreads();
  });
})();
