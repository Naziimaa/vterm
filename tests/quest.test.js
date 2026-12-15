const test = require('node:test');
const assert = require('node:assert/strict');
const { VFS } = require('../src/vfs.js');
const C = require('../src/commands.js');
const Fun = require('../src/fun.js');
const Q = require('../src/quest.js');

function mkCtx() {
  const fs = new VFS();
  Fun.seed(fs);
  return { fs, cwd: '/home/guest', history: new C.History(null), onLocked: Q.onLocked, onRead: Q.onRead };
}
const run = (ctx, line) => C.execute(line, ctx);

test('квест проходится только через cd, ls -a и cat', () => {
  const ctx = mkCtx();
  run(ctx, 'cd quest/hall');
  assert.doesNotMatch(run(ctx, 'ls').out, /\.dust/, 'пыль не видна обычным ls');
  assert.match(run(ctx, 'ls -a').out, /\.dust/);
  run(ctx, 'cat .dust');
  run(ctx, 'cat ../kitchen/recipe.txt');
  run(ctx, 'cd ../attic/old/box');
  run(ctx, 'cat letter.txt');
  run(ctx, 'cat /etc/grandma.conf');
  assert.match(run(ctx, 'quest').out, /\[ 7 3 9 2 \]/);

  run(ctx, 'cd ~/quest/cellar');
  assert.match(run(ctx, 'cd vault').err, /Заперто.*unlock/);
  assert.match(run(ctx, 'cat vault/treasure.txt').err, /Заперто/);
  assert.match(run(ctx, 'unlock 0000').err, /неверный код/);
  assert.ok(run(ctx, 'unlock 7392').anim);
  run(ctx, 'cd vault');
  assert.match(run(ctx, 'cat treasure.txt').out, /пирожки/);
});

test('unlock не работает вне подвала', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'unlock 7392').err, /здесь нет замка/);
});

test('нельзя создать файл внутри запертого сейфа', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'touch ~/quest/cellar/vault/hack.txt').err, /Заперто/);
  assert.match(run(ctx, 'echo x > ~/quest/cellar/vault/hack.txt').err, /Заперто/);
});

test('прогресс квеста переживает сохранение ФС в JSON', () => {
  const ctx = mkCtx();
  run(ctx, 'cat ~/quest/kitchen/recipe.txt');
  ctx.fs = VFS.fromJSON(ctx.fs.toJSON());
  assert.match(run(ctx, 'quest').out, /\[ _ 3 _ _ \]/);
});

test('пасхалки и свои команды', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'cat .secret').out, /xyzzy/);
  assert.doesNotMatch(run(ctx, 'help').out, /xyzzy/, 'секретные команды не в help');
  assert.match(run(ctx, 'cowsay "привет, мир"').out, /< привет, мир >/);
  assert.match(run(ctx, 'theme nope').err, /нет такой темы/);
  assert.match(run(ctx, 'sudo make me a sandwich').out, /🥪/);
});

test('cowsay: вывод — текст, HTML внутри не исполняется', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'cowsay <b>муу</b>').out, /<b>муу<\/b>/);
});

test('wrap переносит длинные слова', () => {
  assert.deepEqual(Fun.wrap('a'.repeat(10), 4), ['aaaa', 'aaaa', 'aa']);
});
