// Страница для моделей: код из адреса уходит в форму вместе со статусом.
// Без кода регистрация недоступна — кнопка просто ведёт к обычной форме входа.
(function () {
  "use strict";
  var CODE = /^[A-Za-z0-9-]{8,32}$/;
  var enter = document.getElementById("sv-model-enter");
  var label = document.getElementById("sv-model-code");
  if (!enter || !label) return;
  var found = /[?&]invite=([^&]*)/.exec(window.location.search);
  var code = "";
  if (found) {
    try {
      code = decodeURIComponent(found[1]).trim().toUpperCase();
    } catch (e) {
      code = "";
    }
  }
  if (CODE.test(code)) {
    enter.href = "login.html?invite=" + encodeURIComponent(code) + "&role=model";
    label.textContent = "Код приглашения уже в адресе — он подставится при входе.";
  } else {
    label.textContent = "Открой страницу по ссылке из приглашения: без кода регистрация закрыта.";
  }
})();
