// quest.js — мини-игра «Бабушкин сейф». Пройти можно только через cd, ls -a и cat.
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var C = isNode ? require('./commands.js') : root.VCommands;
  var Lib = isNode ? require('./vfs.js') : root.VFSLib;
  var dir = Lib.dir, file = Lib.file;

  var QUEST = '/home/guest/quest';
  var CODE = '7392';

  function clue(text, n) { var f = file(text); f.clue = n; return f; }

  function install(fs) {
    fs.root.children.home.children.guest.children.quest = dir({
      'start.txt': file(
        'БАБУШКИН СЕЙФ\n' +
        '=============\n' +
        'Бабушка спрятала в подвале сейф с пирожками.\n' +
        'Код из 4 цифр разбросан по дому. Комнаты — это папки.\n\n' +
        '  cd hall      — пойти в прихожую\n' +
        '  ls -a        — осмотреться внимательно (даже под пылью)\n' +
        '  cat файл     — прочитать\n' +
        '  quest        — посмотреть, сколько цифр уже найдено\n\n' +
        'Начни с прихожей.\n'),
      hall: dir({
        'note.txt': file('В прихожей пыльно. Бабушка всегда говорила:\n«Самое важное прячут под пылью». Обычный ls пыль не показывает.\nДальше — кухня: cd ../kitchen\n'),
        '.dust': clue('Под пылью нацарапано: ПЕРВАЯ цифра — 7\n', 1)
      }),
      kitchen: dir({
        'recipe.txt': clue('Варенье по-бабушкиному:\n- 1 кг ягод\n- 3 стакана сахара  ← ВТОРАЯ цифра\n- терпение\n\nНа холодильнике магнит: «ключ от чердака — в attic/old/box»\n', 2)
      }),
      attic: dir({
        old: dir({
          box: dir({
            'letter.txt': clue('Внучек, если ты это читаешь — ты умеешь в cd.\nТРЕТЬЯ цифра — 9.\nА последнюю я записала в настройки компьютера: /etc/grandma.conf\n', 3)
          })
        })
      }),
      cellar: dir({
        'door.txt': file('Тяжёлая дверь с кодовым замком. За ней — vault/.\nВведи: unlock XXXX\n'),
        vault: dir({
          'treasure.txt': file(
            '      .-"""-.\n' +
            '     / .===. \\\n' +
            '     \\/ 6 6 \\/\n' +
            '     ( \\___/ )\n' +
            ' ___ooo__V__ooo___\n\n' +
            'Ты открыл сейф! Внутри тёплые пирожки с капустой 🥟\n' +
            'Квест пройден. Бабушка гордится.\n' +
            'Секретная команда за прохождение: grandma\n')
        }, { locked: true })
      })
    });
    fs.root.children.etc.children['grandma.conf'] = clue(
      '# настройки бабушкиного ПК\nfont_size=48\nscreen_brightness=MAX\nweather_widget=on\npin_last_digit=2  ← ЧЕТВЁРТАЯ цифра\n', 4);
  }

  function clueFiles(fs) {
    var paths = [QUEST + '/hall/.dust', QUEST + '/kitchen/recipe.txt', QUEST + '/attic/old/box/letter.txt', '/etc/grandma.conf'];
    return paths.map(function (p) { var r = fs.stat('/', p); return r.node || null; });
  }

  // Подсказки
  function onLocked() { return ' (нужен код: unlock XXXX)'; }
  function onRead(r) { if (r.node && r.node.clue) r.node.seen = true; }

  C.register('quest', 'quest — прогресс в квесте «Бабушкин сейф»', function (args, ctx) {
    var clues = clueFiles(ctx.fs);
    if (!clues[0]) return { err: 'quest: квеста нет в этой ФС. Попробуй reset' };
    var vault = ctx.fs.stat('/', QUEST + '/cellar/vault').node;
    var found = clues.map(function (n, i) { return n && n.seen ? CODE[i] : '_'; });
    var out = [
      'Квест «Бабушкин сейф»: ' + QUEST,
      'Код: [ ' + found.join(' ') + ' ]  найдено ' + found.filter(function (x) { return x !== '_'; }).length + ' из 4',
      vault && !vault.locked ? 'Сейф открыт! cat ' + QUEST + '/cellar/vault/treasure.txt' : 'Сейф заперт.'
    ];
    if (ctx.cwd.indexOf(QUEST) !== 0) out.push('Начни так: cd ~/quest, потом cat start.txt');
    return { out: out.join('\n') };
  });

  C.register('unlock', 'unlock КОД — открыть замок (если рядом есть замок)', function (args, ctx) {
    var cellar = QUEST + '/cellar';
    if (ctx.cwd !== cellar) return { err: 'unlock: здесь нет замка. Ищи дверь в подвале' };
    var vault = ctx.fs.stat('/', cellar + '/vault').node;
    if (!vault) return { err: 'unlock: дверь куда-то пропала' };
    if (!vault.locked) return { out: 'Уже открыто. cd vault' };
    if (!args[0]) return { err: 'unlock: введи код из 4 цифр' };
    if (args[0] !== CODE) return { err: 'unlock: *бзззт* неверный код. Бабушка качает головой.' };
    vault.locked = false;
    return { anim: [
      { text: '*щёлк*', delay: 200 },
      { text: '*скрип-скрип*', delay: 500 },
      { text: 'Дверь открыта! Теперь: cd vault', delay: 500 }
    ] };
  });

  C.register('grandma', 'grandma — бабушка', function () {
    return { out: 'Бабушка: «Внучек, ты покушал? Надень шапку. И выводи текст через textContent.»' };
  }, { hidden: true });

  var api = { install: install, onLocked: onLocked, onRead: onRead, CODE: CODE, QUEST: QUEST };
  if (isNode) module.exports = api;
  else root.VQuest = api;
})(this);
