// UI-kit демо: тема, табы, модалка (Esc/фон/фокус), тост. Всё локально.
(function () {
  "use strict";
  var root = document.documentElement;

  // Тема: светлая/тёмная через data-theme + память.
  var themeBtn = document.getElementById("themeBtn");
  var store = null;
  try { store = window.localStorage; } catch (e) { store = null; }
  function get(k) { try { return store && store.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { store && store.setItem(k, v); } catch (e) {} }
  function paintTheme() {
    var light = root.getAttribute("data-theme") === "light";
    themeBtn.textContent = light ? "Тёмная тема" : "Светлая тема";
  }
  if (get("svet_theme") === "light") root.setAttribute("data-theme", "light");
  paintTheme();
  themeBtn.addEventListener("click", function () {
    var light = root.getAttribute("data-theme") !== "light";
    if (light) root.setAttribute("data-theme", "light");
    else root.removeAttribute("data-theme");
    set("svet_theme", light ? "light" : "dark");
    paintTheme();
  });

  // Табы-демо.
  var tabs = document.querySelectorAll("#kitTabs .lux-tab");
  tabs.forEach(function (t) {
    t.addEventListener("click", function () {
      tabs.forEach(function (x) {
        var on = x === t;
        x.classList.toggle("lux-btn--primary", on);
        x.setAttribute("aria-pressed", String(on));
      });
    });
  });
  if (tabs[0]) tabs[0].classList.add("lux-btn--primary");

  // Модалка: открыть, закрыть по Esc/фону/кнопкам, фокус в диалог и назад.
  var modal = document.getElementById("kitModal");
  var lastFocus = null;
  function openModal() {
    lastFocus = document.activeElement;
    modal.classList.add("is-open");
    document.getElementById("modalOk").focus();
  }
  function closeModal() {
    modal.classList.remove("is-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  document.getElementById("openModal").addEventListener("click", openModal);
  document.getElementById("modalCancel").addEventListener("click", closeModal);
  document.getElementById("modalOk").addEventListener("click", function () {
    closeModal();
    toast("Готово");
  });
  modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
  modal.addEventListener("keydown", function (e) {
    if (e.key !== "Tab") return;
    var f = modal.querySelectorAll("button");
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && modal.classList.contains("is-open")) closeModal();
  });

  // Тост на 2.5 секунды.
  var toastEl = document.getElementById("kitToast");
  var timer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-show");
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { toastEl.classList.remove("is-show"); }, 2500);
  }
  document.getElementById("showToast").addEventListener("click", function () {
    toast("Так выглядит тост");
  });
})();
