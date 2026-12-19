(function () {
  "use strict";

  var STORAGE_KEY = "secret-santa-result-v1";
  var COLORS = ["#b3262d", "#1f6b45", "#e0a43a", "#2c4f7c", "#c2533a", "#3f8a5c", "#8a3b6b", "#4a7a8c"];

  var app = document.getElementById("app");
  var gameRef = null;
  var state = { loaded: false, spun: {}, recipients: [] };
  var me = null;          // выбранное имя игрока
  var spinning = false;   // пока крутится колесо, экран не перерисовывается
  var rotation = 0;

  // ---------- хранение результата на устройстве ----------
  function loadResult() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { return null; }
  }
  function saveResult(obj) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(obj)); } catch (e) { /* нет хранилища */ }
  }
  function clearResult() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* нет хранилища */ }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function byNamesOrder(list) {
    return NAMES.filter(function (n) { return list.indexOf(n) !== -1; });
  }

  // ---------- запуск ----------
  function start() {
    var cfg = window.firebaseConfig || {};
    if (!cfg.databaseURL || String(cfg.apiKey).indexOf("ВСТАВЬТЕ") !== -1) {
      app.innerHTML = '<p class="error">Сайт ещё не настроен: заполните файл <b>firebase-config.js</b>.</p>';
      return;
    }
    try {
      firebase.initializeApp(cfg);
      gameRef = firebase.database().ref("game");
    } catch (e) {
      showError("Не удалось подключиться к базе данных.", e);
      return;
    }

    gameRef.on("value", function (snap) {
      var v = snap.val();
      state.loaded = true;
      state.spun = (v && v.spun) || {};
      // Если игры ещё нет в базе — в рулетке все имена.
      state.recipients = v ? Object.keys(v.recipients || {}) : NAMES.slice();
      render();
    }, function (err) {
      showError("Нет доступа к базе данных. Проверьте правила (Rules) в Firebase.", err);
    });

    render();
  }

  function showError(text, err) {
    if (err) console.error(err);
    app.innerHTML = '<p class="error">' + esc(text) + "</p>";
  }

  // ---------- экраны ----------
  function render() {
    if (spinning) return;

    if (!state.loaded) {
      app.innerHTML = '<p class="muted">Загрузка…</p>';
      return;
    }

    // Результат показываем, только пока даритель отмечен в базе.
    // Если игру сбросили, отметки нет — локальный результат удаляем.
    var saved = loadResult();
    if (saved && saved.recipient) {
      if (state.spun[saved.giver]) return renderResult(saved);
      clearResult();
    }

    if (me && state.spun[me]) {
      app.innerHTML =
        "<p>Имя <b>" + esc(me) + "</b> уже участвовало в розыгрыше.</p>" +
        '<button class="link" id="back">Выбрать другое имя</button>';
      document.getElementById("back").onclick = function () { me = null; render(); };
      return;
    }

    if (!me) return renderSelect();
    renderWheel();
  }

  function renderSelect() {
    var left = NAMES.filter(function (n) { return !state.spun[n]; });
    if (left.length === 0) {
      app.innerHTML = "<p>Все участники уже прокрутили рулетку. 🎄</p>";
      return;
    }
    var html = "<h2>Кто вы?</h2><p class=\"muted\">Выберите своё имя. Себе вы не попадётесь.</p><div class=\"names\">";
    NAMES.forEach(function (n) {
      var done = !!state.spun[n];
      html += '<button class="name-btn" data-name="' + esc(n) + '"' + (done ? " disabled" : "") + ">" +
        esc(n) + (done ? "<small>уже крутил(а)</small>" : "") + "</button>";
    });
    html += "</div>";
    app.innerHTML = html;

    Array.prototype.forEach.call(app.querySelectorAll(".name-btn"), function (b) {
      b.onclick = function () {
        var name = b.getAttribute("data-name");
        if (!confirm("Вы точно " + name + "? Изменить выбор после вращения будет нельзя.")) return;
        me = name;
        render();
      };
    });
  }

  function currentOptions() {
    return byNamesOrder(state.recipients.filter(function (r) { return r !== me; }));
  }

  function renderWheel() {
    var options = currentOptions();
    if (options.length === 0) {
      app.innerHTML = "<p>В рулетке не осталось имён для вас. Напишите организатору.</p>";
      return;
    }
    app.innerHTML =
      "<p>Привет, <b>" + esc(me) + "</b>! Крутите рулетку — только один раз.</p>" +
      '<div class="wheel-wrap"><div class="pointer"></div><canvas id="wheel" width="680" height="680"></canvas></div>' +
      '<button class="primary" id="spin">Крутить!</button><br>' +
      '<button class="link" id="back">Это не я</button>';
    drawWheel(NAMES, rotation); // на колесе всегда все имена
    document.getElementById("spin").onclick = spin;
    document.getElementById("back").onclick = function () { me = null; render(); };
  }

  function renderResult(saved) {
    app.innerHTML =
      '<div class="result"><p class="label">Вам попался…</p><p class="who">' + esc(saved.recipient) + "</p></div>" +
      '<p class="muted">Вы (' + esc(saved.giver) + ") дарите подарок этому человеку. " +
      "Никому не говорите! Результат сохранён только на этом устройстве — лучше сделайте скриншот.</p>";
  }

  // ---------- колесо ----------
  function drawWheel(options, rot) {
    var canvas = document.getElementById("wheel");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    var size = canvas.width, c = size / 2, r = c - 10;
    var n = options.length, seg = (Math.PI * 2) / n;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(rot);

    for (var i = 0; i < n; i++) {
      var a0 = -Math.PI / 2 + i * seg, a1 = a0 + seg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, a0, a1);
      ctx.closePath();
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.fill();
      ctx.strokeStyle = "#fffdf7";
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.save();
      ctx.rotate(a0 + seg / 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      ctx.font = "bold " + (n > 6 ? 34 : 40) + "px -apple-system, Segoe UI, Roboto, Arial, sans-serif";
      ctx.fillText(options[i], r - 26, 0);
      ctx.restore();
    }
    ctx.restore();

    // центр
    ctx.beginPath();
    ctx.arc(c, c, 46, 0, Math.PI * 2);
    ctx.fillStyle = "#fffdf7";
    ctx.fill();
    ctx.font = "44px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("🎁", c, c + 2);
  }

  function animateTo(options, index, done) {
    var n = options.length, seg = (Math.PI * 2) / n;
    // Центр сегмента index должен оказаться сверху, под стрелкой.
    var jitter = (SantaLogic.secureRandom() - 0.5) * seg * 0.7;
    var target = -(index + 0.5) * seg + jitter;
    var startRot = rotation;
    var base = startRot - (startRot % (Math.PI * 2));
    var end = base + Math.PI * 2 * 6 + ((target % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    var duration = 5000, t0 = null;

    function frame(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / duration);
      var eased = 1 - Math.pow(1 - p, 4);
      rotation = startRot + (end - startRot) * eased;
      drawWheel(options, rotation);
      if (p < 1) requestAnimationFrame(frame);
      else setTimeout(done, 700);
    }
    requestAnimationFrame(frame);
  }

  // ---------- вращение ----------
  function spin() {
    var btn = document.getElementById("spin");
    var back = document.getElementById("back");
    btn.disabled = true;
    if (back) back.disabled = true;
    spinning = true;

    var giver = me;
    var picked = null;
    var shown = NAMES.slice(); // на колесе всегда все имена

    gameRef.transaction(function (cur) {
      if (cur === null) {
        var all = {};
        NAMES.forEach(function (n) { all[n] = true; });
        cur = { recipients: all, spun: {} };
      }
      var spun = cur.spun || {};
      if (spun[giver]) { picked = null; return; } // уже крутил — отмена

      var recips = Object.keys(cur.recipients || {});
      var givers = NAMES.filter(function (n) { return !spun[n]; });
      var r = SantaLogic.chooseRecipient(giver, givers, recips, SantaLogic.secureRandom);
      if (!r) { picked = null; return; }

      picked = r;
      cur.recipients = cur.recipients || {};
      delete cur.recipients[r];
      spun[giver] = true;
      cur.spun = spun;
      return cur;
    }, undefined, false).then(function (res) {
      if (!res.committed || !picked) {
        spinning = false;
        alert("Не получилось прокрутить: это имя уже участвовало или имён не осталось.");
        me = null;
        render();
        return;
      }
      // Сохраняем сразу, до анимации, чтобы результат не потерялся.
      saveResult({ giver: giver, recipient: picked });
      state.spun[giver] = true;

      var options = shown;
      if (options.indexOf(picked) === -1) options = byNamesOrder(options.concat([picked]));
      animateTo(options, options.indexOf(picked), function () {
        spinning = false;
        render();
      });
    }).catch(function (err) {
      spinning = false;
      showError("Ошибка связи с базой данных. Обновите страницу и попробуйте ещё раз.", err);
    });
  }

  start();
})();
