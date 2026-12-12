// Свет — страница человека: посчитанные цифры, сетка кадров, подписка, удаление.
(function () {
  "use strict";

  // Русские названия ролей витрины: роль приходит из ядра кодом, человеку
  // нужно слово. Словарь — один адрес правды для подписи в профиле.
  var ROLES = {
    model: "модель", photographer: "фотограф, видеограф", artist: "артист",
    musician: "музыкант", actor: "актёр", channel: "канал",
    advertiser: "бренд", viewer: "просто пользователь",
    agency: "агентство", guarantor: "гарант"
  };
  var notice = document.getElementById("sv-notice");
  var SvetState = null;          // нужно, чтобы после удаления перерисовать сетку
  var requested = new URLSearchParams(window.location.search).get("k");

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

  function counts(stats) {
    var box = document.getElementById("sv-counts");
    box.innerHTML = "";
    [["кадр", "camera", stats.posts], ["нравится", "heart", stats.likes],
     ["подписчик", "person", stats.followers], ["подписок", "users", stats.following]]
      .forEach(function (pair) {
        var wrap = node("div");
        // Термин идёт первым, число вторым: так читает список программ
        // чтения. Число остаётся сверху визуально через CSS order.
        var label = node("dt", "sv-meta sv-count-label");
        if (window.SvetUI) label.innerHTML = SvetUI.icon(pair[1], 12);
        // Слово видно и глазами: значок без подписи читается только тем, кто
        // знает набор. Термин по-прежнему первым в разметке (программы чтения).
        label.appendChild(node("span", null, pair[0]));
        wrap.appendChild(label);
        wrap.appendChild(node("dd", "lux-num sv-num", String(pair[2] || 0)));
        box.appendChild(wrap);
      });
  }

  // Ссылка на профиль — тот же адрес, по которому страница открывается сама.
  // На телефоне открывается системное окно «поделиться», на компьютере адрес
  // копируется: обе двери ведут к одному действию.
  function shareProfile(handle) {
    var url = window.location.origin + "/profile.html?k=" + encodeURIComponent(handle);
    SvetUI.shareMenu({title: "Профиль на «Свет»", url: url}).then(function (kind) {
      if (kind === "abort") return;
      say(kind === "share" ? "Ссылка отправлена." : "Ссылка на профиль скопирована.", "ok");
    }, function () {
      say(url, "bad");
    });
  }

  function shareButton(handle) {
    var btn = node("button", "lux-btn");
    btn.type = "button";
    btn.innerHTML = SvetUI.icon("share", 20);
    btn.setAttribute("aria-label", "Скопировать ссылку на профиль");
    btn.title = "Скопировать ссылку на профиль";
    btn.addEventListener("click", function () { shareProfile(handle); });
    return btn;
  }

  function profileLink(handle) {
    return "profile.html?k=" + encodeURIComponent(handle);
  }

  function isHandleChar(ch) {
    return /[0-9A-Za-zА-Яа-яЁё_.]/.test(ch || "");
  }

  function appendMentionText(parent, text, handleLink) {
    var s = String(text || "");
    var re = /@([a-z0-9а-я_.]{3,32})|#([^\d\W][\w]{1,31})/ig;
    var last = 0;
    var m;
    var toHref = handleLink || profileLink;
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
        a.href = toHref(m[1]);
      }
      parent.appendChild(a);
      last = start + m[0].length;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
  }

  function firstImage(item) {
    var list = item.images || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && (list[i].poster_url || list[i].image_url)) return list[i];
    }
    return list[0] || { image_url: item.image_url || item.image, kind: item.media_kind || "photo" };
  }

  function isVideoItem(item) {
    if (item && item.media_kind === "video") return true;
    var first = (item && item.images && item.images[0]) || null;
    return !!(first && (first.kind === "video" || first.video_url));
  }

  function grid(page, own, opts) {
    opts = opts || {};
    var archivedView = !!opts.archived;
    // Закрепление и порядок — управление только своей живой сеткой: гость и
    // демо-режим не видят ни кнопок, ни подписи «Закреплённое».
    var manage = own && !archivedView && Svet.state.mode === "живой";
    // Первая незакреплённая карточка не может подняться выше закреплённых:
    // порядок всегда кладёт их первыми, поэтому «Выше» на этой границе
    // обманывало бы — кнопки просто нет.
    var pinnedCount = (page.posts || []).filter(function (p) { return !!p.pinned; }).length;
    var orderNote = document.getElementById("sv-grid-order-note");
    if (orderNote) orderNote.classList.toggle("is-hidden", !manage);
    var box = document.getElementById("sv-grid");
    var caps = document.getElementById("sv-caps");
    var empty = document.getElementById("sv-empty");
    box.innerHTML = "";
    if (caps) caps.innerHTML = "";
    (page.posts || []).forEach(function (item, index) {
      var figure = node("figure", "sv-cell");
      // Кадр и панель действий — разные зоны: панель стоит под кадром в потоке,
      // а не наезжает на фотографию (слово владельца 23.11.2026).
      var frame = node("div", "sv-cell-frame");
      var cover = firstImage(item);
      var video = isVideoItem(item);
      var img = node("img");
      img.src = (video ? (cover.poster_url || cover.image_url) : (cover.image_url || item.image_url || item.image)) || "";
      img.alt = Svet.frameAlt(item);
      img.loading = "lazy";
      if (!img.getAttribute("src")) frame.classList.add("is-empty");
      // Сетка и мозаика — один кадр, один адрес: зум открывает авторский
      // файл в обеих вкладках, а не уменьшенную копию из img.src.
      var full = cover.full || (item.image ? "/uploads/" + item.image : img.src);
      if (img.src && !video) img.setAttribute("data-zoom", full);
      frame.appendChild(img);
      if (video) {
        var vb = node("span", "sv-video-mark");
        vb.innerHTML = SvetUI.icon("play", 12);
        vb.appendChild(node("span", "lux-visually-hidden", "видео"));
        vb.title = "Видео";
        frame.appendChild(vb);
      }
      var mediaCount = item.media_count || (item.images || []).length || 1;
      if (mediaCount > 1) {
        var multi = node("span", "sv-multi");
        multi.innerHTML = SvetUI.icon("camera", 12);
        multi.appendChild(document.createTextNode(String(mediaCount)));
        multi.setAttribute("aria-label", "Несколько кадров: " + mediaCount);
        multi.title = "Несколько кадров";
        frame.appendChild(multi);
      }
      var cap = node("figcaption", "sv-cell-meta");
      if (item.likes_visible) {
        var heart = node("span", "sv-cell-ic");
        heart.innerHTML = SvetUI.icon("heart", 14);
        cap.appendChild(heart);
        cap.appendChild(node("span", null, String(item.likes || 0)));
      }
      var bubble = node("span", "sv-cell-ic");
      bubble.innerHTML = SvetUI.icon("bubble", 14);
      cap.appendChild(bubble);
      cap.appendChild(node("span", null, String(item.comments_count || 0)));
      if (archivedView) cap.appendChild(node("span", "lux-badge", "архив"));
      if (item.pinned) {
        var pinned = node("span", "lux-badge sv-pin-tag");
        pinned.innerHTML = SvetUI.icon("star", 12);
        pinned.appendChild(node("span", "lux-visually-hidden", "Закреплённое"));
        pinned.title = "Закреплённое";
        cap.appendChild(pinned);
      }
      frame.appendChild(cap);
      figure.appendChild(frame);
      if (own) {
        var actions = node("div", "sv-cell-actions");
        actions.appendChild(iconAction(editButton(item), "sliders", "Править"));
        if ((item.images || []).length > 1) {
          actions.appendChild(iconAction(coverButton(item), "image", "Обложка"));
        }
        actions.appendChild(iconAction(archiveButton(item, archivedView), "archive",
          archivedView ? "Вернуть" : "Архив"));
        if (!archivedView) {
          actions.appendChild(iconAction(moveButton(item), "folder", "Папка"));
        }
        if (manage) {
          actions.appendChild(iconAction(pinButton(item), "star", "Закрепить"));
          var order = positionButtons(item, index,
                                      (page.posts || []).length, pinnedCount);
          order.querySelectorAll("button").forEach(function (button) {
            var up = button.classList.contains("sv-post-up");
            iconAction(button, up ? "up" : "down", up ? "Выше" : "Ниже");
          });
          actions.appendChild(order);
          actions.appendChild(iconAction(commentsModeButton(item), "bubble", "Реплики"));
          actions.appendChild(iconAction(partnerButton(item), "users", "Метка бренда"));
        }
        actions.appendChild(iconAction(dropButton(item, page), "x", "Убрать"));
        figure.appendChild(actions);
      }
      box.appendChild(figure);
      if (item.caption && caps) {
        var pcap = node("p", "sv-cap");
        appendMentionText(pcap, item.caption, function (h) { return "profile.html?k=" + encodeURIComponent(h); });
        if (item.edited_at) pcap.appendChild(node("span", "sv-meta", " · изменено"));
        caps.appendChild(pcap);
      } else if (own && item.edited_at && caps) {
        caps.appendChild(node("p", "sv-meta sv-cap", "изменено"));
      }
      if (item.partner && caps) {
        var support = node("p", "sv-cap sv-meta");
        support.appendChild(document.createTextNode("При поддержке "));
        var brand = node("a", "sv-mention", "@" + item.partner);
        brand.href = profileLink(item.partner);
        support.appendChild(brand);
        caps.appendChild(support);
      }
    });
    if (empty) {
      if (archivedView) {
        empty.innerHTML = "<b>В архиве пусто</b><p>Сюда попадают публикации, которые ты убрал из профиля, но не удалил.</p>";
      } else {
        empty.innerHTML = "<b>Кадров пока нет</b><p>Первый кадр выкладывается на странице съёмки.</p>" +
          "<p><a class=\"lux-btn lux-btn--primary\" href=\"compose.html\">Снять кадр</a></p>";
      }
      empty.classList.toggle("is-hidden", !!(page.posts || []).length);
    }
    SvetUI.bindZoom(box);
    renderHighlights(page, own && Svet.state.mode === "живой");
  }

  // Закреплённые истории профиля: те же предикаты, что у живых историй,
  // решает сервер; здесь только честная полоса миниатюр.
  function renderHighlights(page, own) {
    var section = document.getElementById("sv-highlights");
    var list = document.getElementById("sv-highlights-list");
    if (!section || !list) return;
    var items = page.highlights || [];
    list.innerHTML = "";
    items.forEach(function (s) {
      var wrap = node("div", "sv-highlight-wrap");
      var a = node("a", "sv-highlight-item");
      a.href = s.image_url || "#";
      var img = node("img");
      img.src = s.image_url || "";
      img.alt = "Закреплённая история" + (s.caption ? ": " + s.caption : "");
      img.loading = "lazy";
      img.decoding = "async";
      if (s.image) img.setAttribute("data-zoom", "/uploads/" + s.image);
      a.appendChild(img);
      if (s.caption) a.appendChild(node("span", "sv-highlight-cap", s.caption));
      wrap.appendChild(a);
      if (own) {
        // Выход из закрепа прямо на своём профиле: снять закреп, а истёкшую
        // историю сервер при этом удаляет совсем (см. подпись ниже).
        var off = node("button", "lux-btn lux-btn--small sv-highlight-off",
                       "Снять закреп");
        off.type = "button";
        off.setAttribute("aria-label", "Снять закреп истории" +
          (s.caption ? ": " + s.caption : ""));
        off.addEventListener("click", function () {
          off.disabled = true;
          Svet.highlightStory(s.id, false).then(function () {
            return refreshPage();
          }).catch(function () { off.disabled = false; });
        });
        wrap.appendChild(off);
      }
      list.appendChild(wrap);
    });
    var note = document.getElementById("sv-highlight-note");
    if (note) note.classList.toggle("is-hidden", !(own && items.length));
    section.classList.toggle("is-hidden", !items.length);
    if (items.length && SvetUI.bindZoom) SvetUI.bindZoom(section);
  }

  // Папки — личные подписи съёмок. Их видит и меняет только владелец, и
  // только в мозаике: стена кадров остаётся хронологией, а мозаика — рабочим
  // разбором. Папка исчезает сама, когда в ней не осталось кадров.
  var currentAlbum = "";
  var lastPage = null;
  var lastState = null;

  function refreshPage() {
    if (!lastPage) return Promise.resolve(null);
    return Svet.user(lastPage.handle).then(function (fresh) {
      paint(fresh, lastState);
    });
  }

  function partnerButton(item) {
    var button = node("button", "lux-btn lux-btn--small sv-post-partner", "Метка бренда");
    button.type = "button";
    button.setAttribute("aria-label", "Предложить партнёрскую метку бренду");
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      SvetUI.dialog({
        label: "Партнёрская метка",
        build: function (panel, shut, closers) {
          panel.appendChild(node("h3", null, "Партнёрская метка"));
          if (item.partner) {
            panel.appendChild(node("p", "sv-quiet",
              "Сейчас стоит «При поддержке @" + item.partner + "»."));
            var off = node("button", "lux-btn lux-btn--primary", "Снять метку");
            off.type = "button";
            off.addEventListener("click", function () {
              off.disabled = true;
              Svet.partnerRemove(item.id).then(function () {
                shut();
                return refreshPage();
              }).then(function () {
                say("Метка снята.", "ok");
              }).catch(function (error) {
                off.disabled = false;
                say(Svet.hintText(error), "bad");
              });
            });
            var cancel0 = node("button", "lux-btn", "Отмена");
            cancel0.type = "button";
            cancel0.addEventListener("click", shut);
            var row0 = node("div", "lux-row lux-mt-2");
            row0.appendChild(off);
            row0.appendChild(cancel0);
            panel.appendChild(row0);
            closers.push(off);
            closers.push(cancel0);
            return;
          }
          panel.appendChild(node("p", "sv-quiet",
            "Предложение уходит человеку с режимом бренда. Подпись появится, "
            + "только если он подтвердит. Денег площадка не берёт и не платит."));
          var lab = node("label", "lux-label", "Ник бренда");
          lab.setAttribute("for", "sv-partner-handle");
          panel.appendChild(lab);
          var input = node("input", "lux-input");
          input.type = "text";
          input.id = "sv-partner-handle";
          input.maxLength = 32;
          input.setAttribute("aria-label", "Ник бренда без знака собака");
          panel.appendChild(input);
          var alert = node("p", "sv-quiet", "");
          panel.appendChild(alert);
          var row = node("div", "lux-row lux-mt-2");
          var send = node("button", "lux-btn lux-btn--primary", "Предложить");
          send.type = "button";
          var cancel = node("button", "lux-btn", "Отмена");
          cancel.type = "button";
          cancel.addEventListener("click", shut);
          send.addEventListener("click", function () {
            var handle = input.value.trim().replace(/^@/, "");
            if (!handle) { alert.textContent = "Напиши ник бренда."; return; }
            send.disabled = true;
            Svet.partnerPropose(item.id, handle).then(function () {
              shut();
              say("Предложение ушло бренду. Подпись появится после подтверждения.", "ok");
            }).catch(function (error) {
              send.disabled = false;
              alert.textContent = Svet.hintText(error);
            });
          });
          row.appendChild(send);
          row.appendChild(cancel);
          panel.appendChild(row);
          closers.push(input);
          closers.push(cancel);
        }
      });
    });
    return button;
  }

  function moveButton(item) {
    var button = node("button", "lux-btn lux-btn--small sv-album-move", "Папка");
    button.type = "button";
    button.setAttribute("aria-label", "Перенести кадр в папку");
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      SvetUI.dialog({
        label: "Папка кадра",
        build: function (panel, shut, closers) {
          panel.appendChild(node("h3", null, "Папка для кадра"));
          panel.appendChild(node("p", "sv-quiet",
            "Личное название съёмки. Пустое имя убирает кадр из папки. Гостю папки не видны."));
          var input = node("input", "lux-input");
          input.type = "text";
          input.maxLength = 60;
          input.value = item.album || "";
          input.setAttribute("aria-label", "Название папки");
          panel.appendChild(input);
          var row = node("div", "lux-row lux-mt-2");
          var save = node("button", "lux-btn lux-btn--primary", "Сохранить");
          save.type = "button";
          var cancel = node("button", "lux-btn", "Отмена");
          cancel.type = "button";
          cancel.addEventListener("click", shut);
          save.addEventListener("click", function () {
            save.disabled = true;
            Svet.movePost(item.id, input.value.trim()).then(function () {
              shut();
              return refreshPage();
            }).then(function () {
              say("Папка обновлена.", "ok");
            }).catch(function (error) {
              save.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          row.appendChild(save);
          row.appendChild(cancel);
          panel.appendChild(row);
          closers.push(input);
          closers.push(cancel);
        }
      });
    });
    return button;
  }

  function editButton(item) {
    var button = node("button", "lux-btn lux-btn--small sv-post-edit", "Править");
    button.type = "button";
    button.setAttribute("aria-label", "Править подпись кадра");
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      SvetUI.dialog({
        label: "Правка кадра",
        build: function (panel, shut, closers) {
          panel.appendChild(node("h3", null, "Правка кадра"));
          panel.appendChild(node("p", "sv-quiet",
            "Меняется подпись, описание для скринридера и папка. "
            + "Сами кадры и разговор не трогаются."));
          var capLabel = node("label", "lux-label", "Подпись");
          capLabel.setAttribute("for", "sv-edit-caption");
          panel.appendChild(capLabel);
          var caption = document.createElement("textarea");
          caption.className = "lux-input";
          caption.id = "sv-edit-caption";
          caption.maxLength = 500;
          caption.rows = 4;
          caption.value = item.caption || "";
          panel.appendChild(caption);
          var altLabel = node("label", "lux-label lux-mt-2", "Описание кадра");
          altLabel.setAttribute("for", "sv-edit-alt");
          panel.appendChild(altLabel);
          var alt = node("input", "lux-input");
          alt.type = "text";
          alt.id = "sv-edit-alt";
          alt.maxLength = 150;
          alt.value = item.alt_text || "";
          alt.setAttribute("aria-label", "Описание кадра для скринридера");
          panel.appendChild(alt);
          panel.appendChild(node("p", "sv-quiet",
            "До 150 знаков, без ссылок и контактов. Пустое поле — «живой кадр автора»."));
          var albLabel = node("label", "lux-label lux-mt-2", "Папка");
          albLabel.setAttribute("for", "sv-edit-album");
          panel.appendChild(albLabel);
          var album = node("input", "lux-input");
          album.type = "text";
          album.id = "sv-edit-album";
          album.maxLength = 60;
          album.value = item.album || "";
          panel.appendChild(album);
          var row = node("div", "lux-row lux-mt-2");
          var save = node("button", "lux-btn lux-btn--primary", "Сохранить");
          save.type = "button";
          var cancel = node("button", "lux-btn", "Отмена");
          cancel.type = "button";
          cancel.addEventListener("click", shut);
          save.addEventListener("click", function () {
            save.disabled = true;
            Svet.editPost(item.id, {
              caption: caption.value.trim(),
              alt_text: alt.value.trim(),
              album: album.value.trim()
            }).then(function () {
              shut();
              return refreshPage();
            }).then(function () {
              say("Кадр обновлён.", "ok");
            }).catch(function (error) {
              save.disabled = false;
              say(Svet.hintText(error), "bad");
            });
          });
          row.appendChild(save);
          row.appendChild(cancel);
          panel.appendChild(row);
          closers.push(caption);
          closers.push(alt);
          closers.push(album);
          closers.push(cancel);
        }
      });
    });
    return button;
  }

  function coverButton(item) {
    var button = node("button", "lux-btn lux-btn--small sv-post-cover", "Обложка");
    button.type = "button";
    button.setAttribute("aria-label", "Выбрать обложку публикации");
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      var images = item.images || [];
      if (images.length < 2) return;
      SvetUI.dialog({
        label: "Обложка публикации",
        build: function (panel, shut, closers) {
          panel.appendChild(node("h3", null, "Обложка публикации"));
          panel.appendChild(node("p", "sv-quiet",
            "Выберите кадр для превью. Порядок просмотра карусели не изменится."));
          var list = node("div", "sv-cover-pick");
          images.forEach(function (img, index) {
            var choice = node("button", "sv-cover-choice", "");
            choice.type = "button";
            if (index === (item.cover_position || 0)) {
              choice.classList.add("is-active");
              choice.setAttribute("aria-current", "true");
            }
            var thumb = node("img");
            thumb.src = (img.kind === "video" ? (img.poster_url || img.image_url) : img.image_url) || "";
            thumb.alt = (img.kind === "video" ? "Видео " : "Кадр ") + (index + 1);
            thumb.loading = "lazy";
            choice.appendChild(thumb);
            if (img.kind === "video") choice.appendChild(node("span", "lux-badge sv-video-badge", "видео"));
            choice.appendChild(node("span", "sv-meta", String(index + 1)));
            choice.addEventListener("click", function () {
              choice.disabled = true;
              Svet.setCover(item.id, index).then(function () {
                shut();
                return refreshPage();
              }).then(function () {
                say("Обложка обновлена.", "ok");
              }).catch(function (error) {
                choice.disabled = false;
                say(Svet.hintText(error), "bad");
              });
            });
            list.appendChild(choice);
            closers.push(choice);
          });
          panel.appendChild(list);
          var row = node("div", "lux-row lux-mt-2");
          var cancel = node("button", "lux-btn", "Отмена");
          cancel.type = "button";
          cancel.addEventListener("click", shut);
          row.appendChild(cancel);
          panel.appendChild(row);
          closers.push(cancel);
        }
      });
    });
    return button;
  }

  // Закрепление: до трёх своих кадров идут первыми. Кнопку видит только хозяин
  // живой сетки — гостю и демо-режиму нечего закреплять.
  function pinButton(item) {
    var button = node("button", "lux-btn lux-btn--small sv-post-pin",
                      item.pinned ? "Открепить" : "Закрепить");
    button.type = "button";
    button.setAttribute("aria-label", item.pinned
      ? "Открепить кадр" : "Закрепить кадр в сетке профиля");
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      button.disabled = true;
      Svet.pinPost(item.id, !item.pinned).then(function () {
        say(item.pinned ? "Кадр откреплён — он снова в хронологии."
                        : "Кадр закреплён в сетке.", "ok");
        return refreshPage();
      }).catch(function (error) {
        button.disabled = false;
        say(Svet.hintText(error), "bad");
      });
    });
    return button;
  }

  // Правило комментариев на своём кадре (L4): «участники клуба» или «выключены».
  // Старые реплики при «выключены» остаются на месте и читаются — кнопка меняет
  // только запись новых. Гость и демо-режим кнопки не видят.
  function commentsModeButton(item) {
    var off = item.comments_mode === "off";
    var button = node("button", "lux-btn lux-btn--small sv-post-comments-mode",
                      off ? "Комментарии: выключены" : "Комментарии: участники клуба");
    button.type = "button";
    button.setAttribute("aria-label", off
      ? "Включить комментарии участников клуба"
      : "Выключить комментарии на кадре");
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      button.disabled = true;
      Svet.setCommentsMode(item.id, off ? "club" : "off").then(function (changed) {
        item.comments_mode = changed.comments_mode;
        return refreshPage();
      }).catch(function (error) {
        button.disabled = false;
        say(Svet.hintText(error), "bad");
      });
    });
    return button;
  }

  // Ручной порядок: две стрелки по месту в уже показанной сетке. Позицию
  // считаем по видимому списку, сервер сдвигает соседей, чтобы место не делилось.
  // `firstUnpinned` — граница закреплённых: через неё «Выше» не работает.
  function positionButtons(item, index, total, firstUnpinned) {
    var wrap = node("span", "sv-cell-order");
    if (index > 0 && index !== firstUnpinned) {
      var up = node("button", "lux-btn lux-btn--small sv-post-up", "Выше");
      up.type = "button";
      up.setAttribute("aria-label", "Поднять кадр в сетке");
      up.addEventListener("click", function (event) {
        event.stopPropagation();
        up.disabled = true;
        Svet.setPostPosition(item.id, index - 1).then(function () {
          return refreshPage();
        }).catch(function (error) {
          up.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      wrap.appendChild(up);
    }
    if (index < total - 1) {
      var down = node("button", "lux-btn lux-btn--small sv-post-down", "Ниже");
      down.type = "button";
      down.setAttribute("aria-label", "Опустить кадр в сетке");
      down.addEventListener("click", function (event) {
        event.stopPropagation();
        down.disabled = true;
        Svet.setPostPosition(item.id, index + 1).then(function () {
          return refreshPage();
        }).catch(function (error) {
          down.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      wrap.appendChild(down);
    }
    return wrap;
  }

  // Мозаика: кадр целиком в своих пропорциях. Папки фильтруют только вид,
  // а не саму стену; подписи дублировать не нужно, остаются alt и зум.
  function mosaic(page, own) {
    var box = document.getElementById("sv-mosaic");
    box.innerHTML = "";
    var posts = (page.posts || []).filter(function (item) {
      return !currentAlbum || (item.album || "") === currentAlbum;
    });
    posts.forEach(function (item) {
      var figure = node("figure", "sv-mosaic-cell");
      var cover = firstImage(item);
      var video = isVideoItem(item);
      var img = node("img");
      img.src = (video ? (cover.poster_url || cover.image_url) : (cover.image_url || item.image_url || item.image)) || "";
      img.alt = Svet.frameAlt(item);
      img.loading = "lazy";
      // Мозаика показывает кадр в его пропорциях: зум открывает авторский файл,
      // а не маленькую копию. Видео зумом не открывают — у него свой плеер.
      var full = cover.full || (item.image ? "/uploads/" + item.image : img.src);
      if (img.src && !video) img.setAttribute("data-zoom", full);
      figure.appendChild(img);
      if (video) {
        var vb = node("span", "sv-video-mark");
        vb.innerHTML = SvetUI.icon("play", 12);
        vb.appendChild(node("span", "lux-visually-hidden", "видео"));
        vb.title = "Видео";
        figure.appendChild(vb);
      }
      var mosaicCount = item.media_count || (item.images || []).length || 1;
      if (mosaicCount > 1) {
        var multiM = node("span", "sv-multi");
        multiM.innerHTML = SvetUI.icon("camera", 12);
        multiM.appendChild(document.createTextNode(String(mosaicCount)));
        multiM.setAttribute("aria-label", "Несколько кадров: " + mosaicCount);
        multiM.title = "Несколько кадров";
        figure.appendChild(multiM);
      }
      var cap = node("figcaption", "sv-cell-meta");
      if (item.likes_visible) {
        var heart = node("span", "sv-cell-ic");
        heart.innerHTML = SvetUI.icon("heart", 14);
        cap.appendChild(heart);
        cap.appendChild(node("span", null, String(item.likes || 0)));
      }
      var bubble = node("span", "sv-cell-ic");
      bubble.innerHTML = SvetUI.icon("bubble", 14);
      cap.appendChild(bubble);
      cap.appendChild(node("span", null, String(item.comments_count || 0)));
      if (item.edited_at) cap.appendChild(node("span", "sv-meta", " · изменено"));
      figure.appendChild(cap);
      if (own) {
        var actions = node("div", "sv-cell-actions");
        actions.appendChild(iconAction(editButton(item), "sliders", "Править"));
        if ((item.images || []).length > 1) {
          actions.appendChild(iconAction(coverButton(item), "image", "Обложка"));
        }
        actions.appendChild(iconAction(archiveButton(item, false), "archive", "В архив"));
        actions.appendChild(iconAction(moveButton(item), "folder", "Папка"));
        actions.appendChild(iconAction(dropButton(item, page), "x", "Убрать"));
        figure.appendChild(actions);
      }
      if (own && item.album) {
        var tag = node("span", "lux-badge sv-album-tag");
        tag.innerHTML = SvetUI.icon("folder", 12);
        tag.appendChild(node("span", "lux-visually-hidden", item.album));
        tag.title = item.album;
        figure.appendChild(tag);
      }
      box.appendChild(figure);
    });
    if (!posts.length && (page.posts || []).length) {
      box.appendChild(node("p", "sv-quiet", "В этой папке пока пусто."));
    }
    SvetUI.bindZoom(box);
  }

  function paintAlbums(page, own) {
    var box = document.getElementById("sv-albums");
    if (!box) return;
    box.innerHTML = "";
    var list = (own && page.albums) ? page.albums : [];
    var show = own && view === "mosaic" && (list.length || (page.posts || []).length);
    if (!show) { box.classList.add("is-hidden"); return; }
    function chip(label, value, count) {
      var text = count === undefined ? label : label + " · " + count;
      var btn = node("button", "sv-album-chip" + (currentAlbum === value ? " is-active" : ""), text);
      btn.type = "button";
      btn.setAttribute("aria-pressed", currentAlbum === value ? "true" : "false");
      btn.addEventListener("click", function () {
        currentAlbum = value;
        paintAlbums(page, own);
        mosaic(page, own);
      });
      box.appendChild(btn);
    }
    chip("Все", "", (page.posts || []).length);
    list.forEach(function (a) { chip(a.title, a.title, a.count); });
    box.classList.remove("is-hidden");
  }

  // Вид профиля: «Кадры» по умолчанию, «Мозаика» по выбору, «Архив» — только
  // владельцу (отдельный набор публикаций, не публичный профиль).
  var view = (location.hash === "#mosaic") ? "mosaic" : "grid";
  var archiveLoaded = false;

  function loadArchive() {
    if (!lastPage || !lastState || !lastState.me || lastState.me.handle !== lastPage.handle) return;
    Svet.userArchive(lastPage.handle).then(function (page) {
      archiveLoaded = true;
      grid(page, true, { archived: true });
    }).catch(function (error) {
      say(Svet.hintText(error), "bad");
    });
  }

  function visibleOrder() {
    var own = !!(lastState && lastState.me && lastPage && lastState.me.handle === lastPage.handle);
    return own ? ["grid", "mosaic", "archive"] : ["grid", "mosaic"];
  }

  function setView(next, push) {
    var own = !!(lastState && lastState.me && lastPage && lastState.me.handle === lastPage.handle);
    if (next === "archive" && !own) next = "grid";
    if (["grid", "mosaic", "archive"].indexOf(next) === -1) next = "grid";
    view = next;
    var tabs = { grid: document.getElementById("sv-tab-grid"),
                 mosaic: document.getElementById("sv-tab-mosaic"),
                 archive: document.getElementById("sv-tab-archive") };
    Object.keys(tabs).forEach(function (key) {
      var tab = tabs[key];
      if (!tab) return;
      var on = key === view;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
    });
    var wall = document.getElementById("sv-wall");
    var mosaicBox = document.getElementById("sv-mosaic");
    var albums = document.getElementById("sv-albums");
    var note = document.getElementById("sv-archive-note");
    if (wall) wall.classList.toggle("is-hidden", view === "mosaic");
    if (mosaicBox) mosaicBox.classList.toggle("is-hidden", view !== "mosaic");
    if (note) note.classList.toggle("is-hidden", view !== "archive");
    if (albums && view === "archive") albums.classList.add("is-hidden");
    if (view === "archive") {
      loadArchive();
    } else if (lastPage) {
      if (view === "grid") grid(lastPage, own);
      paintAlbums(lastPage, own);
    }
    if (push) {
      var hash = view === "mosaic" ? "#mosaic" : (view === "archive" ? "#archive" : "");
      history.replaceState(null, "", location.pathname + location.search + hash);
    }
  }

  function bindViewTabs() {
    var map = { "sv-tab-grid": "grid", "sv-tab-mosaic": "mosaic", "sv-tab-archive": "archive" };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("click", function () { setView(map[id], true); });
    });
    document.getElementById("sv-viewtabs").addEventListener("keydown", function (e) {
      var order = visibleOrder();
      var i = order.indexOf(view);
      var next = null;
      if (e.key === "ArrowRight") next = order[(i + 1) % order.length];
      else if (e.key === "ArrowLeft") next = order[(i - 1 + order.length) % order.length];
      else if (e.key === "Home") next = order[0];
      else if (e.key === "End") next = order[order.length - 1];
      if (!next) return;
      e.preventDefault();
      setView(next, true);
      var focusId = next === "grid" ? "sv-tab-grid" : (next === "mosaic" ? "sv-tab-mosaic" : "sv-tab-archive");
      document.getElementById(focusId).focus();
    });
    window.addEventListener("hashchange", function () {
      var next = location.hash === "#mosaic" ? "mosaic" : (location.hash === "#archive" ? "archive" : "grid");
      setView(next, false);
    });
  }

  function archiveButton(item, archivedView) {
    var label = archivedView ? "Вернуть" : "В архив";
    var button = node("button", "lux-btn lux-btn--small sv-post-archive", label);
    button.type = "button";
    button.setAttribute("aria-label", archivedView
      ? "Вернуть публикацию в профиль"
      : "Убрать публикацию в архив");
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      if (archivedView) {
        button.disabled = true;
        Svet.archivePost(item.id, false).then(function () {
          say("Публикация возвращена в профиль.", "ok");
          return refreshPage().then(function () { if (view === "archive") loadArchive(); });
        }).catch(function (error) {
          button.disabled = false;
          say(Svet.hintText(error), "bad");
        });
        return;
      }
      SvetUI.confirm({
        label: "Архив публикации",
        title: "Убрать публикацию в архив?",
        text: "Публикация исчезнет из профиля и ленты для других, но останется у тебя в архиве. " +
              "Это не удаление: вернуть можно в любой момент.",
        yes: "В архив",
        no: "Оставить",
        onYes: function () {
          button.disabled = true;
          return Svet.archivePost(item.id, true).then(function () {
            say("Публикация убрана в архив.", "ok");
            return refreshPage();
          }).catch(function (error) {
            button.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        },
        onFail: function (error) { button.disabled = false; say(Svet.hintText(error), "bad"); }
      });
    });
    return button;
  }

  // Кнопка «Убрать кадр» живёт на сетке автора: удалить своё — право, а не
  // одолжение площадки, и оно не зависит от согласий (docs/13 §8.6).
  function dropButton(item, page) {
    var button = node("button", "lux-btn lux-btn--small sv-cell-drop", "Убрать");
    button.type = "button";
    button.setAttribute("aria-label", "Убрать этот кадр: " + (item.caption || "без подписи"));
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      SvetUI.confirm({
        label: "Удаление кадра",
        title: "Убрать этот кадр?",
        text: "Вся публикация исчезнет из ленты, файлы перестанут быть доступны. Отменить " +
              "нельзя — придётся выкладывать заново.",
        yes: "Убрать",
        no: "Оставь",
        danger: true,
        onYes: function () {
          button.disabled = true;
          return Svet.dropPost(item.id).then(function () {
            say("Кадр убран.", "ok");
            return refreshPage();
          }).catch(function (error) {
            button.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        },
        onFail: function (error) { button.disabled = false; say(Svet.hintText(error), "bad"); }
      });
    });
    return button;
  }

  // Действия с кадром — иконки с полным именем в aria-label и подсказке:
  // ряд читается сразу, а длинные подписи не спорят с самим кадром.
  function iconAction(button, glyph, label) {
    if (!button || !window.SvetUI) return button;
    button.innerHTML = SvetUI.icon(glyph, 18);
    var caption = document.createElement("span");
    caption.className = "sv-action-label";
    caption.textContent = label;
    button.appendChild(caption);
    button.classList.add("sv-icon-action");
    button.title = button.getAttribute("aria-label") || "";
    return button;
  }

  // Живой человек — это слово поручителя, а не наличие одного кадра.
  // Поэтому в блоке два разных факта: «в клубе» (три кадра и согласия) и
  // «подтверждён человеком» (`verified_at`). Своему показываем путь, чужому —
  // факт без морали.
  function trustBlock(page, state) {
    var box = document.getElementById("sv-trust");
    var list = document.getElementById("sv-trust-list");
    var note = document.getElementById("sv-trust-note");
    if (!box || !list) return;
    var own = !!(state.me && state.me.handle === page.handle);
    var verified = !!page.verified;       // слово поручителя
    var frame = !!page["с_живым_кадром"]; // автор выложил кадр
    var inClub = !!page["в_клубе"];
    list.innerHTML = "";
    var trustTitle = document.getElementById("sv-trust-title");
    if (trustTitle && window.SvetUI && !trustTitle.querySelector("svg")) {
      var mark = document.createElement("span");
      mark.innerHTML = SvetUI.icon("check", 14);
      trustTitle.insertBefore(mark.firstChild, trustTitle.firstChild);
    }
    function row(title, done, hint, glyph) {
      var li = node("li", "sv-state");
      var label = node("b", "");
      if (glyph && window.SvetUI) label.innerHTML = SvetUI.icon(glyph, 12);
      label.appendChild(document.createTextNode(title));
      li.appendChild(label);
      var pill = node("span", "lux-badge sv-pill " + (done ? "is-on" : "is-off"));
      if (done) {
        pill.innerHTML = SvetUI.icon("check", 12);
        pill.appendChild(node("span", null, "да"));
      } else {
        pill.textContent = "пока нет";
      }
      li.appendChild(pill);
      if (hint) li.appendChild(node("span", "sv-quiet sv-state-hint", hint));
      list.appendChild(li);
      return done;
    }
    if (own) {
      var mine = (state.me && state.me.consents) || {};
      var consentsOk = !!(mine.pd && mine.photo && mine.age);
      var spreadOn = !!mine.spread;
      row("Согласия на месте", consentsOk,
        "Нужны трое: данные, фото и возраст — они в настройках.", "check");
      row("Живой кадр есть", frame, frame
        ? "Кадр выложен и виден людям — это твоя подпись «с живым кадром»."
        : "Выложи кадр на странице съёмки.", "camera");
      row("В клубе", inClub, inClub
        ? "Код и слово поручителя открыли клуб."
        : "Клуб откроется после кода и слова поручителя.", "users");
      row("Подтверждение поручителя", verified, verified
        ? "Поручитель видел твой кадр и сказал «это ты»."
        : "Подтвердит человек, который дал тебе код, после живого кадра.", "check");
      row("Профиль виден людям", spreadOn,
        "«Распространение» в настройках: без него кадры недоступны другим людям.", "eye");
      if (note) note.textContent = verified
        ? (inClub
          ? "Ты в клубе: поручитель подтвердил, что это ты."
          : "Поручитель подтвердил, что это ты. Клуб пока не открыт — код и слово откроют его.")
        : (inClub
          ? "Ты в клубе, но подтверждения поручителя нет."
          : "Путь в клуб: живой кадр и слово поручителя.");
    } else {
      row("С живым кадром", frame, frame
        ? "Автор выложил живой кадр."
        : "Кадра пока нет.", "camera");
      row("Подтверждён человеком", verified, verified
        ? "Поручитель видел кадр и сказал «это он»."
        : "Слова поручителя пока нет.", "check");
      if (note) note.textContent = verified
        ? "Живой человек: за него поручился человек внутри."
        : (frame
          ? "С живым кадром: слова поручителя пока нет."
          : "Пока без кадров — загляни позже.");
    }
    box.classList.remove("is-hidden");
  }

  function ownActions(state) {
    var actions = document.getElementById("sv-actions");
    // Съёмка живёт на своей странице: кнопка ведёт туда, а не в ленту, где
    // формы больше нет.
    var go = node("a", "lux-btn lux-btn--primary", "Выложить кадр");
    go.href = "compose.html";

    var letters = node("a", "lux-btn");
    letters.href = "dm.html";
    letters.innerHTML = SvetUI.icon("mail", 20);
    letters.setAttribute("aria-label", "Письма");
    letters.title = "Переписка закрытого клуба: нити из приглашений и сделок.";

    var settings = node("a", "lux-btn");
    settings.href = "settings.html";
    settings.innerHTML = SvetUI.icon("sliders", 20);
    settings.setAttribute("aria-label", "Настройки");
    settings.title = "Режимы, ростер, согласия, аккаунт.";

    actions.appendChild(go);
    actions.appendChild(letters);
    actions.appendChild(settings);
    actions.appendChild(shareButton(state.me.handle));
  }

  function reportProfile(page) {
    var reasons = [
      ["это не живой человек", "профиль или кадры выглядят сгенерированными"],
      ["выдаёт себя за другого", "чужое имя, фото или биография"],
      ["оскорбления в профиле", "текст или кадры переходят на личности"],
      ["другое", "объясни в заметке"]
    ];
    SvetUI.dialog({
      label: "Жалоба на профиль @" + page.handle,
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "Что не так с профилем"));
        panel.appendChild(node("p", "sv-quiet",
          "Разбирает человек из агентства, не алгоритм. Жалоба не удаляет " +
          "аккаунт автоматически: модератор проверит и объяснит решение."));
        var select = node("select", "lux-select");
        select.setAttribute("aria-label", "Причина жалобы на профиль");
        reasons.forEach(function (pair) {
          var option = node("option", null, pair[0]);
          option.value = pair[0];
          option.title = pair[1];
          select.appendChild(option);
        });
        panel.appendChild(select);
        var note = node("input", "lux-input");
        note.type = "text";
        note.maxLength = 300;
        note.placeholder = "Коротко, если нужно";
        note.setAttribute("aria-label", "Заметка к жалобе");
        panel.appendChild(note);
        var alert = node("p", "sv-quiet");
        alert.setAttribute("role", "alert");
        alert.setAttribute("aria-live", "assertive");
        panel.appendChild(alert);
        var row = node("div", "lux-row lux-mt-2");
        var send = node("button", "lux-btn lux-btn--primary", "Отправить жалобу");
        send.type = "button";
        var cancel = node("button", "lux-btn", "Отмена");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        send.addEventListener("click", function () {
          send.disabled = true;
          Svet.reportUser(page.handle, select.value, note.value.trim())
            .then(function () {
              shut();
              say("Жалоба ушла модератору. Разбор увидишь в уведомлениях.", "ok");
            }).catch(function (error) {
              send.disabled = false;
              alert.textContent = Svet.hintText(error);
            });
        });
        row.appendChild(send);
        row.appendChild(cancel);
        panel.appendChild(row);
        closers.push(note);
        closers.push(cancel);
      }
    });
  }

  function otherActions(page, state) {
    var actions = document.getElementById("sv-actions");
    var follow = node("button", "lux-btn lux-btn--primary",
                      page.following ? "Ты подписан" : "Подписаться");
    follow.type = "button";
    follow.setAttribute("aria-pressed", page.following ? "true" : "false");
    follow.addEventListener("click", function () {
      if (!state.me) return say("Сначала войди — тогда подписка будет настоящей.", "bad");
      follow.disabled = true;
      Svet.toggleFollow(page.handle).then(function (answer) {
        follow.disabled = false;
        follow.textContent = answer.following ? "Ты подписан" : "Подписаться";
        follow.setAttribute("aria-pressed", answer.following ? "true" : "false");
        page.following = answer.following;
        if (answer.stats) counts(answer.stats);
      }).catch(function (error) {
        follow.disabled = false;
        say(Svet.hintText(error), "bad");
      });
    });
    actions.appendChild(follow);
    actions.appendChild(shareButton(page.handle));
    if (state.me) {
      var flag = node("button", "lux-btn", "Пожаловаться");
      flag.type = "button";
      flag.setAttribute("aria-label", "Пожаловаться на профиль @" + page.handle);
      flag.addEventListener("click", function () { reportProfile(page); });
      actions.appendChild(flag);
      var muteBtn = node("button", "lux-btn",
                         page.muted ? "Вернуть в ленту" : "Заглушить");
      muteBtn.type = "button";
      muteBtn.setAttribute("aria-pressed", page.muted ? "true" : "false");
      muteBtn.setAttribute("aria-label",
        (page.muted ? "Снять заглушение с профиля @" : "Заглушить профиль @")
        + page.handle + ": кадры и истории не будут в твоей ленте");
      muteBtn.addEventListener("click", function () {
        muteBtn.disabled = true;
        Svet.mute(page.handle, !page.muted).then(function (answer) {
          muteBtn.disabled = false;
          page.muted = !!answer.muted;
          muteBtn.textContent = page.muted ? "Вернуть в ленту" : "Заглушить";
          muteBtn.setAttribute("aria-pressed", page.muted ? "true" : "false");
          say(page.muted
            ? "Заглушён: его кадры и истории ушли из твоей ленты. Он не узнает."
            : "Снова в твоей ленте.", "ok");
        }).catch(function (error) {
          muteBtn.disabled = false;
          say(Svet.hintText(error), "bad");
        });
      });
      actions.appendChild(muteBtn);
    }
    // Рукопожатия — дистанция доверия, а не подписки: показываем только своим,
    // гость граф не видит (маршрут закрыт для невошедших).
    if (state.me && state.me.handle !== page.handle) {
      var line = document.getElementById("sv-handshakes");
      Svet.handshakes(page.handle).then(function (answer) {
        var trail = answer && answer["рукопожатия"];
        if (!trail || !trail.length) return;
        line.textContent = "Рукопожатия: " +
          trail.map(function (h, i) { return i === 0 ? "ты" : "@" + h; }).join(" → ");
        line.classList.remove("is-hidden");
      }).catch(function () { /* нет пути — молча */ });
    }
  }

  // Сохранённое — не галочка для статистики: это то, к чему человек возвращается,
  // чтобы снять похожее. Видит только свой хозяин: чужие закладки и подборки
  // не открываются никому, даже гаранту (docs/23 §2).
  var savedCollectionId = "";
  var savedCollectionsCache = [];
  var savedAllCache = [];

  function paintSavedGrid(items, mode) {
    var cells = document.getElementById("sv-saved-grid");
    var empty = document.getElementById("sv-saved-empty");
    if (!cells) return;
    cells.innerHTML = "";
    (items || []).forEach(function (item) {
      var wrap = node("figure", "sv-cell sv-saved-cell");
      var link = node("a", "sv-cell-link");
      link.href = "stream.html#post-" + item.id;
      var cover = firstImage(item);
      var video = isVideoItem(item);
      var img = node("img");
      img.src = (video ? (cover.poster_url || cover.image_url) : (cover.image_url || item.image_url || item.image)) || "";
      img.alt = Svet.frameAlt(item);
      img.loading = "lazy";
      link.appendChild(img);
      if (video) link.appendChild(node("span", "sv-video-mark", "видео"));
      wrap.appendChild(link);
      if (mode === "all") {
        var add = node("button", "lux-btn lux-btn--small sv-cell-action", "В подборку");
        add.type = "button";
        add.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          pickCollectionForSave(item.id);
        });
        wrap.appendChild(add);
      } else if (mode === "collection" && savedCollectionId) {
        var rm = node("button", "lux-btn lux-btn--small sv-cell-action", "Убрать");
        rm.type = "button";
        rm.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          rm.disabled = true;
          Svet.removeFromSaveCollection(savedCollectionId, item.id).then(function () {
            return loadSavedSection();
          }).catch(function (error) {
            rm.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        wrap.appendChild(rm);
      }
      cells.appendChild(wrap);
    });
    if (empty) {
      if (!items || !items.length) {
        empty.textContent = mode === "collection"
          ? "В этой подборке пока пусто."
          : "Сохраняй кадры звёздочкой — они появятся здесь.";
        empty.classList.remove("is-hidden");
      } else {
        empty.classList.add("is-hidden");
      }
    }
  }

  function pickCollectionForSave(postId) {
    Svet.saveCollections().then(function (answer) {
      var cols = (answer && answer.items) || [];
      SvetUI.dialog({
        label: "Подборка",
        build: function (panel, shut, closers) {
          panel.appendChild(node("h3", null, "Добавить в подборку"));
          if (!cols.length) {
            panel.appendChild(node("p", "sv-quiet",
              "Подборок пока нет. Создай первую — и разложишь закладки по темам."));
          } else {
            cols.forEach(function (col) {
              var btn = node("button", "lux-btn", col.title + " · " + (col.count || 0));
              btn.type = "button";
              btn.addEventListener("click", function () {
                btn.disabled = true;
                Svet.addToSaveCollection(col.id, postId).then(function () {
                  shut();
                  say("Кадр добавлен в подборку.", "ok");
                  return loadSavedSection();
                }).catch(function (error) {
                  btn.disabled = false;
                  say(Svet.hintText(error), "bad");
                });
              });
              panel.appendChild(btn);
              closers.push(btn);
            });
          }
          var row = node("div", "lux-row lux-mt-2");
          var make = node("button", "lux-btn lux-btn--primary", "Новая подборка");
          make.type = "button";
          make.addEventListener("click", function () {
            shut();
            createSavedCollectionDialog(postId);
          });
          var cancel = node("button", "lux-btn", "Закрыть");
          cancel.type = "button";
          cancel.addEventListener("click", shut);
          row.appendChild(make);
          row.appendChild(cancel);
          panel.appendChild(row);
          closers.push(cancel);
        }
      });
    }).catch(function (error) { say(Svet.hintText(error), "bad"); });
  }

  function createSavedCollectionDialog(postIdToAdd) {
    SvetUI.dialog({
      label: "Новая подборка",
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "Новая подборка"));
        panel.appendChild(node("p", "sv-quiet", "Личная подборка видна только тебе."));
        var input = node("input", "lux-input");
        input.type = "text";
        input.maxLength = 60;
        input.placeholder = "Название, например «референсы»";
        input.setAttribute("aria-label", "Название подборки");
        panel.appendChild(input);
        var row = node("div", "lux-row lux-mt-2");
        var create = node("button", "lux-btn lux-btn--primary", "Создать");
        create.type = "button";
        var cancel = node("button", "lux-btn", "Отмена");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        create.addEventListener("click", function () {
          create.disabled = true;
          Svet.createSaveCollection(input.value.trim()).then(function (col) {
            if (postIdToAdd && col && col.id) {
              return Svet.addToSaveCollection(col.id, postIdToAdd).then(function () { return col; });
            }
            return col;
          }).then(function () {
            shut();
            say("Подборка создана.", "ok");
            return loadSavedSection();
          }).catch(function (error) {
            create.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        row.appendChild(create);
        row.appendChild(cancel);
        panel.appendChild(row);
        closers.push(input);
        closers.push(cancel);
      }
    });
  }

  function renameSavedCollectionDialog(col) {
    SvetUI.dialog({
      label: "Переименовать подборку",
      build: function (panel, shut, closers) {
        panel.appendChild(node("h3", null, "Переименовать подборку"));
        var input = node("input", "lux-input");
        input.type = "text";
        input.maxLength = 60;
        input.value = col.title || "";
        input.setAttribute("aria-label", "Название подборки");
        panel.appendChild(input);
        var row = node("div", "lux-row lux-mt-2");
        var save = node("button", "lux-btn lux-btn--primary", "Сохранить");
        save.type = "button";
        var cancel = node("button", "lux-btn", "Отмена");
        cancel.type = "button";
        cancel.addEventListener("click", shut);
        save.addEventListener("click", function () {
          save.disabled = true;
          Svet.renameSaveCollection(col.id, input.value.trim()).then(function () {
            shut();
            say("Подборка переименована.", "ok");
            return loadSavedSection();
          }).catch(function (error) {
            save.disabled = false;
            say(Svet.hintText(error), "bad");
          });
        });
        row.appendChild(save);
        row.appendChild(cancel);
        panel.appendChild(row);
        closers.push(input);
        closers.push(cancel);
      }
    });
  }

  function deleteSavedCollectionDialog(col) {
    SvetUI.confirm({
      label: "Удаление подборки",
      title: "Удалить подборку «" + (col.title || "") + "»?",
      text: "Подборка исчезнет, но сами закладки останутся в «Сохранённом».",
      yes: "Удалить",
      no: "Оставить",
      danger: true,
      onYes: function () {
        return Svet.deleteSaveCollection(col.id).then(function () {
          if (String(savedCollectionId) === String(col.id)) savedCollectionId = "";
          say("Подборка удалена.", "ok");
          return loadSavedSection();
        });
      },
      onFail: function (error) { say(Svet.hintText(error), "bad"); }
    });
  }

  function renderSavedCollections() {
    var bar = document.getElementById("sv-saved-collections");
    var actions = document.getElementById("sv-saved-collection-actions");
    if (!bar || !actions) return;
    bar.innerHTML = "";
    actions.innerHTML = "";
    function chip(label, id, count) {
      var text = count === undefined ? label : label + " · " + count;
      var btn = node("button", "sv-album-chip" + (String(savedCollectionId) === String(id) ? " is-active" : ""), text);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(savedCollectionId) === String(id) ? "true" : "false");
      btn.addEventListener("click", function () {
        savedCollectionId = id;
        loadSavedSection();
      });
      bar.appendChild(btn);
    }
    chip("Все", "", savedAllCache.length);
    savedCollectionsCache.forEach(function (col) { chip(col.title, col.id, col.count); });
    var add = node("button", "lux-btn lux-btn--small", "Новая подборка");
    add.type = "button";
    add.addEventListener("click", function () { createSavedCollectionDialog(""); });
    bar.appendChild(add);

    if (savedCollectionId) {
      var current = null;
      savedCollectionsCache.forEach(function (c) { if (String(c.id) === String(savedCollectionId)) current = c; });
      if (current) {
        var rename = node("button", "lux-btn lux-btn--small", "Переименовать");
        rename.type = "button";
        rename.addEventListener("click", function () { renameSavedCollectionDialog(current); });
        var del = node("button", "lux-btn lux-btn--small", "Удалить подборку");
        del.type = "button";
        del.addEventListener("click", function () { deleteSavedCollectionDialog(current); });
        actions.appendChild(rename);
        actions.appendChild(del);
      }
    }
  }

  function loadSavedSection() {
    var box = document.getElementById("sv-saved");
    var controls = document.getElementById("sv-saved-controls");
    if (!box) return Promise.resolve(null);
    return Promise.all([Svet.mySaves(), Svet.saveCollections()]).then(function (res) {
      savedAllCache = (res[0] && res[0].items) || [];
      savedCollectionsCache = (res[1] && res[1].items) || [];
      if (savedCollectionId) {
        var exists = savedCollectionsCache.some(function (c) { return String(c.id) === String(savedCollectionId); });
        if (!exists) savedCollectionId = "";
      }
      box.classList.remove("is-hidden");
      if (controls) controls.classList.remove("is-hidden");
      renderSavedCollections();
      if (savedCollectionId) {
        return Svet.saveCollection(savedCollectionId).then(function (detail) {
          paintSavedGrid((detail && detail.items) || [], "collection");
        });
      }
      paintSavedGrid(savedAllCache, "all");
      return null;
    }).catch(function () {
      box.classList.add("is-hidden");
      return null;
    });
  }

  function saved(state, own) {
    var box = document.getElementById("sv-saved");
    if (!box) return;
    if (!own) {
      box.classList.add("is-hidden");
      return;
    }
    savedCollectionId = "";
    loadSavedSection();
  }

  // Интересы стоят под ролью и подписью, но не являются витриной: гость не
  // видит блок ни на странице, ни в демо-режиме. Свои интересы читаются с
  // адреса «мои» и не зависят от распространения, чужие — с адреса человека,
  // который закрыт для гостя, теней и отозвавшего согласие.
  function interestsBlock(page, state) {
    var box = document.getElementById("sv-interests");
    if (!box) return Promise.resolve(null);
    box.classList.add("is-hidden");
    box.textContent = "";
    if (!state.me || Svet.state.mode !== "живой") return Promise.resolve(null);
    var own = state.me.handle === page.handle;
    var call = own ? Svet.myInterests() : Svet.userInterests(page.handle);
    return call.then(function (answer) {
      var names = ((answer && answer.items) || []).map(function (item) {
        return typeof item === "string" ? item : item.name;
      }).filter(Boolean);
      if (!names.length) return null;
      box.textContent = "Интересы: " + names.join(", ");
      box.classList.remove("is-hidden");
      return null;
    }).catch(function () {
      // Отказ сервера оставляет блок скрытым: чужие интересы не утечка.
      return null;
    });
  }

  function paint(page, state) {
    lastPage = page;
    lastState = state;
    archiveLoaded = false;
    document.title = page.display_name + " — Свет";
    document.getElementById("sv-name").textContent = page.display_name;
    var meta = document.getElementById("sv-meta");
    meta.textContent = "@" + page.handle;
    if (window.SvetUI) {
      var status = SvetUI.statusMark(page);
      if (status) {
        meta.appendChild(document.createTextNode(" "));
        meta.appendChild(status);
      }
    }
    // Роль — подпись рядом с биографией, а не часть ника: она отвечает на
    // «кто ты», тогда как текст ниже — на «что ты». Обе строки из одного
    // ответа ядра, новые данные здесь не собираются.
    var role = document.getElementById("sv-role");
    if (role) {
      role.textContent = ROLES[page.role] || page.role || "";
      role.classList.toggle("is-hidden", !page.role);
    }
    document.getElementById("sv-ava").textContent = page.display_name.charAt(0).toUpperCase();
    if (window.SvetUI) {
      SvetUI.paintAvatar(document.getElementById("sv-ava"), page.display_name,
                         page.avatar_url);
    }
    // Свет карточки профиля — по первому кадру стены (копии, которую
    // интерфейс уже отдаёт), аватару — только запасному адресу.
    var headCard = document.querySelector(".sv-profile-head");
    if (headCard && Svet.tintFrom && Svet.tintApply) {
      var tintUrl = page.avatar_url || "";
      var firstPost = (page.posts || [])[0];
      if (firstPost) {
        var firstCover = firstImage(firstPost);
        tintUrl = (isVideoItem(firstPost)
          ? (firstCover.poster_url || firstCover.image_url)
          : firstCover.image_url) || tintUrl;
      }
      Svet.tintFrom(tintUrl, function (tint) { Svet.tintApply(headCard, tint); });
    }
    var bio = document.getElementById("sv-bio");
    bio.textContent = page.bio || "";
    bio.classList.toggle("is-hidden", !page.bio);
    interestsBlock(page, state);
    counts(page.stats);
    trustBlock(page, state);
    SvetState = state;
    var own = !!(state.me && state.me.handle === page.handle);
    var archiveTab = document.getElementById("sv-tab-archive");
    if (archiveTab) archiveTab.classList.toggle("is-hidden", !own);
    if (!own && view === "archive") view = "grid";
    grid(page, own);
    mosaic(page, own);
    paintAlbums(page, own);
    setView(view, false);
    saved(state, own);
    var actions = document.getElementById("sv-actions");
    actions.innerHTML = "";
    if (state.me && state.me.handle === page.handle) ownActions(state);
    else otherActions(page, state);
  }

  bindViewTabs();
  if (location.hash === "#archive") view = "archive";
  else if (location.hash === "#mosaic") view = "mosaic";
  setView(view, false);

  Svet.boot().then(function (state) {
    var badge = document.getElementById("sv-mode");
    badge.textContent = state.mode === "живой" ? "живые данные" : "демо: сервера нет";
    var handle = (requested || state.me && state.me.handle || "").trim();
    if (!handle) {
      var noHandleGrid = document.getElementById("sv-grid");
      if (noHandleGrid) noHandleGrid.innerHTML = "";
      document.getElementById("sv-name").textContent = "Сначала войди";
      document.getElementById("sv-meta").textContent =
        "Профиль открывается по нику: profile.html?k=anja";
      var link = node("a", "lux-btn lux-btn--primary", "Войти");
      link.href = "login.html";
      document.getElementById("sv-actions").appendChild(link);
      return;
    }
    return Svet.user(handle).then(function (page) {
      paint(page, state);
    }).catch(function (error) {
      var missingGrid = document.getElementById("sv-grid");
      if (missingGrid) missingGrid.innerHTML = "";
      document.getElementById("sv-name").textContent = "Такого профиля нет";
      say(error.message || "Ника нет, или человек удалил аккаунт.", "bad");
    });
  });
})();
