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
