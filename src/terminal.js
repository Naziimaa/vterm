// terminal.js — всё, что касается DOM. Вывод — ТОЛЬКО через textContent.
(function () {
  'use strict';

  var C = window.VCommands, Lib = window.VFSLib;
  var FS_KEY = 'vterm.fs', CWD_KEY = 'vterm.cwd';

  var store = safeStorage();
  var fs = (store && Lib.VFS.fromJSON(store.getItem(FS_KEY) || '')) || makeFreshFs();
  var history = new C.History(store, 'vterm.history', 200);

  var ctx = {
    fs: fs,
    cwd: (store && store.getItem(CWD_KEY)) || Lib.HOME,
    history: history,
    user: 'guest',
    host: 'vterm'
  };
  // если сохранённая папка исчезла — домой
  if (fs.chdir('/', ctx.cwd).error) ctx.cwd = Lib.HOME;

  var screen = document.getElementById('screen');
  var output = document.getElementById('output');
  var input = document.getElementById('cmd');
  var promptEl = document.getElementById('prompt');
  var busy = false;

  function makeFreshFs() {
    var v = new Lib.VFS();
    if (window.VTermHooks && window.VTermHooks.seed) window.VTermHooks.seed(v);
    return v;
  }
  ctx.resetFs = function () {
    ctx.fs = fs = makeFreshFs();
    ctx.cwd = Lib.HOME;
  };

  function safeStorage() {
    try { var k = '__t'; localStorage.setItem(k, k); localStorage.removeItem(k); return localStorage; }
    catch (e) { return null; }
  }

  function persist() {
    if (!store) return;
    try { store.setItem(FS_KEY, fs.toJSON()); store.setItem(CWD_KEY, ctx.cwd); } catch (e) {}
  }

  function promptText() {
    var p = ctx.cwd === Lib.HOME ? '~' : ctx.cwd.indexOf(Lib.HOME + '/') === 0 ? '~' + ctx.cwd.slice(Lib.HOME.length) : ctx.cwd;
    return ctx.user + '@' + ctx.host + ':' + p + '$ ';
  }

  function print(text, cls) {
    if (text === undefined || text === null || text === '') return;
    var lines = String(text).split('\n');
    for (var i = 0; i < lines.length; i++) {
      var div = document.createElement('div');
      div.className = 'line' + (cls ? ' ' + cls : '');
      div.textContent = lines[i] === '' ? ' ' : lines[i]; // textContent: <script> останется текстом
      output.appendChild(div);
    }
    screen.scrollTop = screen.scrollHeight;
  }
  ctx.print = print;

  function renderPrompt() { promptEl.textContent = promptText(); }

  function playAnim(frames, done) {
    busy = true;
    input.disabled = true;
    var i = 0;
    (function next() {
      if (i >= frames.length) { busy = false; input.disabled = false; input.focus(); done && done(); return; }
      var f = frames[i++];
      setTimeout(function () { print(f.text, f.cls); next(); }, f.delay || 0);
    })();
  }
  ctx.playAnim = playAnim;

  // Показ результата. parts (от ; && |) показываем по очереди: анимация одной
  // команды должна закончиться до вывода следующей.
  function show(res) {
    var queue = res.parts || [res];
    (function next(i) {
      if (i >= queue.length) { afterRun(); return; }
      var r = queue[i];
      if (r.clear) output.textContent = '';
      print(r.out);
      print(r.err, 'err');
      if (r.anim && r.anim.length) playAnim(r.anim, function () { next(i + 1); });
      else next(i + 1);
    })(0);
  }

  function afterRun() {
    persist();
    renderPrompt();
    if (window.VTermHooks && window.VTermHooks.afterRun) window.VTermHooks.afterRun(ctx);
  }

  function run(line) {
    print(promptText() + line, 'echo');
    history.add(line);
    var res;
    try { res = C.execute(line, ctx); }
    catch (e) { res = { err: 'внутренняя ошибка: ' + e.message }; }
    show(res || {});
  }

  input.addEventListener('keydown', function (e) {
    if (busy) { e.preventDefault(); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      var line = input.value;
      input.value = '';
      run(line);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      input.value = history.up(input.value);
      moveCaretToEnd();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      input.value = history.down();
      moveCaretToEnd();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      tabComplete();
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      output.textContent = '';
    } else if (e.key === 'c' && e.ctrlKey && !window.getSelection().toString()) {
      e.preventDefault();
      print(promptText() + input.value + '^C', 'echo');
      input.value = '';
      history.resetCursor();
    }
  });

  function moveCaretToEnd() {
    setTimeout(function () { input.selectionStart = input.selectionEnd = input.value.length; }, 0);
  }

  function tabComplete() {
    var v = input.value;
    var opts = C.complete(v, ctx);
    if (!opts.length) return;
    var m = v.match(/(\S*)$/);
    var head = v.slice(0, v.length - m[1].length);
    if (opts.length === 1) {
      input.value = head + opts[0] + (/\/$/.test(opts[0]) ? '' : ' ');
      return;
    }
    // общий префикс
    var pre = opts.reduce(function (a, b) { var i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); });
    if (pre.length > m[1].length) { input.value = head + pre; return; }
    print(promptText() + v, 'echo');
    print(opts.join('  '));
  }

  screen.addEventListener('mouseup', function () {
    if (!window.getSelection().toString()) input.focus();
  });

  // Загрузка: хук уровня 2 может показать анимацию; иначе — просто приветствие
  renderPrompt();
  var boot = window.VTermHooks && window.VTermHooks.boot;
  if (boot) boot(ctx, function () { renderPrompt(); input.focus(); });
  else { print('Виртуальный терминал. Введи help.'); input.focus(); }

  window.vterm = ctx; // для отладки в консоли
})();
