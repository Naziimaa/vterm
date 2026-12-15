// fun.js — уровень 2: характер терминала. Темы, загрузка, свои команды, пасхалки.
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var C = isNode ? require('./commands.js') : root.VCommands;
  var Lib = isNode ? require('./vfs.js') : root.VFSLib;
  var Q = isNode ? require('./quest.js') : root.VQuest;
  var file = Lib.file;

  // ---------- Темы ----------

  var THEMES = {
    retro: {
      user: 'guest', host: 'vterm',
      boot: ['VTERM BIOS v1.0  (c) 1987', 'Проверка памяти: 640K ... хватит всем', 'Монтирование виртуальной ФС ... OK', 'Настоящих команд не выполняется ... OK', '', 'Готово. Введи help.']
    },
    cyber: {
      user: 'n30n', host: 'grid',
      boot: ['>> handshake с нейросетью ......... [OK]', '>> глушим корпоративный файрвол .... [ШУТКА]', '>> песочница: виртуальная ФС ........ [ONLINE]', '>> добро пожаловать в сеть, раннер', '', 'help — список имплантов'],
    },
    granny: {
      user: 'внучек', host: 'бабушкин-пк',
      boot: ['Надеваю очки...', 'Ищу, куда нажимать...', 'Протираю экран от пыли...', 'Внучек приходил, всё настроил.', '', 'Чтобы узнать команды, напиши help и нажми большую кнопку Enter.']
    }
  };

  function applyTheme(ctx, name) {
    var t = THEMES[name];
    ctx.theme = name;
    ctx.user = t.user;
    ctx.host = t.host;
    if (typeof document !== 'undefined') {
      document.body.className = 'theme-' + name;
      try { localStorage.setItem('vterm.theme', name); } catch (e) {}
    }
  }

  C.register('theme', 'theme [retro|cyber|granny] — сменить тему', function (args, ctx) {
    var names = Object.keys(THEMES);
    if (!args[0]) return { out: 'Темы: ' + names.join(', ') + '. Сейчас: ' + (ctx.theme || 'retro') };
    if (!Object.prototype.hasOwnProperty.call(THEMES, args[0])) return C.fail('theme', args[0], 'нет такой темы. Есть: ' + names.join(', '));
    applyTheme(ctx, args[0]);
    return { clear: true, anim: bootFrames(args[0], 60) };
  });

  function bootFrames(name, speed) {
    return THEMES[name].boot.map(function (t, i) {
      return { text: t, delay: i === 0 ? 0 : speed + Math.floor(Math.random() * speed), cls: 'dim' };
    });
  }

  // ---------- Свои команды ----------

  var FORTUNES = [
    'Сегодня твой код скомпилируется с первого раза. Наверное.',
    'Не доверяй вводу пользователя. Особенно своему.',
    'textContent — друг. Вставлять ввод как HTML — к беде.',
    'cd .. из корня ведёт в корень. Как и многие пути в жизни.',
    'Работает — не трогай. Не работает — напиши тест.',
    'Кавычки склеивают слова, а дружба — людей.',
    'Сегодня хороший день, чтобы закоммитить по шагам.'
  ];

  C.register('fortune', 'fortune — предсказание', function () {
    return { out: '🔮 ' + FORTUNES[Math.floor(Math.random() * FORTUNES.length)] };
  });

  C.register('cowsay', 'cowsay текст — корова говорит', function (args) {
    var text = args.join(' ') || 'Муу. Напиши что-нибудь после cowsay.';
    var lines = wrap(text, 36);
    var w = lines.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
    var bubble = [' ' + repeat('_', w + 2)];
    lines.forEach(function (l, i) {
      var L = lines.length === 1 ? '<' : i === 0 ? '/' : i === lines.length - 1 ? '\\' : '|';
      var R = lines.length === 1 ? '>' : i === 0 ? '\\' : i === lines.length - 1 ? '/' : '|';
      bubble.push(L + ' ' + l + repeat(' ', w - l.length) + ' ' + R);
    });
    bubble.push(' ' + repeat('-', w + 2));
    return { out: bubble.concat([
      '        \\   ^__^',
      '         \\  (oo)\\_______',
      '            (__)\\       )\\/\\',
      '                ||----w |',
      '                ||     ||'
    ]).join('\n') };
  });

  C.register('coffee', 'coffee — сварить кофе', function () {
    var frames = ['Мелю зёрна   [#.....]', 'Мелю зёрна   [###...]', 'Мелю зёрна   [######]', 'Варю ...', '',
      '    ( (', '     ) )', '  ........', '  |      |]', '  \\      /', '   `----\'', '', 'Кофе готов ☕  (виртуальный, но бодрит)'];
    return { anim: frames.map(function (t, i) { return { text: t, delay: i < 4 ? 300 : 60 }; }) };
  });

  C.register('hack', 'hack [цель] — «взломать» что-нибудь (это только анимация)', function (args) {
    var target = args.join(' ') || 'мейнфрейм';
    var frames = ['Подключаюсь к «' + target + '»...'];
    for (var i = 0; i < 8; i++) frames.push(randHex(40));
    frames.push('ДОСТУП ПОЛУЧЕН');
    frames.push('...шутка. Это браузерная песочница: команды не выходят за пределы этой страницы.');
    return { anim: frames.map(function (t, i) {
      return { text: t, delay: i === 0 ? 0 : 140, cls: i === frames.length - 2 ? 'echo' : i === frames.length - 1 ? 'dim' : '' };
    }) };
  });

  C.register('whoami', 'whoami — кто я', function (a, ctx) { return { out: ctx.user || 'guest' }; });
  C.register('date', 'date — текущая дата', function () { return { out: new Date().toString() }; });

  C.register('sudo', 'sudo — попросить права администратора', function (args) {
    if (args.join(' ') === 'make me a sandwich') return { out: 'Ладно. 🥪' };
    return { err: 'sudo: guest не в файле sudoers. Об этом инциденте будет доложено бабушке.' };
  });

  C.register('rm', 'rm — удаление (отключено, тут ничего не удаляется)', function (args) {
    if (/-\w*r/.test(args.join(' ')) && args.indexOf('/') !== -1)
      return { err: 'rm: ну уж нет. Даже в виртуальной ФС. Попробуй fortune.' };
    return { err: 'rm: в этом терминале ничего не удаляется. Это фича.' };
  });

  C.register('reset', 'reset — вернуть файлы, историю и квест к началу', function (args, ctx) {
    if (args[0] !== '--yes') return { out: 'Это сотрёт твои файлы и историю. Чтобы подтвердить: reset --yes' };
    if (ctx.resetFs) ctx.resetFs();
    ctx.history.clear();
    return { clear: true, out: 'Всё как в первый день.' };
  });

  // Пасхалки (не видны в help)
  C.register('xyzzy', 'xyzzy — ничего не происходит', function () { return { out: 'Ничего не произошло.' }; }, { hidden: true });
  C.register('42', '42', function () { return { out: 'Ответ верный. Осталось понять вопрос.' }; }, { hidden: true });
  C.register('exit', 'exit', function () { return { out: 'Из браузера не выйти. Закрой вкладку — и я исчезну. 👋' }; }, { hidden: true });
  C.register('vim', 'vim', function () { return { err: 'vim: если войдёшь — не выйдешь. Не будем рисковать.' }; }, { hidden: true });

  // ---------- Начальная ФС уровня 2 ----------

  function seed(fs) {
    var home = fs.root.children.home.children.guest.children;
    home['readme.txt'] = file('Привет! Это виртуальный терминал.\nВсе файлы живут в памяти браузера — настоящих команд тут нет.\n\nС чего начать:\n  help          — список команд\n  theme granny  — тема «терминал бабушки»\n  cd quest      — мини-игра «Бабушкин сейф»\n');
    home['.secret'] = file('🤫 Ты нашёл скрытый файл. Внимательный!\nСекретные команды: xyzzy, 42, sudo make me a sandwich\n');
    fs.root.children.etc.children.passwd = file('guest:x:1000:1000:Гость:/home/guest:/bin/vterm\n# паролей тут нет. И никогда не должно быть.\n');
    Q.install(fs);
  }

  // ---------- Хуки для terminal.js ----------

  function boot(ctx, done) {
    var saved = 'retro';
    try { saved = localStorage.getItem('vterm.theme') || 'retro'; } catch (e) {}
    if (!Object.prototype.hasOwnProperty.call(THEMES, saved)) saved = 'retro';
    applyTheme(ctx, saved);
    ctx.onLocked = Q.onLocked;
    ctx.onRead = Q.onRead;
    ctx.playAnim(bootFrames(saved, 140), done);
  }

  // ---------- утилиты ----------

  function repeat(ch, n) { return new Array(Math.max(0, n) + 1).join(ch); }
  function randHex(n) { var s = ''; for (var i = 0; i < n; i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)]; return s; }
  function wrap(text, w) {
    var words = text.split(/\s+/), lines = [], cur = '';
    words.forEach(function (word) {
      while (word.length > w) { if (cur) { lines.push(cur); cur = ''; } lines.push(word.slice(0, w)); word = word.slice(w); }
      if (!cur) cur = word;
      else if ((cur + ' ' + word).length <= w) cur += ' ' + word;
      else { lines.push(cur); cur = word; }
    });
    if (cur || !lines.length) lines.push(cur);
    return lines;
  }

  var api = { seed: seed, boot: boot, THEMES: THEMES, applyTheme: applyTheme, wrap: wrap };
  if (isNode) module.exports = api;
  else root.VTermHooks = { seed: seed, boot: boot };
})(this);
