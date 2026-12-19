// Логика выбора получателя. Отдельный файл, чтобы её можно было проверить без браузера.
(function (root) {
  // giver      — кто крутит
  // givers     — все, кто ещё НЕ крутил (включая giver)
  // recipients — имена, которые ещё остались в рулетке
  // Возвращает выбранное имя или null, если выбрать некого.
  function chooseRecipient(giver, givers, recipients, rand) {
    rand = rand || Math.random;
    var options = recipients.filter(function (r) { return r !== giver; });
    if (options.length === 0) return null;

    // Защита от тупика: если после этого игрока останется один человек,
    // и он сам ещё в рулетке, — он должен достаться текущему игроку.
    // Иначе последнему участнику осталось бы только его собственное имя.
    var others = givers.filter(function (g) { return g !== giver; });
    if (others.length === 1 && options.indexOf(others[0]) !== -1) {
      return others[0];
    }
    return options[Math.floor(rand() * options.length)];
  }

  // Криптографически стойкое случайное число в [0, 1)
  function secureRandom() {
    if (root.crypto && root.crypto.getRandomValues) {
      var a = new Uint32Array(1);
      root.crypto.getRandomValues(a);
      return a[0] / 4294967296;
    }
    return Math.random();
  }

  var api = { chooseRecipient: chooseRecipient, secureRandom: secureRandom };
  root.SantaLogic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
