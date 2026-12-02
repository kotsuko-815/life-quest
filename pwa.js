/* PWA 補助スクリプト：Service Worker 登録 と ピンチズーム防止 */
(function () {
  "use strict";

  // --- Service Worker 登録 ---
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function (err) {
        console.warn("Service Worker registration failed:", err);
      });
    });
  }

  // --- iOS Safari のピンチズーム防止（viewport 指定が無視される場合の保険） ---
  ["gesturestart", "gesturechange", "gestureend"].forEach(function (type) {
    document.addEventListener(type, function (e) { e.preventDefault(); }, { passive: false });
  });

  // --- ダブルタップ拡大の防止（保険） ---
  var lastTouchEnd = 0;
  document.addEventListener("touchend", function (e) {
    var now = Date.now();
    var t = e.target;
    var isFormField = t && t.closest && t.closest("input, textarea, select");
    if (now - lastTouchEnd <= 300 && !isFormField) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
})();
