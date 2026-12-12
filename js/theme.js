// Свет — тема: читается сразу, до отрисовки тела, чтобы не мигало.
// Отдельный файл нарочно: инлайн-скрипт на этих страницах запрещён политикой.
//
// По умолчанию тёмная тема на страницах ядра и светлая на публичных витринах:
// открытая витрина встречает светом, закрытый клуб — темнотой (решение №112).
// Витрина помечает это атрибутом `data-theme="light"` в своей разметке — early-
// скрипт успевает прочитать его до отрисовки, поэтому переключения не видно.
// Явный выбор человека всегда важнее умолчания: сохранённая «тёмная» снимает
// светлую витрину, сохранённая «светлая» включается и на страницах ядра.
(function () {
  "use strict";
  try {
    var saved = window.localStorage.getItem("svet_theme");
    if (saved === "light") {
      document.documentElement.setAttribute("data-theme", "light");
    } else if (saved === "dark") {
      document.documentElement.removeAttribute("data-theme");
    }
    // Нет сохранённого выбора — остаётся то, что стоит в разметке страницы.
  } catch (e) { /* приватный режим: живём умолчанием страницы */ }

  // Появление блоков главной: спрятать их заранее вправе только тот же
  // ранний путь, который их покажет наблюдателем в скрипте лендинга.
  // Класс ставится до отрисовки тела и только при живых условиях:
  // наблюдатель поддерживается и движение не сокращено. Нет условий —
  // нет класса, и блоки просто видны сразу (поведение без скриптов).
  try {
    var rvCan = typeof window.IntersectionObserver !== "undefined";
    var rvReduced = false;
    try {
      rvReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (ignored) { /* сокращённое движение не подтвердилось — класс не ставим */ rvCan = false; }
    if (rvCan && !rvReduced) {
      document.documentElement.classList.add("sv-rv");
    }
  } catch (ignored) { /* без класса страница читается как раньше */ }

  // Цвет шапки браузера берётся из токена темы — новый адрес цвета не
  // заводится. На витрине стили подключены после этого скрипта: там исходный
  // meta остаётся нетронутым (тёмная шапка светлой витрины — выбор дизайна).
  // На страницах ядра стили уже есть, и цвет следует за переключателем.
  function paintMeta() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta || !window.getComputedStyle) return;
    var bg = getComputedStyle(document.documentElement)
      .getPropertyValue("--lux-bg").trim();
    if (bg) meta.setAttribute("content", bg);
  }
  paintMeta();
  window.SvetTheme = { paintMeta: paintMeta };
  // Если стили подключены позже скрипта, догоняем их после разбора страницы.
  document.addEventListener("DOMContentLoaded", paintMeta);
})();
