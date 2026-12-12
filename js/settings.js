// Свет — настройки человека: режимы, ростер и доступы, согласия, аккаунт.
// Всё, что управляет твоими данными, живёт здесь, а не на витрине профиля.
(function () {
  "use strict";

  var notice = document.getElementById("sv-notice");
  var loginNote = document.getElementById("sv-login-note");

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
  }

  // Владельческие блоки не стучатся в сервер без гранта: ответ 403 всё равно
  // красит консоль браузера, а право живёт в moderator_grants, не в роли.
  // Интерфейс читает те же полномочия из /me, что и сервер (docs/12 §9 №38).
  function hasOwnerGrant() {
    var rights = (Svet.state.me && Svet.state.me["полномочия"]) || [];
    return rights.some(function (g) { return g.scope === "owner"; });
  }

  // Согласия человека: доступ к ним и отзыв — требование ст. 21 152-ФЗ,
  // поэтому блок живёт на странице настроек, а не спрятан в «ещё».
  // Формулировки честные: отзыв значит ровно то, что исполняет сервер
  // (`consent_gate` в server/app.py), а не «магическое скрытие всего».
  var DOCS = [
    ["oferta", "Пользовательское соглашение и оферта",
     "Новую сделку завести будет нельзя — это условия договора. Активные надо довести до расчёта."],
    ["pd", "Персональные данные",
     "Кадр выложить будет нельзя, а данные подлежат уничтожению — значит, аккаунт придётся удалить."],
    ["photo", "Публикация моих фото",
     "Кадр выложить будет нельзя. Уже выложенное остаётся видимым, пока ты не удалишь аккаунт или пока кадр не снимут по жалобе."],
    ["spread", "Распространение: профиль и кадры видны другим",
     "Доступ третьих лиц к твоему профилю и кадрам прекратится: витрина, ленты " +
     "(включая подписчиков), страница профиля, прямые ссылки и каталог. Ты сам(а) " +
     "видишь свои данные как прежде. Чтобы исчезнуть совсем — убери кадры или " +
     "удали аккаунт. Запись об отзыве останется в журнале."],
    ["msgs", "Комментарии, жалобы и уведомления",
     "Комментировать чужие кадры и жаловаться будет нельзя."],
    ["age", "Мне есть 18 лет",
     "Без подтверждения возраста оставаться на площадке нельзя: кадр выложить не получится, а данные удалит «Удалить аккаунт»."]
  ];

  function consentBlock(state) {
    var box = document.getElementById("sv-consents");
    var list = document.getElementById("sv-consent-list");
    var mine = (state.me && state.me.consents) || {};
    list.innerHTML = "";
    DOCS.forEach(function (pair) {
      var doc = pair[0], title = pair[1], warning = pair[2];
      var row = node("li", "sv-consent");
      var active = !!mine[doc];
      row.appendChild(node("b", "", title));
      var status = node("span", "sv-meta", active ? "действует" : "отозвано");
      var button = node("button", "lux-btn lux-btn--small",
                        active ? "Отозвать" : "Подтвердить заново");
      button.type = "button";
      button.setAttribute("aria-label",
        (active ? "Отозвать согласие: " : "Подтвердить согласие: ") + title);
      function refresh() {
        // `state` — тот же объект, что ведёт Svet: после /me там свежие согласия.
        consentBlock(state);
      }
      button.addEventListener("click", function () {
        if (!active) {
          button.disabled = true;
          return Svet.acceptConsent(doc).then(function () {
            say("Согласие «" + title + "» подтверждено.", "ok");
            refresh();
          }).catch(function (error) {
            button.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        }
        SvetUI.confirm({
          label: "Отзыв согласия",
          title: "Отозвать «" + title + "»?",
          text: warning,
          yes: "Отозвать",
          no: "Не надо",
          danger: true,
          onYes: function () {
            button.disabled = true;
            return Svet.revokeConsent(doc).then(function () {
              say("Отзыв записан. Он виден в журнале согласий.", "ok");
              refresh();
            }).catch(function (error) {
              button.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          },
          onFail: function (error) { button.disabled = false;
            say(Svet.hintText(error), "bad"); }
        });
      });
      row.appendChild(status);
      row.appendChild(button);
      list.appendChild(row);
    });
    box.classList.remove("is-hidden");
  }

  // Тихие счётчики (L3): своя настройка показа числа лайков. По умолчанию
  // скрыто, и гость витрины числа не видит ни при каком значении. Блок — только
  // для живого режима: демо и гость не видят ни настройки, ни кнопки.
  function likeCountBlock(state) {
    var box = document.getElementById("sv-like-count");
    var toggle = document.getElementById("sv-like-count-show");
    var save = document.getElementById("sv-like-count-save");
    if (!box || !toggle || !save) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !state.me) return;
    toggle.checked = state.me.hide_like_counts === 0;
    save.addEventListener("click", function () {
      save.disabled = true;
      return Svet.showLikeCount(toggle.checked).then(function () {
        state.me.hide_like_counts = toggle.checked ? 0 : 1;
        say(toggle.checked
          ? "Число лайков увидят другие участники клуба."
          : "Число лайков снова видят только ты и владелец.", "ok");
      }).catch(function (error) {
        toggle.checked = !toggle.checked;
        say(Svet.hintText(error), "bad");
      }).then(function () {
        save.disabled = false;
      });
    });
    box.classList.remove("is-hidden");
  }

  // Скрытые слова (9.175): реплики с моим словом прячутся только у меня.
  // Список принадлежит мне: гость и демо блок не видят, чужие слова не читаются.
  function hiddenWordsBlock() {
    var box = document.getElementById("sv-hidden-words");
    var list = document.getElementById("sv-hidden-list");
    var fresh = document.getElementById("sv-hidden-new");
    var addBtn = document.getElementById("sv-hidden-add");
    if (!box || !list || !fresh || !addBtn) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !Svet.state.me) return;

    function paint(words) {
      list.innerHTML = "";
      if (!words.length) {
        list.appendChild(node("p", "sv-meta", "Скрытых слов пока нет."));
        return;
      }
      words.forEach(function (word) {
        var row = node("p", "lux-row lux-mt-2");
        row.appendChild(node("span", "sv-meta", word));
        var off = node("button", "lux-btn lux-btn--small", "Убрать");
        off.type = "button";
        off.setAttribute("aria-label", "Убрать слово «" + word + "» из скрытых");
        off.addEventListener("click", function () {
          off.disabled = true;
          Svet.removeHiddenWord(word).then(function (answer) {
            paint(answer.words || []);
            say("Слово убрано: реплики с ним снова видны тебе.", "ok");
          }).catch(function (error) {
            off.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        row.appendChild(off);
        list.appendChild(row);
      });
    }

    Svet.hiddenWords().then(function (answer) {
      paint(answer.words || []);
      box.classList.remove("is-hidden");
    }).catch(function () { /* без словаря блок молчит */ });

    function submit() {
      var word = fresh.value.trim();
      if (!word) return say("Напиши слово, которое хочешь скрыть.", "bad");
      addBtn.disabled = true;
      Svet.addHiddenWord(word).then(function (answer) {
        fresh.value = "";
        paint(answer.words || []);
        say("Слово скрыто: реплики с ним не будут показываться тебе.", "ok");
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () { addBtn.disabled = false; });
    }
    addBtn.addEventListener("click", submit);
    fresh.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); submit(); }
    });
  }

  // Двухфакторный вход (9.178): включение по желанию, секрет — один раз.
  function totpBlock(state) {
    var box = document.getElementById("sv-totp-box");
    var stateLine = document.getElementById("sv-totp-state");
    var enableBox = document.getElementById("sv-totp-enable");
    var disableBox = document.getElementById("sv-totp-disable");
    var startBtn = document.getElementById("sv-totp-start");
    var startRow = document.getElementById("sv-totp-start-row");
    var secretInput = document.getElementById("sv-totp-secret");
    var uriInput = document.getElementById("sv-totp-uri");
    var confirmInput = document.getElementById("sv-totp-confirm");
    var confirmBtn = document.getElementById("sv-totp-confirm-btn");
    var backupsBox = document.getElementById("sv-totp-backups");
    var backupsList = document.getElementById("sv-totp-backups-list");
    var offPassword = document.getElementById("sv-totp-off-password");
    var offCode = document.getElementById("sv-totp-off-code");
    var offBtn = document.getElementById("sv-totp-off-btn");
    if (!box || !startBtn) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !state.me) return;

    function paint() {
      var on = !!state.me["двухфакторный_вход"];
      stateLine.textContent = on
        ? "Второй фактор включён: после пароля нужен свежий код."
        : "Второй фактор выключен: вход только по паролю.";
      disableBox.classList.toggle("is-hidden", !on);
      startRow.classList.toggle("is-hidden", on);
      box.classList.remove("is-hidden");
    }
    paint();

    startBtn.addEventListener("click", function () {
      startBtn.disabled = true;
      Svet.totpStart().then(function (answer) {
        secretInput.value = answer.secret || "";
        uriInput.value = answer.uri || "";
        enableBox.classList.remove("is-hidden");
        confirmInput.focus();
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () { startBtn.disabled = false; });
    });

    confirmBtn.addEventListener("click", function () {
      var code = confirmInput.value.trim();
      if (!code) return say("Впиши свежий код из приложения.", "bad");
      confirmBtn.disabled = true;
      Svet.totpConfirm(code).then(function (answer) {
        state.me["двухфакторный_вход"] = true;
        backupsList.textContent = (answer.backup_codes || []).join("  ");
        backupsBox.classList.remove("is-hidden");
        enableBox.classList.add("is-hidden");
        paint();
        say("Двухфакторный вход включён. Сохрани резервные коды.", "ok");
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () { confirmBtn.disabled = false; });
    });

    offBtn.addEventListener("click", function () {
      if (!offPassword.value) return say("Впиши пароль для отключения.", "bad");
      if (!offCode.value.trim()) return say("Впиши свежий или резервный код.", "bad");
      offBtn.disabled = true;
      Svet.totpDisable(offPassword.value, offCode.value.trim()).then(function () {
        state.me["двухфакторный_вход"] = false;
        offPassword.value = "";
        offCode.value = "";
        paint();
        say("Двухфакторный вход выключен: вход снова только по паролю.", "ok");
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () { offBtn.disabled = false; });
    });
  }

  // Партнёрские метки бренда (9.177): входящие предложения решает сам бренд.
  // Блок виден только человеку с включённым режимом бренда.
  function partnerBlock(state) {
    var box = document.getElementById("sv-partner-box");
    var list = document.getElementById("sv-partner-list");
    if (!box || !list) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !state.me) return;
    var modes = state.me["режимы"] || [];
    if (modes.indexOf("brand") < 0) return;

    function paint(items) {
      list.innerHTML = "";
      if (!items.length) {
        list.appendChild(node("p", "sv-meta", "Предложений пока нет."));
        return;
      }
      items.forEach(function (item) {
        var row = node("p", "lux-row lux-mt-2");
        row.appendChild(node("span", "sv-meta",
          "@" + item.author_handle + " — " +
          (item.state === "принято" ? "метка стоит" : "предлагает метку")));
        if (item.state !== "принято") {
          var yes = node("button", "lux-btn lux-btn--small lux-btn--primary", "Подтвердить");
          yes.type = "button";
          yes.addEventListener("click", function () {
            yes.disabled = true;
            Svet.partnerDecide(item.post_id, true).then(function () {
              return Svet.partnerProposals();
            }).then(function (answer) {
              paint(answer.items || []);
              say("Метка подтверждена: подпись появилась под кадром.", "ok");
            }).catch(function (error) {
              yes.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          var no = node("button", "lux-btn lux-btn--small", "Отклонить");
          no.type = "button";
          no.addEventListener("click", function () {
            no.disabled = true;
            Svet.partnerDecide(item.post_id, false).then(function () {
              return Svet.partnerProposals();
            }).then(function (answer) {
              paint(answer.items || []);
              say("Предложение отклонено.", "ok");
            }).catch(function (error) {
              no.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          row.appendChild(yes);
          row.appendChild(no);
        }
        list.appendChild(row);
      });
    }

    Svet.partnerProposals().then(function (answer) {
      paint(answer.items || []);
      box.classList.remove("is-hidden");
    }).catch(function () { /* без предложений блок молчит */ });
  }

  // Интересы человека: готовые пункты и своё название. Всё сохраняется через
  // адреса только для вошедших; гостю блок не показывается даже в демо-режиме.
  // Ответ об ошибке или успехе уходит в общую плашку `#sv-notice`, как и у
  // остальных действий кабинета — отдельного тоста здесь нет.
  function interestsBlock() {
    var box = document.getElementById("sv-interest-box");
    var list = document.getElementById("sv-interest-list");
    var fresh = document.getElementById("sv-interest-new");
    var add = document.getElementById("sv-interest-add");
    var save = document.getElementById("sv-interest-save");
    if (!box || !list || !fresh || !add || !save) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !Svet.state.me) return;

    var tags = [], chosen = [];

    function paint() {
      list.innerHTML = "";
      tags.forEach(function (tag) {
        var row = node("label", "sv-check");
        var input = document.createElement("input");
        input.type = "checkbox";
        input.value = tag.id;
        input.checked = chosen.indexOf(tag.id) >= 0;
        row.appendChild(input);
        row.appendChild(node("span", "", tag.name));
        list.appendChild(row);
      });
    }

    function picked() {
      return Array.prototype.filter.call(list.querySelectorAll("input"),
        function (input) { return input.checked; }).map(function (input) {
          return input.value;
        });
    }

    add.addEventListener("click", function () {
      // Перерисовка списка берёт галочки из `chosen`: без этого шага добавление
      // своего названия молча сбрасывает ещё не сохранённый выбор готовых тем.
      chosen = picked();
      var name = fresh.value.trim();
      if (name.length < 2 || name.length > 32) {
        say("Название интереса — от двух до 32 знаков.", "bad");
        return;
      }
      add.disabled = true;
      return Svet.addInterest(name).then(function (answer) {
        var tag = answer.interest;
        if (tag && chosen.indexOf(tag.id) < 0) chosen.push(tag.id);
        if (tag && !tags.some(function (t) { return t.id === tag.id; })) tags.push(tag);
        fresh.value = "";
        paint();
        say("Интерес добавлен. Нажми «Сохранить интересы», чтобы отметить его.", "ok");
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () { add.disabled = false; });
    });

    save.addEventListener("click", function () {
      save.disabled = true;
      return Svet.setInterests(picked()).then(function (answer) {
        chosen = (answer.items || []).map(function (tag) { return tag.id; });
        paint();
        say("Интересы сохранены. Их увидят только люди внутри клуба.", "ok");
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () { save.disabled = false; });
    });

    return Promise.all([Svet.interests(), Svet.myInterests()]).then(function (both) {
      tags = (both[0] && both[0].items) || [];
      chosen = ((both[1] && both[1].items) || []).map(function (tag) { return tag.id; });
      paint();
      box.classList.remove("is-hidden");
    }).catch(function () { box.classList.add("is-hidden"); });
  }

  // Режимы (docs/12 §9 №38). Тексты честные: режим не обещает того, чего ещё
  // нет. Ростер и доступы к анкете работают (этап 8.3); публикация брифов — нет.
  var MODES = [
    ["model", "Модель", "моделью",
      "Дополнительная роль: твоя анкета участвует в бирже, тебя находят по нише " +
      "и аудитории. Без неё ты обычный участник сети — и это нормально."],
    ["agency", "Агентство", "агентом",
      "Дополнительная роль: приглашать людей в ростер и видеть их анкету можно " +
      "только после того, как человек подтвердит сам. Право разбирать чужие кадры " +
      "и жалобы она не даёт."],
    ["brand", "Бренд", "брендом",
      "Дополнительная роль: публиковать брифы и вести свои сделки — следующий шаг, " +
      "сегодня роль только помечает тебя заказчиком."]
  ];

  function modeBlock(state) {
    var box = document.getElementById("sv-modes");
    var list = document.getElementById("sv-mode-list");
    var mine = (state.me && state.me["режимы"]) || [];
    list.innerHTML = "";
    MODES.forEach(function (row) {
      var kind = row[0], title = row[1], cta = row[2], hint = row[3];
      var active = mine.indexOf(kind) >= 0;
      var li = node("li", "sv-consent");
      li.appendChild(node("b", "", title));
      li.appendChild(node("p", "sv-meta", hint));
      li.appendChild(node("span", "sv-meta", active ? "включён" : "выключен"));
      var button = node("button", "lux-btn lux-btn--small",
                        active ? "Отключить роль" : ("Стать " + cta));
      button.type = "button";
      button.setAttribute("aria-label",
        (active ? "Отключить роль: " : "Стать ") + (active ? title : cta));
      button.addEventListener("click", function () {
        button.disabled = true;
        return Svet.setMode(kind, !active).then(function () {
          say(active ? "Роль «" + title + "» отключена — ты снова просто участник сети."
                      : "Готово: ты стал " + cta + ". Это дополнительная возможность, она не меняет твою ленту.", "ok");
          modeBlock(state);
        }).catch(function (error) {
          button.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      li.appendChild(button);
      list.appendChild(li);
    });

    var grants = document.getElementById("sv-grants");
    var rights = (state.me && state.me["полномочия"]) || [];
    grants.textContent = rights.length
      ? "Полномочия над чужими данными: " + rights.map(function (g) {
          return (g.scope === "owner" ? "владелец площадки" : "гарант") +
                 " (выдал: " + (g.granted_by || "—") + ")";
        }).join(", ") + ". Снимает их тоже только владелец."
      : "Полномочий над чужими данными у тебя нет, и это норма: они нужны " +
        "гаранту и владельцу, и выдаёт их человек, а не галочка.";
    grants.className = "sv-quiet";
    box.classList.remove("is-hidden");
  }

  // Малый круг: свой список людей, который только сужает видимость историй.
  function circleBlock() {
    var box = document.getElementById("sv-circle");
    var list = document.getElementById("sv-circle-list");
    var count = document.getElementById("sv-circle-count");
    var input = document.getElementById("sv-circle-handle");
    var add = document.getElementById("sv-circle-add");
    if (!box || !list) return;

    function paint(data) {
      list.innerHTML = "";
      (data.members || []).forEach(function (member) {
        var li = node("li", "sv-consent");
        li.appendChild(node("b", "", "@" + member.handle));
        li.appendChild(node("span", "sv-meta", member.display_name || ""));
        var out = node("button", "lux-btn lux-btn--small lux-btn--danger", "Убрать");
        out.type = "button";
        out.addEventListener("click", function () {
          out.disabled = true;
          Svet.circleRemove(member.handle).then(function () {
            return Svet.circle().then(paint);
          }).catch(function (e) {
            out.disabled = false;
            say(Svet.hintText(e), "bad");
          });
        });
        li.appendChild(out);
        list.appendChild(li);
      });
      count.textContent = "В круге " + (data.members || []).length +
                          " из " + data.limit + " человек.";
      box.classList.remove("is-hidden");
    }

    if (add && input) {
      add.addEventListener("click", function () {
        var handle = input.value.trim().replace(/^@/, "");
        if (!handle) return;
        add.disabled = true;
        Svet.circleAdd(handle).then(function () {
          input.value = "";
          return Svet.circle().then(paint);
        }).catch(function (e) {
          say(Svet.hintText(e), "bad");
        }).then(function () { add.disabled = false; });
      });
    }
    return Svet.circle().then(paint).catch(function () { box.classList.add("is-hidden"); });
  }

  // Ростер и доступы к анкете (docs/13 §8.7). Здесь нет ни одного места, где
  // агент мог бы открыть чужие поля «по-своему»: список полей показывает сервер,
  // и он же его фильтрует по `data_grants`.
  var FIELD_NAMES = { niche: "ниша", audience: "аудитория", price: "прайс",
                      contacts: "контакты" };
  var ROSTER_LABELS = { "приглашение": "ждёт твоего ответа",
                        "в ростере": "в ростере", "расстались": "расстались" };

  function fieldsBox(list, chosen) {
    Object.keys(FIELD_NAMES).forEach(function (key) {
      var label = node("label", "sv-check");
      var box = document.createElement("input");
      box.type = "checkbox";
      box.value = key;
      box.checked = (chosen || []).indexOf(key) >= 0;
      var text = node("span", "", FIELD_NAMES[key]);
      label.appendChild(box);
      label.appendChild(text);
      list.appendChild(label);
    });
  }

  function pickedFields(list) {
    return Array.prototype.filter.call(list.querySelectorAll("input"),
      function (box) { return box.checked; }).map(function (box) { return box.value; });
  }

  function rosterRow(item, state, refresh) {
    var li = node("li", "sv-consent");
    var asAgent = item.role === "агент";
    li.appendChild(node("b", "", asAgent ? "@" + item.model_handle
                                         : "@" + item.agent_handle));
    li.appendChild(node("span", "sv-meta", ROSTER_LABELS[item.status] || item.status));
    li.appendChild(node("p", "sv-meta", asAgent
      ? "Видит из твоей анкеты: " +
        (item.fields.length ? item.fields.map(function (f) { return FIELD_NAMES[f] || f; }).join(", ")
                            : "ничего")
      : (item.status === "приглашение"
           ? "Если подтвердишь — включится режим «модель» и агентство увидит отмеченные ниже поля."
           : "Твой доступ: " +
             (item.fields.length
                ? item.fields.map(function (f) { return FIELD_NAMES[f] || f; }).join(", ")
                : "отмечено «ничего»"))));
    if (!asAgent && item.status === "приглашение") {
      var boxes = node("div", "sv-checks");
      fieldsBox(boxes, ["niche", "audience"]);
      li.appendChild(boxes);
      var yes = node("button", "lux-btn lux-btn--small lux-btn--primary",
                     "Подтвердить и включить режим «модель»");
      yes.type = "button";
      yes.addEventListener("click", function () {
        yes.disabled = true;
        Svet.confirmInvite(item.id, pickedFields(boxes)).then(function () {
          // Адрес правды — сервер: подтверждение открыло режим, поэтому блок
          // режимов обязан перечитать /me, иначе он останется «выключенным»
          // под честным тостом (решение №134).
          return Svet.me().then(function (fresh) {
            if (fresh && fresh.data && fresh.data.user) {
              state.me = fresh.data.user;
              modeBlock(state);
            }
            return fresh;
          });
        }).then(function () {
          say("Готово: режим «модель» включён, агентство видит выбранные поля.", "ok");
          refresh();
        }).catch(function (error) {
          yes.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      var no = node("button", "lux-btn lux-btn--small", "Отклонить");
      no.type = "button";
      no.addEventListener("click", function () {
        no.disabled = true;
        Svet.declineInvite(item.id).then(function () {
          say("Отклонено. Агент не видит ничего.", "ok");
          refresh();
        }).catch(function (error) {
          no.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      var bad = node("button", "lux-btn lux-btn--small", "Пожаловаться");
      bad.type = "button";
      bad.addEventListener("click", function () {
        bad.disabled = true;
        Svet.reportInvite(item.id, "давление").then(function () {
          say("Жалоба ушла гаранту площадки.", "ok");
          refresh();
        }).catch(function (error) {
          bad.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      li.appendChild(yes); li.appendChild(no); li.appendChild(bad);
    }
    if (item.status === "в ростере") {
      var out = node("button", "lux-btn lux-btn--small lux-btn--danger", "Закрыть доступ");
      out.type = "button";
      out.addEventListener("click", function () {
        SvetUI.confirm({
          label: "Закрыть доступ к анкете",
          title: asAgent ? "Выйти из роста этой модели?" : "Закрыть агенту доступ?",
          text: "Агент перестанет видеть твои поля на следующем же запросе. " +
                "Заключённые сделки останутся видимыми обеим сторонам.",
          yes: "Закрыть",
          no: "Оставь как было",
          onYes: function () {
            return Svet.leaveRoster(item.id).then(function () {
              say("Доступ закрыт.", "ok");
              refresh();
            }).catch(function (error) { say(Svet.hintText(error), "bad"); });
          }
        });
      });
      li.appendChild(out);
    }
    return li;
  }

  function rosterBlock(state) {
    var box = document.getElementById("sv-roster");
    if (!box) return;
    if (Svet.state.mode !== "живой") { box.classList.add("is-hidden"); return; }
    box.classList.remove("is-hidden");
    var list = document.getElementById("sv-roster-list");
    var inviteBox = document.getElementById("sv-roster-invite");
    var agency = ((state.me && state.me["режимы"]) || []).indexOf("agency") >= 0;

    inviteBox.innerHTML = "";
    if (agency) {
      var input = document.createElement("input");
      input.type = "text";
      input.id = "sv-invite-handle";
      input.className = "lux-input";
      input.placeholder = "ник модели";
      var caption = node("label", "sv-quiet", "Пригласить в ростер:");
      // Видимая подпись обязана быть привязана: `aria-label` без `for` оставляет
      // сиротское поле, и средство чтения экрана не свяжет текст с полем.
      caption.htmlFor = input.id;
      var send = node("button", "lux-btn lux-btn--small lux-btn--primary", "Пригласить");
      send.type = "button";
      send.addEventListener("click", function () {
        send.disabled = true;
        Svet.invite(input.value.trim()).then(function () {
          say("Приглашение ушло. Оно ничего не открывает, пока человек не подтвердит.", "ok");
          refresh();
        }).catch(function (error) {
          send.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      inviteBox.appendChild(caption);
      inviteBox.appendChild(input);
      inviteBox.appendChild(send);
    }

    function fill(target, rows, make) {
      target.innerHTML = "";
      if (!rows.length) {
        target.appendChild(node("li", "sv-quiet", "Пока пусто."));
        return;
      }
      rows.forEach(function (row) { target.appendChild(make(row)); });
    }

    function refresh() {
      Promise.all([Svet.roster(), Svet.myGrants(), Svet.myViews()]).then(function (data) {
        var roster = data[0].items, grants = data[1].items, views = data[2].items;
        fill(list, roster, function (item) {
          var row = item;
          row.role = (state.me && item.agent_handle === state.me.handle) ? "агент" : "модель";
          return rosterRow(row, state, refresh);
        });
        fill(document.getElementById("sv-grants-list"), grants, function (g) {
          var li = node("li", "sv-consent");
          li.appendChild(node("b", "", "@" + g.agent_handle));
          li.appendChild(node("span", "sv-meta",
            g.fields.length ? g.fields.map(function (f) { return FIELD_NAMES[f] || f; }).join(", ")
                            : "полей не открыто"));
          if (g.revoked_at) li.appendChild(node("span", "sv-meta", "доступ закрыт"));
          li.appendChild(node("button", "lux-btn lux-btn--small lux-btn--danger",
                              "Заблокировать"));
          li.querySelector("button").type = "button";
          li.querySelector("button").addEventListener("click", function () {
            li.querySelector("button").disabled = true;
            Svet.block(g.agent_handle, true).then(function () {
              say("Заблокирован: приглашений от него больше не будет.", "ok");
              refresh();
            }).catch(function (error) {
              li.querySelector("button").disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          return li;
        });
        fill(document.getElementById("sv-views-list"), views, function (v) {
          var li = node("li", "sv-consent");
          li.appendChild(node("b", "", "@" + v.viewer_handle));
          li.appendChild(node("span", "sv-meta", Svet.ago(v.created_at) || "недавно"));
          if (v.agent_handle) li.appendChild(node("span", "sv-meta", "из ростера"));
          return li;
        });
      }).catch(function (error) {
        list.innerHTML = "";
        list.appendChild(node("li", "sv-quiet", "Список не загрузился: " +
                                        Svet.hintText(error)));
      });
    }
    refresh();
  }

  // Свои просмотры кадров по прямой ссылке. Число приходит из отдельной двери
  // и остаётся в кабинете: ни в чужом профиле, ни на витрине его нет. Здесь
  // нет ни имён, ни идентификаторов — только собственный счётчик.
  function postViewsBlock() {
    var box = document.getElementById("sv-post-views");
    var count = document.getElementById("sv-post-views-count");
    if (!box || !count) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !Svet.state.me) return;
    fetch("/api/v1/me/post-views", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (answer) {
        if (!answer || typeof answer.views !== "number") return;
        count.textContent = String(answer.views);
        var win = document.getElementById("sv-post-views-windows");
        var w = answer["окна"] || {};
        if (win && typeof w["7"] === "number") {
          win.textContent = "За 7 дней: " + w["7"] + " · за 30 дней: " + (w["30"] || 0)
            + " · за 90 дней: " + (w["90"] || 0)
            + ". Окна считаются с сегодняшнего дня, общее число — за всё время.";
        }
        box.classList.remove("is-hidden");
      })
      .catch(function () { /* число вторично: без ответа блок молчит */ });
  }

  // Цифры по своим кадрам (9.179): только автору, только числа.
  function postStatsBlock() {
    var box = document.getElementById("sv-post-stats");
    var list = document.getElementById("sv-post-stats-list");
    if (!box || !list) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !Svet.state.me) return;
    Svet.myPostStats().then(function (answer) {
      var items = (answer && answer.items) || [];
      list.innerHTML = "";
      if (!items.length) {
        list.appendChild(node("p", "sv-meta", "Кадров пока нет."));
      }
      items.forEach(function (item) {
        var day = String(item.created_at || "").slice(0, 10);
        var text = day + " · " + item.views + " просмотров · "
          + item.likes + " лайков · " + item.comments + " реплик"
          + (item.archived ? " · в архиве" : "");
        if (item.caption) text += " — " + item.caption;
        list.appendChild(node("p", "sv-meta", text));
      });
      box.classList.remove("is-hidden");
    }).catch(function () { /* цифры вторичны */ });
  }

  // Ввод кода для человека с открытого профиля. Форма видна ровно тем, кто
  // ещё не в клубе и кому ещё не дали код: активный и приглашённый её не видят.
  // Успех обновляет /me, ошибка оставляет введённый код в поле.
  var clubInviteBound = false;
  function clubInviteBlock(state) {
    var form = document.getElementById("sv-club-invite");
    var input = document.getElementById("sv-club-invite-code");
    var button = document.getElementById("sv-club-invite-submit");
    if (!clubInviteBound) {
      clubInviteBound = true;
      button.addEventListener("click", function () {
        var code = input.value.trim();
        if (!code) {
          say("Введи код приглашения.", "bad");
          return;
        }
        button.disabled = true;
        Svet.claimClubInvite(code).then(function () {
          input.value = "";
          say("Код принят. Выложи живой кадр и дождись подтверждения поручителя.", "ok");
          return Svet.boot();
        }).then(function (fresh) {
          state.me = fresh.me;
          clubInviteBlock(state);
          invitesBlock(state);
        }).catch(function (error) {
          say(Svet.hintText(error), "bad");
        }).then(function () {
          button.disabled = false;
        });
      });
    }
    var me = state.me || {};
    var visible = !!state.me && !me["активен"] && !me["пригласил"];
    form.classList.toggle("is-hidden", !visible);
  }

  // Приглашения закрытого клуба: мои коды, кому пора поручиться, древо.
  // Квота — погашения (недошедшие не в счёт), у владельца без счёта.
  function invitesBlock(state) {
    var box = document.getElementById("sv-invites");
    var list = document.getElementById("sv-invite-list");
    var waiting = document.getElementById("sv-invite-waiting");
    var treeBox = document.getElementById("sv-invite-tree");
    list.innerHTML = "";
    waiting.innerHTML = "";
    treeBox.innerHTML = "";

    // Неактивный профиль ещё не в клубе: клубные списки и древо ему
    // недоступны, поэтому запросы уходят только после раннего выхода.
    if (state.me && !state.me["активен"]) {
      list.innerHTML = "";
      waiting.innerHTML = "";
      treeBox.innerHTML = "";
      if (state.me["пригласил"]) {
        list.appendChild(node("li", "sv-quiet",
          "Тебя пригласил @" + state.me["пригласил"] +
          ": он подтвердит, что это ты, когда выложишь живой кадр."));
      }
      clubInviteBlock(state);
      box.classList.remove("is-hidden");
      return;
    }

    function refresh() {
      Svet.myInviteCodes().then(function (answer) {
        list.innerHTML = "";
        var names = { guest: "гость", member: "участник",
          verified: "проверенный", admin: "администратор" };
        var levelLine = node("li", "sv-meta");
        if (window.SvetUI) levelLine.innerHTML = SvetUI.icon("star", 12);
        levelLine.appendChild(document.createTextNode(
          "Уровень: " + (names[answer.level] || answer.level || "гость")));
        list.appendChild(levelLine);
        var left = answer.unlimited ? "без счёта"
          : "осталось " + answer.left + " из " + answer.quota;
        list.appendChild(node("li", "sv-meta", "Приглашений: " + left));
        (answer.codes || []).forEach(function (c) {
          var codeLine = node("li", "");
          if (window.SvetUI) {
            codeLine.innerHTML = SvetUI.icon(c.used ? "check" : "plus", 12);
          }
          codeLine.appendChild(document.createTextNode(
            c.code + (c.used ? " — занят" : " — ждёт человека")));
          list.appendChild(codeLine);
        });
        var give = node("button", "lux-btn lux-btn--small", "Выдать код");
        give.type = "button";
        if (answer.level === "guest") {
          give.disabled = true;
          give.title = "Код даёт участник клуба после поруки.";
          list.appendChild(node("li", "sv-quiet",
            "Уровень «гость» приглашений не даёт: получи код и слово поручителя."));
        }
        give.addEventListener("click", function () {
          give.disabled = true;
          Svet.issueInviteCode().then(refresh).catch(function (error) {
            give.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        list.appendChild(give);

        waiting.innerHTML = "";
        (answer["ждут"] || []).forEach(function (w) {
          var li = node("li", "", "@" + w.handle +
                                 " — кадров: " + w.photos + " из " + w["нужно"] + ". ");
          // Поручка обязана смотреть на снимки, а не на счётчик: гарант видит
          // кадры своей тени, и больше никто (docs/12 §9 №47).
          var look = document.createElement("a");
          look.textContent = "Смотреть кадры";
          look.href = "profile.html?k=" + encodeURIComponent(w.handle);
          look.setAttribute("aria-label", "Смотреть кадры: " + w.handle);
          li.appendChild(look);
          li.appendChild(document.createTextNode(" "));
          var yes = node("button", "lux-btn lux-btn--small lux-btn--primary",
                         "Это он");
          yes.type = "button";
          yes.setAttribute("aria-label", "Подтвердить: это " + w.handle);
          yes.addEventListener("click", function () {
            yes.disabled = true;
            Svet.confirmShadow(w.code).then(refresh).catch(function (error) {
              yes.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          var no = node("button", "lux-btn lux-btn--small", "Не знаю");
          no.type = "button";
          no.setAttribute("aria-label", "Отказать: не знаю " + w.handle);
          no.addEventListener("click", function () {
            no.disabled = true;
            Svet.refuseShadow(w.code).then(refresh).catch(function (error) {
              no.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          li.appendChild(yes);
          li.appendChild(document.createTextNode(" "));
          li.appendChild(no);
          waiting.appendChild(li);
        });
      }).catch(function (error) {
        list.appendChild(node("li", "sv-quiet", "Список не загрузился: " +
                                        Svet.hintText(error)));
      });
      Svet.inviteTree().then(function (tree) {
        treeBox.innerHTML = "";
        function branch(items, ul) {
          items.forEach(function (kid) {
            var li = node("li", "", "@" + kid.handle);
            if (kid["дети"] && kid["дети"].length) {
              var sub = node("ul", "sv-list");
              branch(kid["дети"], sub);
              li.appendChild(sub);
            }
            ul.appendChild(li);
          });
        }
        var root = node("ul", "sv-list");
        branch(tree["приведённые"] || [], root);
        if (!root.children.length) {
          treeBox.appendChild(node("p", "sv-quiet",
            "Пока никого не привёл — древо начнётся с первого порученного."));
        } else {
          treeBox.appendChild(root);
        }
      }).catch(function () { /* древо вторично: молча */ });
    }
    box.classList.remove("is-hidden");
    refresh();
  }

  // Смена пароля: текущий обязателен, остальные сеансы гаснут. Почты и
  // телефона у площадки нет, поэтому «забыл пароль» решает живая рука
  // владельца (`db.py passwd`), а не письмо со ссылкой.
  function passwordDialog() {
    SvetUI.dialog({
      label: "Смена пароля",
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "Сменить пароль"));
        panel.appendChild(node("p", "sv-quiet",
          "Нужен текущий пароль: так чужой телефон не сменит его молча. " +
          "Остальные сеансы завершатся, этот останется."));

        function field(text, id, auto) {
          var label = node("label", "lux-label", text);
          label.htmlFor = id;
          var input = node("input", "lux-input");
          input.type = "password";
          input.id = id;
          input.autocomplete = auto;
          input.minLength = 8;
          panel.appendChild(label);
          panel.appendChild(input);
          closers.push(input);
          return input;
        }

        var current = field("Текущий пароль", "sv-pass-current", "current-password");
        var next = field("Новый пароль — не короче 8 знаков", "sv-pass-new",
                         "new-password");
        var again = field("Новый пароль ещё раз", "sv-pass-again", "new-password");
        var note = node("p", "sv-quiet");
        note.setAttribute("role", "alert");
        note.setAttribute("aria-live", "assertive");
        panel.appendChild(note);

        var row = node("div", "lux-row lux-mt-2");
        var save = node("button", "lux-btn lux-btn--primary", "Сменить");
        save.type = "button";
        var cancel = node("button", "lux-btn", "Отмена");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        save.addEventListener("click", function () {
          if (next.value.length < 8) {
            note.textContent = "Новый пароль короче 8 знаков.";
            return next.focus();
          }
          if (next.value !== again.value) {
            note.textContent = "Новые пароли не совпали.";
            return again.focus();
          }
          save.disabled = true;
          Svet.changePassword(current.value, next.value).then(function () {
            shut();
            say("Пароль изменён. Другие сеансы завершены.", "ok");
          }).catch(function (error) {
            save.disabled = false;
            note.textContent = Svet.hintText(error);
          });
        });
        row.appendChild(save);
        row.appendChild(cancel);
        panel.appendChild(row);
        closers.push(cancel);
        current.focus();
      }
    });
  }

  // Аккаунт: выход, копия данных и удаление живут в настройках, а не на витрине.
  function accountBlock() {
    var box = document.getElementById("sv-account");
    var actions = document.getElementById("sv-account-actions");
    actions.innerHTML = "";

    var out = node("button", "lux-btn", "Выйти");
    out.type = "button";
    out.addEventListener("click", function () {
      out.disabled = true;
      Svet.logout().then(function () { window.location.href = "login.html"; });
    });

    var pass = node("button", "lux-btn", "Сменить пароль");
    pass.type = "button";
    pass.addEventListener("click", passwordDialog);

    var dump = node("a", "lux-btn", "Выгрузить мои данные");
    dump.href = "/api/v1/export";
    dump.setAttribute("download", "");
    dump.title = "Архив: кадры, согласия, сделки, журнал (ст. 14 152-ФЗ).";

    var drop = node("button", "lux-btn lux-btn--danger", "Удалить аккаунт");
    drop.type = "button";
    drop.addEventListener("click", function () {
      SvetUI.confirm({
        label: "Удаление аккаунта",
        title: "Удалить аккаунт?",
        text: "Кадры, комментарии, лайки и подписки сотрутся, файлы уйдут с сервера. " +
              "Отменить нельзя.",
        yes: "Удалить",
        no: "Оставь как было",
        danger: true,
        // Сначала сервер, потом экран входа: навигация до `DELETE` может
        // оборвать запрос, и человек окажется на входе с живым аккаунтом.
        onYes: function () {
          return Svet.dropAccount().then(function () {
            window.location.href = "login.html";
          });
        },
        onFail: function (error) { drop.disabled = false; say(Svet.hintText(error), "bad"); }
      });
    });

    actions.appendChild(out);
    actions.appendChild(pass);
    actions.appendChild(dump);
    actions.appendChild(drop);
    box.classList.remove("is-hidden");
  }

  // Три снимка владельца едут одним запросом: петля, плотность и доступы
  // читают один ответ, и соседняя карточка не обязана знать, что снимок уже
  // спрошен. Кабинет живёт одной загрузкой страницы — между входами кэша нет.
  var statsAnswer = null;
  function loadStats() {
    if (!statsAnswer) statsAnswer = Svet.stats();
    return statsAnswer;
  }

  // Плотность закрытого клуба: чем измерять петлю вместо недостижимой цели.
  // Блок показывается тогда и только тогда, когда сервер прислал ключ «петля»,
  // то есть когда у человека есть грант владельца. Решать это по роли нельзя:
  // сервер смотрит в moderator_grants, и интерфейс обязан говорить то же самое
  // (docs/12 §9 №38, страж tests/test_front.py::TestClubPulseInterface).
  function pulseBlock() {
    var box = document.getElementById("sv-pulse");
    var list = document.getElementById("sv-pulse-list");
    if (!box || !list) { return; }
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") { return; }
    loadStats().then(function (answer) {
      var pulse = answer && answer["петля"];
      if (!pulse) { return; }   // ключа нет — права нет: молчим, а не нули показываем
      list.innerHTML = "";

      function line(text) { list.appendChild(node("li", "sv-meta", text)); }
      function percent(value) {
        return value === null || value === undefined ? null
          : Math.round(value * 100) + "%";
      }

      line("Оживлено людей: " + pulse["оживлённых"] +
           ", в тени сейчас: " + pulse["теней"] + ".");
      var share = percent(pulse["доля_оживлённых"]);
      line(share === null
        ? "Доля оживлённых: считать ещё нечего — по коду ещё никто не пришёл."
        : "Доля оживлённых: " + share +
          " — столько приглашённых доходят до живого кадра и поруки.");
      var per = pulse["кодов_на_оживлённого"];
      line(per === null || per === undefined
        ? "Кодов в деле: " + pulse["кодов_в_деле"] +
          ". На кого-то пока некого считать."
        : "Кодов в деле: " + pulse["кодов_в_деле"] +
          ", на одного оживлённого — " + per + ".");
      if (pulse["ждут_поруки"]) {
        line("Ждут твоей поруки: " + pulse["ждут_поруки"] +
             " — кадров хватает, подтверждения нет.");
      }
      if (pulse["просрочено"]) {
        line("Просрочено теней: " + pulse["просрочено"] +
             " — эти никы скоро освободятся, квота их не ест.");
      }
      // Пороги читаем из ответа, а не помним наизусть: иначе цифра в тексте
      // однажды разойдётся со слоем данных (docs/12 §9 №47).
      var shots = pulse["порог_кадров"], days = pulse["порог_дней"];
      line("Оживление: " + shots + " " +
           Svet.plural(shots, "живой кадр", "живых кадра", "живых кадров") +
           " и слово поручителя; не дошёл за " + days + " " +
           Svet.plural(days, "день", "дня", "дней") + " — ник свободен.");
      box.classList.remove("is-hidden");
    }).catch(function () { /* счётчики молчат: пусть молчит и этот блок */ });
  }

  // Своя анкета в базе (9.8): человек видит её всегда, агент — только по гранту
  // из `data_grants`. Интерфейс не решает за сервер, что кому можно читать.
  function anketaBlock() {
    var box = document.getElementById("sv-anketa");
    if (!box) { return; }
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") { return; }
    var fields = {
      city: "sv-anketa-city", height: "sv-anketa-height",
      params: "sv-anketa-params", experience: "sv-anketa-experience",
      links: "sv-anketa-links"
    };
    function fill(data) {
      if (!data) { return; }
      Object.keys(fields).forEach(function (key) {
        var el = document.getElementById(fields[key]);
        if (el) { el.value = data[key] === null || data[key] === undefined ? "" : data[key]; }
      });
      box.classList.remove("is-hidden");
    }
    Svet.myAnketa().then(fill).catch(function () { /* без сервера блок молчит */ });
    var save = document.getElementById("sv-anketa-save");
    if (save) {
      save.addEventListener("click", function () {
        var values = {};
        Object.keys(fields).forEach(function (key) {
          var el = document.getElementById(fields[key]);
          if (el) { values[key] = el.value; }
        });
        Svet.saveAnketa(values).then(fill).catch(function () { /* отказ уже в консоли */ });
      });
    }
  }

  // Заявки со своего сайта (9.63): анкета и бриф без внешних сервисов.
  function ownerFormsBlock() {
    var box = document.getElementById("sv-owner-forms");
    var list = document.getElementById("sv-owner-forms-list");
    if (!box || !list) { return; }
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !hasOwnerGrant()) { return; }
    requestOwnerForms();
    function requestOwnerForms() {
      fetch("/api/v1/owner/forms", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (answer) {
          if (!answer || !answer.items || !answer.items.length) { return; }
          list.innerHTML = "";
          answer.items.forEach(function (item) {
            var when = String(item["когда"] || "").slice(0, 16).replace("T", " ");
            var text = when + " · " + (item["форма"] === "model" ? "анкета" : "бриф") +
              " · " + (item["заявка"]["name"] || "без имени");
            if (item["форма"] === "brief" && item["заявка"]["task"]) {
              text += " · " + item["заявка"]["task"].slice(0, 80);
            }
            list.appendChild(node("li", "sv-meta", text));
          });
          box.classList.remove("is-hidden");
        })
        .catch(function () { /* прав нет — блок молчит */ });
    }
  }

  // Книга замеров владельца (9.9): одно закрытие месяца — одной строкой.
  // Блок доступен только тому, кому сервер отдал ключ «текущий» по гранту:
  // решать это по роли в интерфейсе нельзя (docs/12 §9 №38).
  function ownerBookBlock() {
    var box = document.getElementById("sv-owner-book");
    var list = document.getElementById("sv-owner-book-list");
    var button = document.getElementById("sv-owner-book-close");
    if (!box || !list || !button) { return; }
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !hasOwnerGrant()) { return; }
    function line(text) { list.appendChild(node("li", "sv-meta", text)); }
    function money(value) {
      return value === null || value === undefined ? "нет данных"
        : String(value).replace(".", ",") + " ₽";
    }
    function share(value) {
      return value === null || value === undefined ? "нечего мерить"
        : Math.round(value * 100) + "%";
    }
    function render(book) {
      if (!book || !book["текущий"]) { return; }
      var cur = book["текущий"];
      list.innerHTML = "";
      line(cur["месяц"] + ": " + money(cur["выручка"]) + ", сделок " +
           cur["сделок"] + ", " + money(cur["рублей_в_час"]) + " в час, " +
           "доля оживлённых " + share(cur["доля_оживлённых"]) + ".");
      for (var i = 0; i < book["история"].length; i++) {
        var row = book["история"][i];
        line(row["месяц"] + " (закрыт): " + money(row["выручка"]) + ", сделок " +
             row["сделок"] + ".");
      }
      line(book["планка"]
        ? "Планка петли по трём закрытиям: есть с чем сравнивать."
        : "Планка петли появится после трёх закрытий месяца.");
      box.classList.remove("is-hidden");
    }
    Svet.ownerBook().then(render).catch(function () { /* прав нет — блок молчит */ });
    button.addEventListener("click", function () {
      Svet.closeOwnerMonth().then(render).catch(function () { render(null); });
    });
  }

  // Плотность ленты: четыре числа судьбы проекта словами, а не ключами базы
  // (docs/33 §1, задача 10.16). Блок появляется тогда и только тогда, когда
  // сервер прислал ключ «плотность», то есть когда у человека есть грант
  // владельца: решать это по роли нельзя, сервер смотрит в moderator_grants
  // (docs/12 §9 №38, страж tests/test_front.py::TestDensityPanel).
  function densityBlock() {
    var box = document.getElementById("sv-density");
    var list = document.getElementById("sv-density-list");
    if (!box || !list) { return; }
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") { return; }
    loadStats().then(function (answer) {
      var density = answer && answer["плотность"];
      if (!density) { return; }  // ключа нет — права нет: молчим, а не нули показываем
      list.innerHTML = "";

      function line(text) { list.appendChild(node("li", "sv-meta", text)); }
      // Ноль и «не измерено» — разные ответы (docs/12 §9 №63): слой присылает
      // пустоту, и страница обязана сказать «нечего мерить», а не нарисовать 0.
      function num(value) {
        return value === null || value === undefined ? null
          : String(value).replace(".", ",");
      }
      function percent(value) {
        return value === null || value === undefined ? null
          : Math.round(value * 100) + "%";
      }

      var windowDays = density["окно_суток"], base = density["окно_базы_суток"];
      var month = density["месячных"];
      line("Окно замера — " + windowDays + " " +
           Svet.plural(windowDays, "сутки", "суток", "суток") +
           "; месячная база — " + month + " " +
           Svet.plural(month, "человек", "человека", "человек") +
           " (считается за " + base + " " +
           Svet.plural(base, "сутки", "суток", "суток") + ").");

      var per = num(density["кадр_на_человека_в_сутки"]);
      line(per === null
        ? "Кадров на человека в сутки: нечего мерить — по месячной базе считать ещё некого."
        : "Кадров на человека в сутки: " + per + " (планка " +
          num(density["порог_плотности"]) + ", эталон " +
          num(density["эталон_плотности"]) + ") — " +
          (density["плотность_в_планке"] ? "в планке." : "ниже планки."));
      line("Кадров за окно: " + density["кадров_за_окно"] + ", в сутки в среднем — " +
           num(density["кадров_в_сутки"]) + ".");

      var share = percent(density["доля_дневных"]);
      line(share === null
        ? "Доля дневных: нечего мерить — знаменателя ещё нет."
        : "Заходят каждый день: " + share + " месячной базы — в среднем " +
          num(density["дневных_в_среднем"]) + " человек в сутки (планка " +
          percent(density["порог_дневных"]) + ") — " +
          (density["дневные_в_планке"] ? "взята." : "не взята."));

      var cohorts = density["когорты"] || [];
      if (!cohorts.length) {
        line("Когорты входа: нечего мерить — по коду ещё никто не приходил.");
      } else {
        line("Когорты входа по неделям, свежие сверху:");
        cohorts.forEach(function (row) {
          line(row["неделя"] + " — пришли " + row["пришли"] + ", ожили " +
               row["ожили"] + " (" + percent(row["доля"]) + ").");
        });
        var total = density["когорт_всего"];
        if (total && total > cohorts.length) {
          line("Показаны " + cohorts.length + " свежих " +
               Svet.plural(cohorts.length, "неделя", "недели", "недель") +
               " из " + total + ".");
        }
      }
      if (density["без_даты_входа"]) {
        line("Без читаемой даты входа: " + density["без_даты_входа"] +
             " — в когорты они не попали.");
      }
      box.classList.remove("is-hidden");
    }).catch(function () { /* измерение молчит: пусть молчит и этот блок */ });
  }

  // Доступы в сутки: сколько раз площадку трогали — обязанность, которую нельзя
  // подать задним числом (docs/33 §8). Блок появляется тогда и только тогда,
  // когда сервер прислал ключ «доступы», то есть когда у человека есть грант
  // владельца: решать это по роли нельзя, сервер смотрит в таблицу полномочий
  // (docs/12 §9 №38, страж tests/test_owner_pulse.py).
  // Баллы и трата: баланс и услуги с ценами приходят от сервера — цен
  // кабинет наизусть не помнит; решение о трате принимает только ядро,
  // кнопка лишь называет услугу. Ошибка ядра видна словами ядра.
  function tokensBlock() {
    var box = document.getElementById("sv-tokens");
    var balanceEl = document.getElementById("sv-tokens-balance");
    var servicesEl = document.getElementById("sv-tokens-services");
    var note = document.getElementById("sv-tokens-note");
    if (!box || !balanceEl || !servicesEl || !note) return;
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой" || !Svet.state.me) return;
    var services = [];
    function render(balance) {
      balanceEl.textContent = String(balance);
      servicesEl.innerHTML = "";
      services.forEach(function (svc) {
        var enough = balance >= svc["цена"];
        var row = node("p", "sv-meta", "");
        row.appendChild(document.createTextNode(
          svc["название"] + " — " + svc["цена"] + " баллов"));
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lux-btn lux-btn--small";
        btn.textContent = enough ? "Потратить" : "Не хватает баллов";
        btn.disabled = !enough;
        btn.addEventListener("click", function () { spend(svc); });
        row.appendChild(document.createTextNode(" "));
        row.appendChild(btn);
        servicesEl.appendChild(row);
      });
      box.classList.remove("is-hidden");
    }
    function spend(svc) {
      note.textContent = "";
      Svet.spendTokens(svc["ключ"]).then(function (answer) {
        note.textContent = "Потрачено на «" + answer["название"] + "»: " +
          answer["потрачено"] + " баллов. Осталось: " + answer["баланс"] + ".";
        render(answer["баланс"]);
      }).catch(function (err) {
        note.textContent = (err && err.message) || "Трата не прошла. Попробуй ещё раз.";
      });
    }
    Svet.tokensBalance().then(function (answer) {
      if (!answer || typeof answer.balance !== "number") return;
      services = answer["услуги"] || [];
      render(answer.balance);
    }).catch(function () { /* баланс вторичен: без ответа блок молчит */ });
  }

  function accessBlock() {
    var box = document.getElementById("sv-access");
    var list = document.getElementById("sv-access-list");
    if (!box || !list) { return; }
    box.classList.add("is-hidden");
    if (Svet.state.mode !== "живой") { return; }
    loadStats().then(function (answer) {
      var access = answer && answer["доступы"];
      if (!access) { return; }  // ключа нет — права нет: молчим, а не нули показываем
      list.innerHTML = "";

      function line(text) { list.appendChild(node("li", "sv-meta", text)); }
      // Пустой запас и измеренный ноль — разные ответы (docs/12 §9 №63): слой
      // присылает пустоту, и страница обязана сказать это словами.
      function num(value) {
        return value === null || value === undefined ? null
          : String(value).replace(".", ",");
      }

      line("Сегодня обращений: " + access["сегодня"] + ", вчера: " +
           access["вчера"] + ", больше всего за окно: " + access["максимум"] + ".");
      // Порог и срок хранения читаем из ответа, а не помним наизусть: иначе
      // цифра в тексте однажды разойдётся со слоем данных (docs/12 §9 №47).
      var reserve = num(access["запас_в_раз"]);
      line(reserve === null
        ? "Запас до порога считать ещё нечего — обращений в окне пока нет."
        : "Порог — " + access["порог"] + " обращений в сутки; запас до него — " +
          reserve + (access["близко"] ? ", максимум уже близко к порогу." : "."));
      var kept = access["хранится_дней"];
      line("Дни хранятся " + kept + " " +
           Svet.plural(kept, "сутки", "суток", "суток") + ", дальше — уборка.");

      var days = access["сутки"] || [];
      if (!days.length) {
        line("По дням пока пусто: обращений ещё не было.");
      } else {
        line("По дням, свежие сверху (окно — " + access["окно_суток"] +
             " суток):");
        days.forEach(function (row) {
          line(row["day"] + " — " + row["доступов"] + " " +
               Svet.plural(row["доступов"], "обращение", "обращения", "обращений") +
               ".");
        });
      }
      box.classList.remove("is-hidden");
    }).catch(function () { /* измерение молчит: пусть молчит и этот блок */ });
  }

  // Карточка человека: имя, «о себе» и аватар из своего живого кадра.
  // Это не витрина данных, а два действия, которые человек ждёт от фотосети:
  // назваться собой и поставить лицо. Ник здесь не меняется — он адрес.
  function cardBlock(state) {
    var box = document.getElementById("sv-card");
    var ava = document.getElementById("sv-card-ava");
    var name = document.getElementById("sv-card-name");
    var bio = document.getElementById("sv-card-bio");
    var role = document.getElementById("sv-card-role");
    var counter = document.getElementById("sv-card-counter");
    var save = document.getElementById("sv-card-save");
    var grid = document.getElementById("sv-avatar-grid");
    var empty = document.getElementById("sv-avatar-empty");
    var clearWrap = document.getElementById("sv-avatar-clear-wrap");
    var clear = document.getElementById("sv-avatar-clear");
    var posts = [];
    box.classList.remove("is-hidden");

    function paintCounter() {
      counter.textContent = bio.value.length + " / 160";
    }

    function paintUser(user) {
      name.value = user.display_name || "";
      bio.value = user.bio || "";
      if (role && user.role) role.value = user.role;
      paintCounter();
      if (window.SvetUI) SvetUI.paintAvatar(ava, user.display_name, user.avatar_url);
      clearWrap.classList.toggle("is-hidden", !user.avatar_url);
    }

    function paintGrid(user) {
      grid.innerHTML = "";
      if (!posts.length) {
        empty.classList.remove("is-hidden");
        return;
      }
      empty.classList.add("is-hidden");
      posts.forEach(function (post) {
        var choice = node("button", "sv-avatar-choice");
        choice.type = "button";
        choice.setAttribute("aria-label", "Сделать аватаром кадр: " +
          (post.caption || "без подписи"));
        if (user.avatar_post_id === post.id) {
          choice.classList.add("is-active");
          choice.setAttribute("aria-pressed", "true");
        } else {
          choice.setAttribute("aria-pressed", "false");
        }
        var img = node("img");
        img.src = post.image_url || post.image;
        img.alt = "";
        img.loading = "lazy";
        choice.appendChild(img);
        choice.addEventListener("click", function () {
          choice.disabled = true;
          Svet.setAvatar(post.id).then(function (fresh) {
            state.me = fresh;
            paintUser(fresh);
            paintGrid(fresh);
            say("Аватар обновлён: теперь тебя видно лицом.", "ok");
          }).catch(function (error) {
            choice.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        grid.appendChild(choice);
      });
    }

    bio.addEventListener("input", paintCounter);
    paintUser(state.me);

    save.addEventListener("click", function () {
      save.disabled = true;
      save.textContent = "Сохраняю...";
      var wantedRole = role ? role.value : null;
      Svet.updateProfile(name.value, bio.value).then(function (fresh) {
        if (!wantedRole || wantedRole === fresh.role) return fresh;
        return Svet.changeRole(wantedRole);
      }).then(function (fresh) {
        state.me = fresh;
        paintUser(fresh);
        say("Карточка сохранена: имя и роль видны в ленте и поиске.", "ok");
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () {
        save.disabled = false;
        save.textContent = "Сохранить";
      });
    });

    clear.addEventListener("click", function () {
      clear.disabled = true;
      Svet.setAvatar("").then(function (fresh) {
        state.me = fresh;
        paintUser(fresh);
        paintGrid(fresh);
        say("Аватар убран: осталась первая буква имени.", "ok");
      }).catch(function (error) {
        say(Svet.hintText(error), "bad");
      }).then(function () { clear.disabled = false; });
    });

    Svet.user(state.me.handle).then(function (page) {
      posts = (page.posts || []).filter(function (post) { return post.image_url || post.image; });
      paintGrid(state.me);
    }).catch(function () {
      empty.classList.remove("is-hidden");
    });
  }

  function notificationsBlock(state) {
    var box = document.getElementById("sv-notifications");
    var status = document.getElementById("sv-notifications-status");
    var btn = document.getElementById("sv-notifications-toggle");
    if (!box || !status || !btn) return;
    if (state.mode !== "живой" || !state.me) return;

    function setStatus(text) { status.textContent = text; }

    function b64uToBytes(str) {
      var pad = "=".repeat((4 - (str.length % 4)) % 4);
      var base = (str + pad).replace(/-/g, "+").replace(/_/g, "/");
      var raw = window.atob(base);
      var out = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
      return out;
    }

    function getReg() {
      if (!("serviceWorker" in navigator)) return Promise.resolve(null);
      return navigator.serviceWorker.ready.catch(function () {
        return navigator.serviceWorker.getRegistration();
      }).then(function (reg) {
        return reg || navigator.serviceWorker.getRegistration();
      }).catch(function () { return null; });
    }

    function currentSubscription() {
      return getReg().then(function (reg) {
        if (!reg || !reg.pushManager) return null;
        return reg.pushManager.getSubscription().catch(function () { return null; });
      });
    }

    function syncOff(endpoint) {
      if (!endpoint) return Promise.resolve(null);
      return Svet.pushUnsubscribe(endpoint).catch(function () { return null; });
    }

    function refresh() {
      btn.disabled = true;
      var supported = ("Notification" in window) && ("serviceWorker" in navigator) &&
        ("PushManager" in window);
      if (!supported) {
        setStatus("Этот браузер не поддерживает уведомления.");
        btn.textContent = "Недоступно";
        box.classList.remove("is-hidden");
        btn.disabled = true;
        return;
      }
      if (Notification.permission === "denied") {
        setStatus("Уведомления запрещены в настройках браузера. Чтобы включить, разреши их для этого сайта.");
        btn.textContent = "Запрещено";
        box.classList.remove("is-hidden");
        btn.disabled = true;
        return;
      }
      Promise.all([Svet.pushConfig(), currentSubscription()]).then(function (all) {
        var cfg = all[0] || {};
        var sub = all[1];
        if (!cfg.enabled || !cfg.public_key) {
          setStatus("Уведомления на этом сервере пока не настроены.");
          btn.textContent = "Недоступно";
          btn.disabled = true;
          box.classList.remove("is-hidden");
          return;
        }
        if (sub) {
          setStatus("Уведомления на этом устройстве включены.");
          btn.textContent = "Выключить уведомления";
          btn.disabled = false;
          btn.onclick = function () {
            btn.disabled = true;
            var endpoint = sub.endpoint;
            sub.unsubscribe().catch(function () {}).then(function () {
              return syncOff(endpoint);
            }).then(function () {
              say("Уведомления на этом устройстве выключены.", "ok");
              refresh();
            }).catch(function (error) {
              btn.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          };
        } else {
          setStatus(Notification.permission === "granted"
            ? "Уведомления разрешены в браузере, но на этом устройстве ещё не включены."
            : "Уведомления на этом устройстве выключены.");
          btn.textContent = "Включить уведомления";
          btn.disabled = false;
          btn.onclick = function () {
            btn.disabled = true;
            Notification.requestPermission().then(function (perm) {
              if (perm !== "granted") {
                say("Разрешение на уведомления не получено.", "bad");
                refresh();
                return null;
              }
              return getReg().then(function (reg) {
                if (!reg || !reg.pushManager) {
                  throw new Error("Служебный сценарий недоступен.");
                }
                return reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: b64uToBytes(cfg.public_key)
                });
              }).then(function (newSub) {
                if (!newSub) return null;
                return Svet.pushSubscribe(newSub.toJSON ? newSub.toJSON() : JSON.parse(JSON.stringify(newSub)));
              }).then(function () {
                say("Уведомления на этом устройстве включены.", "ok");
                refresh();
              });
            }).catch(function (error) {
              btn.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          };
        }
        box.classList.remove("is-hidden");
      }).catch(function () {
        setStatus("Не удалось проверить настройки уведомлений.");
        btn.textContent = "Проверить снова";
        btn.disabled = false;
        btn.onclick = refresh;
        box.classList.remove("is-hidden");
      });
    }

    refresh();
  }

  Svet.boot().then(function (state) {
    var badge = document.getElementById("sv-mode");
    badge.textContent = state.mode === "живой" ? "живые данные" : "демо: сервера нет";
    if (!state.me) {
      loginNote.classList.remove("is-hidden");
      return;
    }
    cardBlock(state);
    likeCountBlock(state);
    postViewsBlock();
    postStatsBlock();
    hiddenWordsBlock();
    totpBlock(state);
    partnerBlock(state);
    interestsBlock();
    modeBlock(state);
    circleBlock();
    consentBlock(state);
    rosterBlock(state);
    anketaBlock();
    clubInviteBlock(state);
    invitesBlock(state);
    tokensBlock();
    notificationsBlock(state);
    pulseBlock();
    densityBlock();
    accessBlock();
    ownerBookBlock();
    ownerFormsBlock();
    accountBlock();
  });
})();
