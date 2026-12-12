// Свет — вход и регистрация. Подсказки ошибок привязаны к полю, режим переключается
// кнопками с aria-pressed (не табам: форма одна).
(function () {
  "use strict";

  var DOCS = ["oferta", "pd", "photo", "spread", "msgs", "age"];
  var mode = "in";
  var inBtn = document.getElementById("sv-in");
  var upBtn = document.getElementById("sv-up");
  var notice = document.getElementById("sv-notice");
  var submit = document.getElementById("sv-submit");
  var handle = document.getElementById("sv-handle");
  var password = document.getElementById("sv-password");
  var reveal = document.getElementById("sv-reveal");
  // Второй шаг входа (9.178): связка живёт пять минут, пароль уже принят.
  var totpChallenge = "";
  var totpField = document.getElementById("sv-field-totp");
  var totpCode = document.getElementById("sv-totp-code");
  var parts = {
    name: document.getElementById("sv-field-name"),
    role: document.getElementById("sv-field-role"),
    invite: document.getElementById("sv-field-invite"),
    checks: document.getElementById("sv-checks")
  };

  function say(text, focus) {
    notice.textContent = text;
    notice.classList.remove("is-hidden", "is-bad");
    notice.classList.add("is-bad");
    if (focus) focus.focus();
  }

  function setMode(next) {
    mode = next;
    inBtn.setAttribute("aria-pressed", next === "in" ? "true" : "false");
    upBtn.setAttribute("aria-pressed", next === "up" ? "true" : "false");
    Object.keys(parts).forEach(function (key) {
      parts[key].classList.toggle("is-hidden", next !== "up");
    });
    submit.textContent = next === "up" ? "Создать аккаунт" : "Войти";
    password.setAttribute("autocomplete", next === "up" ? "new-password" : "current-password");
    notice.classList.add("is-hidden");
  }

  inBtn.addEventListener("click", function () { setMode("in"); });
  upBtn.addEventListener("click", function () { setMode("up"); });

  reveal.addEventListener("click", function () {
    var shown = password.type === "text";
    password.type = shown ? "password" : "text";
    reveal.setAttribute("aria-pressed", shown ? "false" : "true");
    reveal.setAttribute("aria-label", shown ? "Показать пароль" : "Скрыть пароль");
    reveal.innerHTML = SvetUI.icon(shown ? "eye" : "eyeOff", 20);
  });

  // Куда ведёт вход. Новичок, который только что погасил код, уходит не в ленту,
  // а на экран съёмки: между «зарегистрировался» и «есть кадр» сегодня стоит
  // разрыв, и семеро суток на три кадра в этом разрыве никто не живёт
  // (`docs/33` §4). Обычный вход остаётся в ленте — к вернувшемуся человеку
  // требование «первый кадр сейчас» не относится.
  function landing(next) {
    return next === "up" ? "compose.html" : "stream.html";
  }

  document.getElementById("sv-form").addEventListener("submit", function (event) {
    event.preventDefault();
    if (totpChallenge) {
      var code = totpCode.value.trim();
      if (!code) return say("Впиши код из приложения или резервный код.", totpCode);
      submit.disabled = true;
      Svet.loginTotp(totpChallenge, code).then(function () {
        window.location.href = landing(mode);
      }).catch(function (error) {
        submit.disabled = false;
        if (error.status === 401) {
          totpChallenge = "";
          totpField.classList.add("is-hidden");
        }
        say(Svet.hintText(error), totpCode);
      });
      return;
    }
    if (!handle.value.trim()) return say("Нужно написать ник.", handle);
    if (password.value.length < 8) return say("Пароль короче 8 знаков.", password);

    var given = null;
    if (mode === "up") {
      given = {};
      var missing = [];
      DOCS.forEach(function (doc) {
        var box = document.querySelector('[name="' + doc + '"]');
        given[doc] = box.checked;
        if (!box.checked) missing.push(box);
      });
      if (missing.length) {
        return say("Нужны все шесть согласий — они отдельные. Отмечено " +
                   (DOCS.length - missing.length) + " из 6. Не отмечено: " +
                   missing.length + ".", missing[0]);
      }
    }

    submit.disabled = true;
    submit.setAttribute("aria-busy", "true");
    var inviteInput = document.getElementById("sv-invite");
    var work = mode === "in"
      ? Svet.login(handle.value.trim(), password.value)
      : Svet.signup({
          handle: handle.value.trim(),
          display_name: document.getElementById("sv-name").value.trim() ||
            handle.value.trim(),
          role: document.getElementById("sv-role").value,
          password: password.value,
          consents: given,
          invite: inviteInput.value.trim()
        });

    work.then(function (answer) {
      if (answer && answer.need_totp) {
        totpChallenge = answer.challenge || "";
        submit.disabled = false;
        submit.removeAttribute("aria-busy");
        totpField.classList.remove("is-hidden");
        say("Пароль верен. Теперь впиши код из приложения.", totpCode);
        return;
      }
      window.location.href = landing(mode);
    }).catch(function (error) {
      submit.disabled = false;
      submit.removeAttribute("aria-busy");
      var text = Svet.hintText(error);
      if (error.status === 400 && /ник|пароль/.test(text)) {
        return say(text, /пароль/.test(text) ? password : handle);
      }
      say(text);
    });
  });

  // Ссылка-приглашение: `?invite=` — тот же код, что переносят руками, только
  // без переноса. Заполняется ровно поле кода и только по предикату маршрута
  // (8-32 буквы, цифры, дефис): иначе мусор в адресе выдавал бы себя за код.
  var CODE = /^[A-Za-z0-9-]{8,32}$/;

  function fromLink() {
    var found = /[?&]invite=([^&]*)/.exec(window.location.search);
    if (!found) return false;
    var code = "";
    try {
      code = decodeURIComponent(found[1]).trim().toUpperCase();
    } catch (e) {
      return false;
    }
    if (!CODE.test(code)) return false;
    document.getElementById("sv-invite").value = code;
    setMode("up");
    notice.textContent = "Тебя пригласили: код уже вписан. Осталось придумать ник и пароль.";
    notice.classList.remove("is-hidden", "is-bad");
    handle.focus();
    return true;
  }

  // Статус модели приходит со страницы для моделей: предвыбираем пункт, но не
  // меняем проверки кода и согласий (docs/12 §9 №113).
  function fromRole() {
    if (!/[?&]role=model(?:&|$)/.test(window.location.search)) return;
    var select = document.getElementById("sv-role");
    if (select) select.value = "model";
    // Приватный вход: <main id="sv-main" data-entry="model"> и честная метка
    // вместо общей строки. Код и шесть согласий проверяются как раньше,
    // скрыт только выбор роли; обычный вход без role=model метку не меняет.
    document.getElementById("sv-main").setAttribute("data-entry", "model");
    var kicker = document.querySelector(".lux-kicker");
    if (kicker) kicker.textContent = "Свет · закрытый клуб";
  }

  // «Начать без кода»: форма открывается сразу в регистрации, но код не
  // подставлен — человек может выложить первый кадр без приглашения.
  function fromSignupIntent() {
    if (!/[?&]signup=1(?:&|$)/.test(window.location.search)) return false;
    setMode("up");
    notice.textContent = "Заводи профиль без кода. Первый кадр — и тебя уже можно посмотреть.";
    notice.classList.remove("is-hidden", "is-bad");
    handle.focus();
    return true;
  }

  // Кнопка «Войти по коду» ведёт сюда: кода ещё нет, но намерение есть.
  // Без этого маркера страница открывала обычный вход со скрытым полем кода —
  // человек видел форму «Вход» и уходил, так и не найдя приглашение (19.11).
  function fromJoinIntent() {
    if (!/[?&]join=1(?:&|$)/.test(window.location.search)) return;
    setMode("up");
    notice.textContent = "Введи код от человека внутри клуба, затем придумай ник и пароль.";
    notice.classList.remove("is-hidden", "is-bad");
    document.getElementById("sv-invite").focus();
  }

  setMode("in");
  fromLink();
  if (fromSignupIntent()) return;
  fromRole();
  // Код из адреса уже вписан — намерение «войти по коду» выполнено. Пустое
  // поле означает, что пришли с кнопки: открываем форму кода сами.
  if (!document.getElementById("sv-invite").value.trim()) fromJoinIntent();
})();
