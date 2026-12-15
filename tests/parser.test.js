const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../src/parser.js');

const toks = (s) => {
  const r = parse(s);
  assert.equal(r.ok, true, 'ожидали успешный разбор: ' + JSON.stringify(r));
  return r.tokens;
};

test('пустой ввод → пустой список токенов', () => {
  assert.deepEqual(toks(''), []);
  assert.deepEqual(toks('     '), []);
  assert.deepEqual(toks('\t \t'), []);
});

test('лишние пробелы схлопываются', () => {
  assert.deepEqual(toks('   ls    -a     docs   '), ['ls', '-a', 'docs']);
  assert.deepEqual(toks('cd\t..'), ['cd', '..']);
});

test('двойные кавычки склеивают слова (echo "hello world")', () => {
  assert.deepEqual(toks('echo "hello world"'), ['echo', 'hello world']);
  assert.deepEqual(toks('echo "  много   пробелов  "'), ['echo', '  много   пробелов  ']);
});

test('одинарные кавычки: всё буквально, включая " и \\', () => {
  assert.deepEqual(toks(`echo 'a "b" c'`), ['echo', 'a "b" c']);
  assert.deepEqual(toks(`echo 'C:\\temp'`), ['echo', 'C:\\temp']);
});

test('экранирование: \\" внутри двойных и \\пробел снаружи', () => {
  assert.deepEqual(toks('echo "say \\"hi\\""'), ['echo', 'say "hi"']);
  assert.deepEqual(toks('cat my\\ file.txt'), ['cat', 'my file.txt']);
});

test('кавычки посреди слова склеиваются с соседями', () => {
  assert.deepEqual(toks('echo ab"c d"e'), ['echo', 'abc de']);
});

test('пустые кавычки дают пустой аргумент', () => {
  assert.deepEqual(toks('echo ""'), ['echo', '']);
  assert.deepEqual(toks("echo '' x"), ['echo', '', 'x']);
});

test('незакрытая кавычка — ошибка, а не тихая порча', () => {
  const r1 = parse('echo "abc');
  assert.equal(r1.ok, false);
  assert.match(r1.error, /незакрытая кавычка "/);
  const r2 = parse("echo 'abc");
  assert.equal(r2.ok, false);
});

test('перенаправление > и >>', () => {
  const r = parse('echo hello world > out.txt');
  assert.deepEqual(r.tokens, ['echo', 'hello', 'world']);
  assert.deepEqual(r.redirect, { mode: 'write', target: 'out.txt' });

  const r2 = parse('echo x >>log.txt');
  assert.deepEqual(r2.tokens, ['echo', 'x']);
  assert.deepEqual(r2.redirect, { mode: 'append', target: 'log.txt' });
});

test('> внутри слова — обычный символ', () => {
  const r = parse('echo a>b');
  assert.deepEqual(r.tokens, ['echo', 'a>b']);
  assert.equal(r.redirect, null);
});

test('> внутри кавычек — обычный текст', () => {
  const r = parse('echo "a > b"');
  assert.deepEqual(r.tokens, ['echo', 'a > b']);
  assert.equal(r.redirect, null);
});

test('битое перенаправление — понятная ошибка', () => {
  assert.equal(parse('echo hi >').ok, false);
  assert.equal(parse('echo hi > a b').ok, false);
  assert.equal(parse('> a').ok, false);
});

test('HTML в аргументах сохраняется как текст, парсер его не трогает', () => {
  assert.deepEqual(toks('echo <script>alert(1)</script>'), ['echo', '<script>alert(1)</script>']);
});
