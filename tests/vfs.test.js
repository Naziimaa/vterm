const test = require('node:test');
const assert = require('node:assert/strict');
const { VFS } = require('../src/vfs.js');

const fresh = () => new VFS();

test('cd ../../.. не уходит выше корня', () => {
  const fs = fresh();
  assert.equal(fs.chdir('/home/guest', '../../../../..').path, '/');
  assert.equal(fs.chdir('/', '..').path, '/');
  assert.equal(fs.chdir('/', '../../etc').path, '/etc');
});

test('нормализация: ., лишние слэши, ~', () => {
  const fs = fresh();
  assert.equal(fs.chdir('/', '//home///guest/./').path, '/home/guest');
  assert.equal(fs.chdir('/etc', '~').path, '/home/guest');
  assert.equal(fs.chdir('/etc', '~/').path, '/home/guest');
  assert.equal(fs.chdir('/home/guest', '.').path, '/home/guest');
});

test('cd в файл — ошибка "Не является папкой"', () => {
  const r = fresh().chdir('/home/guest', 'readme.txt');
  assert.match(r.error, /Не является папкой/);
});

test('путь сквозь файл — ошибка', () => {
  const r = fresh().stat('/home/guest', 'readme.txt/x');
  assert.match(r.error, /Не является папкой/);
});

test('cat несуществующего и cat папки', () => {
  const fs = fresh();
  assert.match(fs.read('/', 'nope.txt').error, /Нет такого файла/);
  assert.match(fs.read('/', 'etc').error, /Это папка/);
  assert.match(fs.read('/home/guest', 'readme.txt').content, /help/);
});

test('mkdir: создаёт, не дублирует, требует родителя', () => {
  const fs = fresh();
  assert.deepEqual(fs.mkdir('/tmp', 'a'), {});
  assert.match(fs.mkdir('/tmp', 'a').error, /Уже существует/);
  assert.match(fs.mkdir('/tmp', 'x/y').error, /Нет такого/);
  assert.match(fs.mkdir('/tmp', '..').error, /Недопустимое/);
  assert.equal(fs.chdir('/tmp', 'a/').path, '/tmp/a');
});

test('touch не затирает существующий файл', () => {
  const fs = fresh();
  fs.touch('/home/guest', 'readme.txt');
  assert.match(fs.read('/home/guest', 'readme.txt').content, /help/);
  fs.touch('/tmp', 'new.txt');
  assert.equal(fs.read('/tmp', 'new.txt').content, '');
});

test('write / append', () => {
  const fs = fresh();
  fs.write('/tmp', 'f', 'a\n');
  fs.write('/tmp', 'f', 'b\n', true);
  assert.equal(fs.read('/tmp', 'f').content, 'a\nb\n');
  fs.write('/tmp', 'f', 'c\n');
  assert.equal(fs.read('/tmp', 'f').content, 'c\n');
  assert.match(fs.write('/', 'etc', 'x').error, /Это папка/);
});

test('ls -a показывает скрытые, обычный ls — нет', () => {
  const fs = fresh();
  fs.touch('/tmp', '.hidden');
  assert.deepEqual(fs.list('/tmp', '.', false).entries, []);
  assert.deepEqual(fs.list('/tmp', '.', true).entries.map(e => e.name), ['.hidden']);
});

test('имя __proto__ не ломает папку', () => {
  const fs = fresh();
  assert.match(fs.mkdir('/tmp', '__proto__').error, /Недопустимое/);
  assert.match(fs.read('/', 'constructor').error, /Нет такого/);
});

test('сохранение в JSON и битый JSON', () => {
  const fs = fresh();
  fs.mkdir('/tmp', 'saved');
  const back = VFS.fromJSON(fs.toJSON());
  assert.equal(back.chdir('/', '/tmp/saved').path, '/tmp/saved');
  assert.equal(VFS.fromJSON('{not json'), null);
  assert.equal(VFS.fromJSON('"str"'), null);
});
