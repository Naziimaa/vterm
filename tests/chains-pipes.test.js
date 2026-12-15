const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../src/parser.js');
const { VFS } = require('../src/vfs.js');
const C = require('../src/commands.js');
const Fun = require('../src/fun.js');

function mkCtx() {
  const fs = new VFS();
  Fun.seed(fs);
  return { fs, cwd: '/home/guest', history: new C.History(null) };
}
const run = (ctx, line) => C.execute(line, ctx);

// ---------- парсер ----------

test('парсер: ; && || | делят строку на шаги и конвейеры', () => {
  const r = parse('cd /tmp && ls | grep a ; pwd || echo x');
  assert.equal(r.ok, true);
  assert.deepEqual(r.steps.map(s => s.op), [null, '&&', ';', '||']);
  assert.deepEqual(r.steps[1].pipeline.map(c => c.tokens), [['ls'], ['grep', 'a']]);
});

test('парсер: операторы в кавычках — обычный текст', () => {
  const r = parse('echo "a; b && c | d"');
  assert.equal(r.steps.length, 1);
  assert.deepEqual(r.tokens, ['echo', 'a; b && c | d']);
});

test('парсер: одиночный & — обычный символ', () => {
  assert.deepEqual(parse('echo Tom&Jerry').tokens, ['echo', 'Tom&Jerry']);
});

test('парсер: битые цепочки — понятные ошибки', () => {
  assert.match(parse('; ls').error, /пустая команда/);
  assert.match(parse('ls |').error, /после \| нужна команда/);
  assert.match(parse('ls && && pwd').error, /пустая команда/);
  assert.match(parse('ls &&').error, /после && нужна команда/);
  assert.match(parse('echo a > f | wc').error, /последней команде/);
  assert.equal(parse('ls ;').ok, true, 'точка с запятой в конце — можно');
});

// ---------- выполнение ----------

test('; выполняет всё по очереди', () => {
  const ctx = mkCtx();
  const r = run(ctx, 'cd /tmp ; pwd ; cd /etc ; pwd');
  assert.equal(r.out, '/tmp\n/etc');
});

test('&& останавливается на ошибке, || срабатывает только после ошибки', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'cd nope && echo не-должно').err, /Нет такого/);
  assert.equal(run(ctx, 'cd nope && echo не-должно').out, undefined);
  assert.equal(run(ctx, 'cd nope || echo запасной план').out, 'запасной план');
  assert.equal(run(ctx, 'pwd || echo лишнее').out, '/home/guest');
});

test('конвейер: cat | grep | wc', () => {
  const ctx = mkCtx();
  run(ctx, 'echo яблоко > f.txt; echo груша >> f.txt; echo яблоня >> f.txt');
  assert.equal(run(ctx, 'cat f.txt | grep ябл').out, 'яблоко\nяблоня');
  assert.equal(run(ctx, 'cat f.txt | grep ябл | wc -l').out, '2');
  assert.equal(run(ctx, 'grep -v ябл f.txt').out, 'груша');
  assert.equal(run(ctx, 'grep -n груша f.txt').out, '2:груша');
  assert.equal(run(ctx, 'cat f.txt | sort | head -n 1').out, 'груша');
  assert.equal(run(ctx, 'cat f.txt | tail -1').out, 'яблоня');
});

test('grep без совпадений — неуспех для &&', () => {
  const ctx = mkCtx();
  assert.equal(run(ctx, 'grep банан notes.txt && echo нашёл').out, undefined);
  assert.equal(run(ctx, 'grep банан notes.txt || echo нет').out, 'нет');
});

test('grep ищет подстроку, а не регулярку: спецсимволы безопасны', () => {
  const ctx = mkCtx();
  run(ctx, 'echo "цена (a+)+ $" > p.txt');
  assert.equal(run(ctx, 'grep "(a+)+" p.txt').out, 'цена (a+)+ $');
  assert.equal(run(ctx, 'grep -i ЦЕНА p.txt').out, 'цена (a+)+ $');
});

test('конвейер + перенаправление в конце', () => {
  const ctx = mkCtx();
  run(ctx, 'ls -a | grep txt > list.txt');
  assert.equal(run(ctx, 'cat list.txt').out, 'notes.txt\nreadme.txt');
  assert.match(run(ctx, 'ls').out, /notes.txt  quest\/  readme.txt/, 'на экране — в одну строку');
  assert.equal(run(ctx, 'ls -a | wc -l').out, '5'); // .secret notes.txt quest/ readme.txt list.txt
});

test('uniq и sort -r', () => {
  const ctx = mkCtx();
  run(ctx, 'echo b > u; echo b >> u; echo a >> u');
  assert.equal(run(ctx, 'uniq u').out, 'b\na');
  assert.equal(run(ctx, 'sort -r u | uniq').out, 'b\na');
});

test('команды конвейера без входа — подсказка, а не зависание', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'grep x').err, /передай текст через \|/);
  assert.match(run(ctx, 'wc').err, /передай текст через \|/);
  assert.match(run(ctx, 'head -n').err, /нужно число/);
});

test('ошибка в середине конвейера видна, конвейер продолжается', () => {
  const ctx = mkCtx();
  const r = run(ctx, 'cat nope | wc -l');
  assert.match(r.err, /cat: nope/);
  assert.equal(r.out, '0');
});

test('XSS через конвейер тоже остаётся текстом', () => {
  const ctx = mkCtx();
  assert.equal(run(ctx, 'echo "<img src=x onerror=alert(1)>" | grep img').out, '<img src=x onerror=alert(1)>');
});

test('Tab после | дополняет команды', () => {
  const ctx = mkCtx();
  assert.deepEqual(C.complete('cat notes.txt | gr', ctx), ['grep']);
  assert.deepEqual(C.complete('ls && cat rea', ctx), ['readme.txt']);
});
