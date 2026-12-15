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
      // на экран — в строку, в конвейер/файл — по одному на строку (как настоящий ls)
      out.push(names.join(ctx.tty === false ? '\n' : '  '));
    });
    return { out: out.join('\n'), err: errs.join('\n') || undefined };
  });

  register('cat', 'cat файл… — показать содержимое файла', function (args, ctx) {
    if (!args.length) {
      if (ctx.stdin !== undefined) return { out: ctx.stdin };
      return fail('cat', '', 'укажи файл, например: cat readme.txt');
    }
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

  // ---------- Команды для конвейера ----------

  // Текст из файлов или из конвейера (stdin).
  function input(cmd, files, ctx) {
    if (!files.length) {
      if (ctx.stdin === undefined) return { error: cmd + ': укажи файл или передай текст через |, например: cat notes.txt | ' + cmd };
      return { text: ctx.stdin };
    }
    var texts = [], errs = [];
    files.forEach(function (f) {
      var r = ctx.fs.read(ctx.cwd, f);
      if (r.error) errs.push(cmd + ': ' + f + ': ' + r.error);
      else texts.push(r.content.replace(/\n$/, ''));
    });
    return { text: texts.join('\n'), errs: errs };
  }
  function lines(text) { return text === '' ? [] : text.replace(/\n$/, '').split('\n'); }
  function result(out, errs) { return { out: out || undefined, err: (errs && errs.join('\n')) || undefined }; }

  function numArg(cmd, args, def) {
    var n = def, rest = [];
    for (var i = 0; i < args.length; i++) {
      var m = /^-(\d+)$/.exec(args[i]);
      if (m) n = +m[1];
      else if (args[i] === '-n') {
        if (!/^\d+$/.test(args[i + 1] || '')) return { error: cmd + ': после -n нужно число' };
        n = +args[++i];
      } else rest.push(args[i]);
    }
    return { n: n, rest: rest };
  }

  register('grep', 'grep [-i] [-v] [-n] текст [файл…] — строки, где есть текст (можно после |)', function (args, ctx) {
    var p = flags('grep', args, 'ivn');
    if (p.error) return { err: p.error };
    if (!p.rest.length) return fail('grep', '', 'что искать? grep текст файл');
    // Ищем подстроку, а не регулярное выражение: так нечему «взорваться»
    var needle = p.flags.i ? p.rest[0].toLowerCase() : p.rest[0];
    var src = input('grep', p.rest.slice(1), ctx);
    if (src.error) return { err: src.error };
    var out = [];
    lines(src.text).forEach(function (l, idx) {
      var hay = p.flags.i ? l.toLowerCase() : l;
      if ((hay.indexOf(needle) !== -1) !== !!p.flags.v) out.push((p.flags.n ? (idx + 1) + ':' : '') + l);
    });
    var r = result(out.join('\n'), src.errs);
    if (!out.length) r.fail = true; // как в bash: ничего не нашли → && дальше не идёт
    return r;
  });

  register('wc', 'wc [-l|-w|-c] [файл…] — посчитать строки, слова, символы', function (args, ctx) {
    var p = flags('wc', args, 'lwc');
    if (p.error) return { err: p.error };
    var src = input('wc', p.rest, ctx);
    if (src.error) return { err: src.error };
    var t = src.text;
    var counts = { l: lines(t).length, w: t.split(/\s+/).filter(Boolean).length, c: t.length };
    var keys = ['l', 'w', 'c'].filter(function (k) { return p.flags[k]; });
    if (!keys.length) keys = ['l', 'w', 'c'];
    return result(keys.map(function (k) { return counts[k]; }).join(' '), src.errs);
  });

  register('head', 'head [-n N] [файл…] — первые N строк (по умолчанию 10)', function (args, ctx) {
    var a = numArg('head', args, 10);
    if (a.error) return { err: a.error };
    var src = input('head', a.rest, ctx);
    if (src.error) return { err: src.error };
    return result(lines(src.text).slice(0, a.n).join('\n'), src.errs);
  });

  register('tail', 'tail [-n N] [файл…] — последние N строк (по умолчанию 10)', function (args, ctx) {
    var a = numArg('tail', args, 10);
    if (a.error) return { err: a.error };
    var src = input('tail', a.rest, ctx);
    if (src.error) return { err: src.error };
    var ls = lines(src.text);
    return result(a.n ? ls.slice(-a.n).join('\n') : '', src.errs);
  });

  register('sort', 'sort [-r] [файл…] — отсортировать строки', function (args, ctx) {
    var p = flags('sort', args, 'r');
    if (p.error) return { err: p.error };
    var src = input('sort', p.rest, ctx);
    if (src.error) return { err: src.error };
    var ls = lines(src.text).sort(function (a, b) { return a.localeCompare(b, 'ru'); });
    if (p.flags.r) ls.reverse();
    return result(ls.join('\n'), src.errs);
  });

  register('uniq', 'uniq [файл…] — убрать подряд идущие повторы', function (args, ctx) {
    var src = input('uniq', args, ctx);
    if (src.error) return { err: src.error };
    var out = lines(src.text).filter(function (l, i, arr) { return i === 0 || arr[i - 1] !== l; });
    return result(out.join('\n'), src.errs);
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

  // Текст результата — то, что уйдёт дальше по конвейеру или в файл.
  function textOf(res) {
    if (res.out) return res.out;
    if (res.anim) return res.anim.map(function (f) { return f.text; }).join('\n');
    return '';
  }

  // tty=false — вывод уходит в конвейер или в файл, а не на экран
  function runCommand(c, ctx, stdin, tty) {
    var name = c.tokens[0];
    var cmd = Object.prototype.hasOwnProperty.call(registry, name) ? registry[name] : null;
    if (!cmd) return { err: name + ': команда не найдена. Попробуй help' };
    ctx.stdin = stdin;
    ctx.tty = tty && !c.redirect;
    var res;
    try { res = cmd.fn(c.tokens.slice(1), ctx) || {}; }
    finally { delete ctx.stdin; delete ctx.tty; }
    if (c.redirect) {
      var t = textOf(res);
      var w = ctx.fs.write(ctx.cwd, c.redirect.target, t + (t ? '\n' : ''), c.redirect.mode === 'append');
      res = { err: [res.err, w.error ? name + ': ' + c.redirect.target + ': ' + w.error : null].filter(Boolean).join('\n') || undefined };
    }
    return res;
  }

  // Строка → результат. Одна команда — { out, err, clear, anim }.
  // Несколько (; && || |) — ещё и parts: [...] для показа по порядку.
  function execute(line, ctx) {
    var p = Parser.parse(line);
    if (!p.ok) return { err: 'ошибка разбора: ' + p.error };
    if (!p.steps.length) return {};
    var parts = [], lastOk = true;
    for (var i = 0; i < p.steps.length; i++) {
      var step = p.steps[i];
      if (step.op === '&&' && !lastOk) continue;
      if (step.op === '||' && lastOk) continue;
      var stdin, res;
      for (var k = 0; k < step.pipeline.length; k++) {
        res = runCommand(step.pipeline[k], ctx, stdin, k === step.pipeline.length - 1);
        if (k < step.pipeline.length - 1) {
          if (res.err) parts.push({ err: res.err }); // ошибки середины конвейера видны сразу
          stdin = textOf(res);
        }
      }
      stdin = undefined;
      parts.push(res);
      lastOk = !res.err && !res.fail;
    }
    if (parts.length === 1) return parts[0];
    return {
      parts: parts,
      out: parts.map(textOf).filter(Boolean).join('\n') || undefined,
      err: parts.map(function (r) { return r.err; }).filter(Boolean).join('\n') || undefined
    };
  }

  function complete(prefix, ctx) {
    // Tab: первое слово — команды, дальше — имена в текущей/указанной папке.
    // После | ; && || начинается новая команда.
    var cut = prefix.split(/\|\||&&|;|\|/);
    prefix = cut[cut.length - 1];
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
