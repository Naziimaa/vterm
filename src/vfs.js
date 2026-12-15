// vfs.js — виртуальная файловая система. Это просто объект в памяти.
// Ничего не читает с диска и ничего не выполняет.
(function (root) {
  'use strict';

  var HOME = '/home/guest';

  var E = {
    NOENT: 'Нет такого файла или папки',
    NOTDIR: 'Не является папкой',
    ISDIR: 'Это папка',
    EXIST: 'Уже существует',
    BADNAME: 'Недопустимое имя',
    LOCKED: 'Заперто 🔒'
  };

  function dir(children, extra) {
    var n = { type: 'dir', children: children || {} };
    if (extra) for (var k in extra) n[k] = extra[k];
    return n;
  }
  function file(content) { return { type: 'file', content: content || '' }; }

  function seedTree() {
    return dir({
      home: dir({
        guest: dir({
          'readme.txt': file('Привет! Это виртуальный терминал.\nВсе файлы живут в памяти браузера.\nНачни с команды help.\n'),
          'notes.txt': file('TODO:\n- выучить cd и ls\n- не верить файлам, которые начинаются с точки\n')
        })
      }),
      etc: dir({
        motd: file('Добро пожаловать. Сегодня отличный день, чтобы ничего не сломать.\n')
      }),
      tmp: dir({}),
      'var': dir({ log: dir({ 'boot.log': file('[ ok ] память выделена\n[ ok ] файлы придуманы\n') }) })
    });
  }

  function validName(name) {
    return typeof name === 'string' && name.length > 0 && name.indexOf('/') === -1 &&
      name !== '.' && name !== '..' && name !== '__proto__'; // __proto__ сломал бы объект-папку
  }

  function VFS(tree) {
    this.root = tree || seedTree();
    this.home = HOME;
  }

  // Путь → массив сегментов. Никогда не выходит выше корня.
  VFS.prototype.normalize = function (cwd, path) {
    if (path === undefined || path === null || path === '') path = '.';
    if (path === '~') path = HOME;
    else if (path.slice(0, 2) === '~/') path = HOME + path.slice(1);

    var base = path.charAt(0) === '/' ? [] : splitPath(cwd);
    var parts = path.split('/');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p === '' || p === '.') continue;
      if (p === '..') { if (base.length) base.pop(); continue; } // на корне .. = корень
      base.push(p);
    }
    return base;
  };

  function splitPath(p) {
    return String(p || '/').split('/').filter(function (s) { return s && s !== '.'; });
  }
  function joinPath(segs) { return '/' + segs.join('/'); }

  // Найти узел по сегментам. → { node } | { error }
  VFS.prototype.walk = function (segs) {
    var node = this.root;
    for (var i = 0; i < segs.length; i++) {
      if (node.type !== 'dir') return { error: E.NOTDIR };
      if (node.locked) return { error: E.LOCKED, lockedPath: joinPath(segs.slice(0, i)) };
      if (!Object.prototype.hasOwnProperty.call(node.children, segs[i])) return { error: E.NOENT };
      node = node.children[segs[i]];
    }
    return { node: node };
  };

  VFS.prototype.stat = function (cwd, path) {
    var segs = this.normalize(cwd, path);
    var r = this.walk(segs);
    r.path = joinPath(segs);
    r.segs = segs;
    return r;
  };

  // Для cd: путь должен быть существующей, незапертой папкой.
  VFS.prototype.chdir = function (cwd, path) {
    var r = this.stat(cwd, path);
    if (r.error) return r;
    if (r.node.type !== 'dir') return { error: E.NOTDIR };
    if (r.node.locked) return { error: E.LOCKED, lockedPath: r.path };
    return { path: r.path };
  };

  VFS.prototype.list = function (cwd, path, showHidden) {
    var r = this.stat(cwd, path);
    if (r.error) return r;
    if (r.node.type === 'file') return { entries: [{ name: r.segs[r.segs.length - 1] || path, type: 'file' }] };
    if (r.node.locked) return { error: E.LOCKED, lockedPath: r.path };
    var names = Object.keys(r.node.children).sort();
    var entries = [];
    for (var i = 0; i < names.length; i++) {
      if (!showHidden && names[i].charAt(0) === '.') continue;
      entries.push({ name: names[i], type: r.node.children[names[i]].type });
    }
    return { entries: entries };
  };

  VFS.prototype.read = function (cwd, path) {
    var r = this.stat(cwd, path);
    if (r.error) return r;
    if (r.node.type === 'dir') return { error: E.ISDIR };
    return { content: r.node.content, node: r.node };
  };

  // Родитель + имя последнего сегмента — для создания.
  VFS.prototype._parentOf = function (cwd, path) {
    // "docs/" → "docs"; а "." / ".." / "a/.." — непонятно, что создавать
    path = String(path || '').replace(/\/+$/, '');
    var last = path.split('/').pop();
    if (!path || last === '.' || last === '..') return { error: path ? E.BADNAME : E.EXIST };
    var segs = this.normalize(cwd, path);
    if (!segs.length) return { error: E.EXIST };
    var name = segs[segs.length - 1];
    if (!validName(name)) return { error: E.BADNAME };
    var pr = this.walk(segs.slice(0, -1));
    if (pr.error) return pr;
    if (pr.node.type !== 'dir') return { error: E.NOTDIR };
    if (pr.node.locked) return { error: E.LOCKED };
    return { parent: pr.node, name: name };
  };

  VFS.prototype.mkdir = function (cwd, path) {
    var p = this._parentOf(cwd, path);
    if (p.error) return p;
    if (Object.prototype.hasOwnProperty.call(p.parent.children, p.name)) return { error: E.EXIST };
    p.parent.children[p.name] = dir({});
    return {};
  };

  VFS.prototype.touch = function (cwd, path) {
    var p = this._parentOf(cwd, path);
    if (p.error) return p;
    // как в bash: существующий файл или папку не трогаем
    if (Object.prototype.hasOwnProperty.call(p.parent.children, p.name)) return {};
    p.parent.children[p.name] = file('');
    return {};
  };

  VFS.prototype.write = function (cwd, path, text, append) {
    var p = this._parentOf(cwd, path);
    if (p.error) return p;
    var has = Object.prototype.hasOwnProperty.call(p.parent.children, p.name);
    var existing = has ? p.parent.children[p.name] : null;
    if (existing && existing.type === 'dir') return { error: E.ISDIR };
    if (existing && existing.readonly) return { error: 'Только для чтения' };
    if (existing && append) existing.content += text;
    else p.parent.children[p.name] = file(text);
    return {};
  };

  VFS.prototype.toJSON = function () { return JSON.stringify(this.root); };
  VFS.fromJSON = function (json) {
    try {
      var t = JSON.parse(json);
      if (t && t.type === 'dir' && t.children) return new VFS(t);
    } catch (e) { /* битые данные — начинаем заново */ }
    return null;
  };

  var api = { VFS: VFS, seedTree: seedTree, dir: dir, file: file, HOME: HOME, ERR: E };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VFSLib = api;
})(this);
