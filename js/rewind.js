// Свет — воспоминания «год назад». Отдельный файл по политике CSP: инлайн-
// скриптов на страницах ядра нет. Показываем только свои кадры с настоящей датой.
(function () {
  "use strict";

  var grid = document.getElementById("sv-rewind-grid");
  var empty = document.getElementById("sv-empty");
  var notice = document.getElementById("sv-notice");
  if (!grid) return;

  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  Svet.boot().then(function (state) {
    if (state.mode !== "живой") {
      notice.textContent = "Воспоминания появятся, когда площадка заработает.";
      notice.classList.remove("is-hidden");
      return;
    }
    return Svet.rewind().then(function (data) {
      var items = (data && data.items) || [];
      empty.classList.toggle("is-hidden", items.length > 0);
      items.forEach(function (item) {
        var figure = node("figure", "sv-rewind-item");
        var img = node("img", "sv-rewind-img");
        img.src = item.image_url || ("/uploads/" + item.image);
        img.alt = item.caption || "Твой кадр годичной давности";
        img.loading = "lazy";
        figure.appendChild(img);
        figure.appendChild(node("figcaption", "sv-quiet", item.caption || ""));
        grid.appendChild(figure);
      });
    });
  }).catch(function (e) {
    notice.textContent = Svet.hintText(e);
    notice.classList.remove("is-hidden");
  });
})();
