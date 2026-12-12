// Свет — витрина агентств: публичный список без имён моделей.
// Источник — `GET /agents` (слепой по построению: ник, имя, ниша, рейтинг
// и счётчик подтверждений; ни имён моделей, ни их идентификаторов).
// Состояния честные и разные: «агентств нет» и «витрина не отвечает».
(function () {
  "use strict";

  var grid = document.getElementById("ag-grid");
  var note = document.getElementById("ag-note");
  if (!grid) return;

  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function say(text) {
    if (!note) return;
    note.textContent = text;
    note.hidden = false;
  }

  function ratingText(item) {
    var rating = Number(item.rating);
    var reviews = Number(item.reviews) || 0;
    if (!isFinite(rating) || rating <= 0) return "рейтинг появится после первых отзывов";
    return "рейтинг " + rating.toFixed(1) + " по " + reviews + " " +
      Svet.plural(reviews, "отзыву", "отзывам", "отзывам");
  }

  function card(item) {
    var box = node("article", "pf-card");
    var body = node("div", "pf-card-body");
    body.appendChild(node("h3", null, item.display_name || "@" + item.handle));
    var sub = "@" + item.handle + (item.niche ? " · " +
      (window.SvetUI ? SvetUI.niche(item.niche) : item.niche) : "");
    body.appendChild(node("p", null, sub));
    var stats = node("div", "pf-stats");
    var models = Number(item.models) || 0;
    stats.appendChild(node("span", null, models + " " +
      Svet.plural(models, "подтверждение", "подтверждения", "подтверждений")));
    var rate = node("span", null, ratingText(item));
    stats.appendChild(rate);
    body.appendChild(stats);
    var go = node("a", "lux-btn lux-btn--small lux-btn--primary", "Открыть профиль");
    go.href = "profile.html?k=" + encodeURIComponent(item.handle);
    body.appendChild(go);
    box.appendChild(body);
    return box;
  }

  Svet.boot().then(function (state) {
    grid.innerHTML = "";
    if (state.mode !== "живой") {
      say("Витрина не отвечает: сервер не запущен или связь пропала. " +
          "Агентства никуда не делись — загляни позже.");
      return;
    }
    return Svet.agents().then(function (data) {
      var items = (data && data.items) || [];
      if (!items.length) {
        say("Агентств пока нет: витрина наполнится, когда агентства включат " +
            "режим и получат первые подтверждения от моделей.");
        return;
      }
      items.forEach(function (item) { grid.appendChild(card(item)); });
    }).catch(function () {
      say("Витрина не отвечает: сервер не запущен или связь пропала. " +
          "Агентства никуда не делись — загляни позже.");
    });
  });
})();
