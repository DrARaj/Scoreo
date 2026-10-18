// Self-repair for the audience page when hundreds of phones open it at once. The laptop's internet address (a Cloudflare
// quick tunnel) refuses anything past 200 requests in flight (HTTP 429), and a phone that misses one script, stylesheet
// or config.js would sit on a blank page. Instead it reloads itself after a random few seconds (files it already has
// stay cached, so each retry is small), and a logo that failed is fetched again. Classic script in <head>, before the
// app's own files, so it is listening before they start loading.
(function () {
  // the attempt count lives in window.name: it survives a reload of this tab and, unlike storage, can't be blocked
  var MAX = 12, timer = 0;
  var tries = +(/^pp_heal:(\d+)$/.exec(window.name) || [])[1] || 0;
  function reload() {
    if (timer || tries >= MAX) return;
    window.name = 'pp_heal:' + (tries + 1);
    timer = setTimeout(function () { location.reload(); }, (1500 + Math.random() * 2500) * Math.min(tries + 1, 3));
  }
  addEventListener('error', function (e) {
    var el = e.target, tag = el && el.tagName;
    if (tag === 'SCRIPT' || (tag === 'LINK' && /stylesheet|modulepreload/.test(el.rel))) reload();
    else if (tag === 'IMG') {
      var n = +(el.dataset.heal || 0);
      if (n < 5) { el.dataset.heal = n + 1; setTimeout(function () { el.src = el.src; }, 1000 + Math.random() * 3000 * (n + 1)); }
    }
  }, true);
  addEventListener('load', function () {
    if (!window.PP_CONFIG) reload(); // config.js was refused: without it the page would say "Not set up yet"
    else if (!timer && tries) window.name = '';
  });
})();
