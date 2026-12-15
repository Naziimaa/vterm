// commands.js — реестр команд, история и выполнение строки.
// Команда: (args, ctx) → { out?: string, err?: string, clear?: true, anim?: [...] }
// Только строки! Никакого HTML — экран сам решает, как показать текст.
(function (root) {
  'use strict';

  var Parser = typeof require === 'function' ? require('./parser.js') : root.VParser;

  var registry = {};

  function register(name, help, fn, opts) {
    registry[name] = { name: name, help: help, fn: fn, hidden: !!(opts && opts.hidden) };
  }

  function fail(cmd, path, msg) { return { err: cmd + ': ' + (path ? path + ': ' : '') + msg }; }

  // ---------- Уровень 1 ----------

  register('help', 'help [команда] — список команд или справка по одной', function (args) {
    if (args[0]) {
      var c = registry[args[0]];
      return c ? { out: c.help } : fail('help', args[0], 'нет такой команды');
    }
    var names = Object.keys(registry).filter(function (n) { return !registry[n].hidden; }).sort();
    var width = names.reduce(function (m, n) { return Math.max(m, n.length); }, 0);
    var lines = names.map(function (n) {
      var h = registry[n].help;
      var desc = h.indexOf(' — ') !== -1 ? h.slice(h.indexOf(' — ') + 3) : h;
      return '  ' + pad(n, width) + '  ' + desc;
    });
    return { out: 'Доступные команды:\n' + lines.join('\n') + '\n\nПодробнее: help <команда>. ↑/↓ — история, Tab — автодополнение.' };
  });

  register('pwd', 'pwd — показать текущую папку', function (args, ctx) {
    return { out: ctx.cwd };
  });

  register('cd', 'cd [путь] — перейти в папку (без аргумента — домой, ~)', function (args, ctx) {
    if (args.length > 1) return fail('cd', '', 'слишком много аргументов');
    var target = args.length ? args[0] : '~';
    var r = ctx.fs.chdir(ctx.cwd, target);
    if (r.error) return fail('cd', target, r.error + (r.lockedPath && ctx.onLocked ? ctx.onLocked(r.lockedPath) : ''));
    ctx.cwd = r.path;
    return {};
  });

  register('ls', 'ls [-a] [путь…] — содержимое папки; -a показывает скрытые файлы', function (args, ctx) {
    var showHidden = false, paths = [];
    for (var i = 0; i < args.length; i++) {
      if (args[i] === '-a' || args[i] === '-la' || args[i] === '-al') showHidden = true;
      else if (args[i].charAt(0) === '-' && args[i].length > 1) return fail('ls', '', 'неизвестный ключ ' + args[i]);
      else paths.push(args[i]);
    }
    if (!paths.length) paths = ['.'];
    var out = [], errs = [];
    paths.forEach(function (p) {
      var r = ctx.fs.list(ctx.cwd, p, showHidden);
      if (r.error) { errs.push('ls: ' + p + ': ' + r.error); return; }
      var names = r.entries.map(function (e) { return e.type === 'dir' ? e.name + '/' : e.name; });
      if (paths.length > 1) out.push(p + ':');
      out.push(names.join('  '));
    });
    return { out: out.join('\n'), err: errs.join('\n') || undefined };
  });

  register('cat', 'cat файл… — показать содержимое файла', function (args, ctx) {
    if (!args.length) return fail('cat', '', 'укажи файл, например: cat readme.txt');
    var out = [], errs = [];
    args.forEach(function (p) {
      var r = ctx.fs.read(ctx.cwd, p);
      if (r.error) errs.push('cat: ' + p + ': ' + r.error + (r.lockedPath && ctx.onLocked ? ctx.onLocked(r.lockedPath) : ''));
      else {
        out.push(r.content.replace(/\n$/, ''));
        if (ctx.onRead) ctx.onRead(r, p);
      }
    });
    return { out: out.join('\n'), err: errs.join('\n') || undefined };
  });

  register('mkdir', 'mkdir папка… — создать папку', function (args, ctx) {
    if (!args.length) return fail('mkdir', '', 'укажи имя папки');
    var errs = [];
    args.forEach(function (p) {
      var r = ctx.fs.mkdir(ctx.cwd, p);
      if (r.error) errs.push('mkdir: ' + p + ': ' + r.error);
    });
    return { err: errs.join('\n') || undefined };
  });

  register('touch', 'touch файл… — создать пустой файл', function (args, ctx) {
    if (!args.length) return fail('touch', '', 'укажи имя файла');
    var errs = [];
    args.forEach(function (p) {
      var r = ctx.fs.touch(ctx.cwd, p);
      if (r.error) errs.push('touch: ' + p + ': ' + r.error);
    });
    return { err: errs.join('\n') || undefined };
  });

  // Ключи вида -r, -f, -rf, -fr. Возвращает { flags, rest } или { error }.
  function flags(cmd, args, allowed) {
    var f = {}, rest = [], noMore = false;
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (!noMore && a === '--') { noMore = true; continue; }
      if (!noMore && a.length > 1 && a.charAt(0) === '-') {
        for (var j = 1; j < a.length; j++) {
          var ch = a.charAt(j) === 'R' ? 'r' : a.charAt(j);
          if (allowed.indexOf(ch) === -1) return { error: cmd + ': неизвестный ключ -' + a.charAt(j) };
          f[ch] = true;
        }
      } else rest.push(a);
    }
    return { flags: f, rest: rest };
  }

  register('rm', 'rm [-r] [-f] путь… — удалить файл (папку — с -r). Корзины нет!', function (args, ctx) {
    var p = flags('rm', args, 'rf');
    if (p.error) return { err: p.error };
    if (!p.rest.length) return p.flags.f ? {} : fail('rm', '', 'укажи, что удалить');
    var errs = [];
    p.rest.forEach(function (path) {
      var r = ctx.fs.remove(ctx.cwd, path, p.flags.r);
      if (!r.error) return;
      if (r.root) errs.push('rm: ну уж нет. Корень не удаляется даже в виртуальной ФС.');
      else if (!(p.flags.f && /Нет такого/.test(r.error))) errs.push('rm: ' + path + ': ' + r.error);
    });
    return { err: errs.join('\n') || undefined };
  });

  register('mv', 'mv откуда куда — переместить или переименовать', function (args, ctx) {
    var p = flags('mv', args, '');
    if (p.error) return { err: p.error };
    if (p.rest.length < 2) return fail('mv', '', 'нужно два пути: mv откуда куда');
    var dst = p.rest[p.rest.length - 1], srcs = p.rest.slice(0, -1);
    if (srcs.length > 1) {
      var d = ctx.fs.stat(ctx.cwd, dst);
      if (d.error || d.node.type !== 'dir') return fail('mv', dst, 'при нескольких источниках цель должна быть папкой');
    }
    var errs = [];
    srcs.forEach(function (src) {
      var r = ctx.fs.move(ctx.cwd, src, dst);
      if (r.error) errs.push('mv: ' + src + ': ' + r.error);
    });
    return { err: errs.join('\n') || undefined };
  });

  register('cp', 'cp [-r] откуда куда — скопировать (папку — с -r)', function (args, ctx) {
    var p = flags('cp', args, 'r');
    if (p.error) return { err: p.error };
    if (p.rest.length < 2) return fail('cp', '', 'нужно два пути: cp откуда куда');
    var dst = p.rest[p.rest.length - 1], srcs = p.rest.slice(0, -1);
    if (srcs.length > 1) {
      var d = ctx.fs.stat(ctx.cwd, dst);
      if (d.error || d.node.type !== 'dir') return fail('cp', dst, 'при нескольких источниках цель должна быть папкой');
    }
    var errs = [];
    srcs.forEach(function (src) {
      var r = ctx.fs.copy(ctx.cwd, src, dst, p.flags.r);
      if (r.error) errs.push('cp: ' + src + ': ' + r.error);
    });
    return { err: errs.join('\n') || undefined };
  });

  register('echo', 'echo текст… [> файл] — напечатать текст (или записать в файл)', function (args) {
    return { out: args.join(' ') };
  });

  register('clear', 'clear — очистить экран', function () { return { clear: true }; });

  register('history', 'history [-c] — история команд; -c очищает', function (args, ctx) {
    if (args[0] === '-c') { ctx.history.clear(); return {}; }
    var items = ctx.history.items;
    var w = String(items.length).length;
    return { out: items.map(function (c, i) { return '  ' + pad(String(i + 1), w, true) + '  ' + c; }).join('\n') };
  });

  // ---------- История ----------

  function History(storage, key, max) {
    this.storage = storage || null;
    this.key = key || 'vterm.history';
    this.max = max || 200;
    this.items = [];
    if (this.storage) {
      try {
        var raw = JSON.parse(this.storage.getItem(this.key) || '[]');
        if (Array.isArray(raw)) this.items = raw.filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(-this.max);
      } catch (e) { this.items = []; }
    }
    this.resetCursor();
  }
  History.prototype.add = function (line) {
    if (typeof line !== 'string' || !line.trim()) return false;            // пустые не пишем
    if (this.items[this.items.length - 1] === line) { this.resetCursor(); return false; } // подряд дубль
    this.items.push(line);
    if (this.items.length > this.max) this.items.splice(0, this.items.length - this.max);
    this.save();
    this.resetCursor();
    return true;
  };
  History.prototype.clear = function () { this.items = []; this.save(); this.resetCursor(); };
  History.prototype.save = function () {
    if (this.storage) try { this.storage.setItem(this.key, JSON.stringify(this.items)); } catch (e) {}
  };
  History.prototype.resetCursor = function () { this.cursor = this.items.length; this.draft = ''; };
  // ↑: current — то, что сейчас в поле ввода (запоминаем как черновик)
  History.prototype.up = function (current) {
    if (this.cursor === this.items.length) this.draft = current || '';
    if (this.cursor > 0) this.cursor--;
    return this.items.length ? this.items[this.cursor] : (current || '');
  };
  History.prototype.down = function () {
    if (this.cursor < this.items.length) this.cursor++;
    return this.cursor === this.items.length ? this.draft : this.items[this.cursor];
  };

  // ---------- Выполнение строки ----------

  function execute(line, ctx) {
    var p = Parser.parse(line);
    if (!p.ok) return { err: 'ошибка разбора: ' + p.error };
    if (!p.tokens.length) return {};
    var name = p.tokens[0];
    var cmd = Object.prototype.hasOwnProperty.call(registry, name) ? registry[name] : null;
    if (!cmd) return { err: name + ': команда не найдена. Попробуй help' };
    var res = cmd.fn(p.tokens.slice(1), ctx) || {};
    if (p.redirect) {
      var text = (res.out || '') + (res.out ? '\n' : '');
      var w = ctx.fs.write(ctx.cwd, p.redirect.target, text, p.redirect.mode === 'append');
      res = { err: [res.err, w.error ? name + ': ' + p.redirect.target + ': ' + w.error : null].filter(Boolean).join('\n') || undefined };
    }
    return res;
  }

  function complete(prefix, ctx) {
    // Tab: первое слово — команды, дальше — имена в текущей/указанной папке
    var p = Parser.parse(prefix);
    if (!p.ok) return [];
    var endsWithSpace = /\s$/.test(prefix);
    var toks = p.tokens;
    if (toks.length === 0 || (toks.length === 1 && !endsWithSpace)) {
      var w = toks[0] || '';
      return Object.keys(registry).filter(function (n) { return !registry[n].hidden && n.indexOf(w) === 0; }).sort();
    }
    var word = endsWithSpace ? '' : toks[toks.length - 1];
    var slash = word.lastIndexOf('/');
    var dirPart = slash === -1 ? '.' : (word.slice(0, slash) || '/');
    var base = word.slice(slash + 1);
    var r = ctx.fs.list(ctx.cwd, dirPart, base.charAt(0) === '.');
    if (r.error) return [];
    return r.entries.filter(function (e) { return e.name.indexOf(base) === 0; })
      .map(function (e) { return (slash === -1 ? '' : word.slice(0, slash + 1)) + e.name + (e.type === 'dir' ? '/' : ''); });
  }

  function pad(s, w, left) {
    while (s.length < w) s = left ? ' ' + s : s + ' ';
    return s;
  }

  var api = { flags: flags, register: register, registry: registry, execute: execute, complete: complete, History: History, fail: fail };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VCommands = api;
})(this);
