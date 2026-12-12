// Свой код приглашения в настройках: печать без сети и без внешних сервисов.
(function () {
  "use strict";
  var box = document.getElementById("sv-my-code");
  var svg = document.getElementById("sv-my-code-svg");
  var note = document.getElementById("sv-my-code-note");
  var print = document.getElementById("sv-my-code-print");
  if (!box || !svg || !note || !print) return;

  function draw(code) {
    var url = window.location.origin + "/models.html?invite=" +
              encodeURIComponent(code);
    var qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    svg.innerHTML = qr.createSvgTag(4, 2);
    note.textContent = url;
  }

  function load() {
    return Svet.boot().then(function () {
      if (!Svet.state.me) return null;
      return Svet.myInviteCodes();
    }).then(function (data) {
      if (!data) return;
      box.classList.remove("is-hidden");
      var codes = data.codes || [];
      var free = codes.filter(function (c) { return !c.used; })[0];
      if (!free) {
        note.textContent = "Свободного кода нет — выдай код в блоке «Мои приглашения».";
        print.disabled = true;
        return;
      }
      draw(free.code || free);
    }).catch(function () {
      // Вошедший человек ошибку обязан видеть: секция стартовала скрытой, и
      // текст внутри скрытой карточки читается как «ошибки нет».
      box.classList.remove("is-hidden");
      print.disabled = true;
      note.textContent = "Код пока недоступен — попробуй чуть позже.";
    });
  }

  print.addEventListener("click", function () { window.print(); });
  load();
})();

// QR своего профиля: ссылка на страницу человека, а не код приглашения.
// Ведёт на тот же адрес, что открывает профиль из ленты (`profile.html?k=`).
// Ник берётся из ответа загрузки клиента: второй запрос мимо неё ловил ту же
// гонку старта, что уже закрыта у блока кода выше, а ошибка без открытия
// карточки читалась как «ошибки нет».
(function () {
  "use strict";
  var box = document.getElementById("sv-my-profile-qr");
  var svg = document.getElementById("sv-my-profile-svg");
  var note = document.getElementById("sv-my-profile-note");
  if (!box || !svg || !note) return;
  Svet.boot().then(function () {
    var me = Svet.state.me;
    var handle = me && me.handle;
    if (!handle) return;
    box.classList.remove("is-hidden");
    var url = window.location.origin + "/profile.html?k=" +
      encodeURIComponent(handle);
    var qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    svg.innerHTML = qr.createSvgTag(4, 2);
    note.textContent = url;
  }).catch(function () {
    box.classList.remove("is-hidden");
    note.textContent = "Адрес профиля пока недоступен.";
  });
})();
