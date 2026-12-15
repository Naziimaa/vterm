const test = require('node:test');
const assert = require('node:assert/strict');
const fsNode = require('node:fs');
const path = require('node:path');
const { VFS } = require('../src/vfs.js');
const C = require('../src/commands.js');

function memStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
function mkCtx() {
  return { fs: new VFS(), cwd: '/home/guest', history: new C.History(memStorage()) };
}
const run = (ctx, line) => C.execute(line, ctx);

test('echo "hello world" — одним аргументом, пробелы внутри сохраняются', () => {
  const ctx = mkCtx();
  assert.equal(run(ctx, 'echo "hello   world"').out, 'hello   world');
  assert.equal(run(ctx, '   echo    a    b   ').out, 'a b');
});

test('XSS: echo <script> возвращает литеральную строку', () => {
  const ctx = mkCtx();
  assert.equal(run(ctx, 'echo <script>alert(1)</script>').out, '<script>alert(1)</script>');
  assert.equal(run(ctx, 'echo <img src=x onerror=alert(1)>').out, '<img src=x onerror=alert(1)>');
});

test('XSS: в src/ нигде нет innerHTML / outerHTML / insertAdjacentHTML / document.write / eval', () => {
  const dir = path.join(__dirname, '..', 'src');
  for (const f of fsNode.readdirSync(dir)) {
    const code = fsNode.readFileSync(path.join(dir, f), 'utf8')
      .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''); // комментарии не считаем
    assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function/, f);
  }
});

test('пустой ввод ничего не делает', () => {
  const ctx = mkCtx();
  assert.deepEqual(run(ctx, ''), {});
  assert.deepEqual(run(ctx, '    '), {});
});

test('неизвестная команда и незакрытая кавычка', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'rmrf').err, /команда не найдена/);
  assert.match(run(ctx, 'echo "oops').err, /незакрытая кавычка/);
});

test('имена вроде constructor/__proto__ не считаются командами', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'constructor').err, /не найдена/);
  assert.match(run(ctx, '__proto__').err, /не найдена/);
});

test('cd / pwd / cd ../../.. / cd в файл / cd без аргумента', () => {
  const ctx = mkCtx();
  run(ctx, 'cd ../../../../..');
  assert.equal(run(ctx, 'pwd').out, '/');
  assert.match(run(ctx, 'cd /home/guest/readme.txt').err, /cd: \/home\/guest\/readme.txt: Не является папкой/);
  assert.equal(ctx.cwd, '/', 'после ошибки cwd не меняется');
  run(ctx, 'cd');
  assert.equal(ctx.cwd, '/home/guest');
});

test('cat несуществующего / cat без аргумента / cat папки', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'cat nope.txt').err, /cat: nope.txt: Нет такого файла/);
  assert.match(run(ctx, 'cat').err, /укажи файл/);
  assert.match(run(ctx, 'cat /etc').err, /Это папка/);
});

test('mkdir + touch + ls', () => {
  const ctx = mkCtx();
  run(ctx, 'mkdir "my dir"');
  run(ctx, 'touch "my dir/a.txt"');
  assert.equal(run(ctx, 'ls "my dir"').out, 'a.txt');
  assert.match(run(ctx, 'ls').out, /my dir\//);
});

test('echo с перенаправлением пишет в файл, а не на экран', () => {
  const ctx = mkCtx();
  const r = run(ctx, 'echo "первая строка" > log.txt');
  assert.equal(r.out, undefined);
  run(ctx, 'echo вторая >> log.txt');
  assert.equal(run(ctx, 'cat log.txt').out, 'первая строка\nвторая');
  assert.match(run(ctx, 'echo x > /etc').err, /Это папка/);
});

test('history: без пустых и без подряд идущих дублей', () => {
  const h = new C.History(memStorage());
  ['ls', 'ls', '', '   ', 'pwd', 'ls'].forEach(x => h.add(x));
  assert.deepEqual(h.items, ['ls', 'pwd', 'ls']);
});

test('history: переживает "перезагрузку" (то же хранилище)', () => {
  const st = memStorage();
  const h1 = new C.History(st);
  h1.add('cd /tmp'); h1.add('ls');
  const h2 = new C.History(st);
  assert.deepEqual(h2.items, ['cd /tmp', 'ls']);
  st.setItem('vterm.history', '{битый json');
  assert.deepEqual(new C.History(st).items, []);
});

test('history: стрелки ↑/↓ и черновик', () => {
  const h = new C.History(memStorage());
  h.add('one'); h.add('two');
  assert.equal(h.up('недописано'), 'two');
  assert.equal(h.up(), 'one');
  assert.equal(h.up(), 'one', 'выше первой не уходим');
  assert.equal(h.down(), 'two');
  assert.equal(h.down(), 'недописано', 'внизу возвращается черновик');
});

test('history -c очищает', () => {
  const ctx = mkCtx();
  ctx.history.add('ls');
  run(ctx, 'history -c');
  assert.deepEqual(ctx.history.items, []);
});

test('Tab-дополнение команд и путей', () => {
  const ctx = mkCtx();
  assert.deepEqual(C.complete('hi', ctx), ['history']);
  assert.deepEqual(C.complete('cat rea', ctx), ['readme.txt']);
  assert.deepEqual(C.complete('cd /e', ctx), ['/etc/']);
});
