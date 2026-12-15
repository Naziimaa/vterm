const test = require('node:test');
const assert = require('node:assert/strict');
const { VFS } = require('../src/vfs.js');
const C = require('../src/commands.js');
const Fun = require('../src/fun.js');

function mkCtx(cwd) {
  const fs = new VFS();
  Fun.seed(fs);
  return { fs, cwd: cwd || '/home/guest', history: new C.History(null) };
}
const run = (ctx, line) => C.execute(line, ctx);
const exists = (ctx, p) => !ctx.fs.stat('/', p).error;

test('rm удаляет файл; папку — только с -r', () => {
  const ctx = mkCtx();
  run(ctx, 'rm notes.txt');
  assert.equal(exists(ctx, '/home/guest/notes.txt'), false);
  run(ctx, 'mkdir d');
  assert.match(run(ctx, 'rm d').err, /Это папка.*rm -r/);
  assert.equal(run(ctx, 'rm -r d').err, undefined);
  assert.equal(exists(ctx, '/home/guest/d'), false);
});

test('rm -rf / и rm -rf .. из корня — корень не удаляется', () => {
  const ctx = mkCtx('/');
  assert.match(run(ctx, 'rm -rf /').err, /Корень не удаляется/);
  assert.match(run(ctx, 'rm -rf ../../..').err, /Нельзя трогать/);
  assert.match(run(ctx, 'rm -rf /home/..').err, /Нельзя трогать/);
  assert.match(run(ctx, 'rm -rf //').err, /Корень не удаляется/);
  assert.ok(exists(ctx, '/home/guest'));
});

test('rm . и rm .. запрещены', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'rm -r .').err, /Нельзя трогать/);
  assert.match(run(ctx, 'rm -r ..').err, /Нельзя трогать/);
});

test('нельзя удалить папку, в которой стоишь, и её родителей', () => {
  const ctx = mkCtx('/home/guest/quest/hall');
  assert.match(run(ctx, 'rm -r /home/guest/quest/hall').err, /в которой находишься/);
  assert.match(run(ctx, 'rm -r ~').err, /в которой находишься/);
  assert.match(run(ctx, 'rm -r /home').err, /в которой находишься/);
  assert.equal(run(ctx, 'pwd').out, '/home/guest/quest/hall');
});

test('rm -f молчит про несуществующее, без -f — ошибка', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'rm nope').err, /Нет такого/);
  assert.equal(run(ctx, 'rm -f nope').err, undefined);
  assert.match(run(ctx, 'rm -x nope').err, /неизвестный ключ -x/);
});

test('rm не открывает запертый сейф', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'rm -r quest/cellar/vault').err, /Заперто/);
  assert.match(run(ctx, 'rm quest/cellar/vault/treasure.txt').err, /Заперто/);
});

test('mv: переименование и перенос в папку', () => {
  const ctx = mkCtx();
  run(ctx, 'mv notes.txt todo.txt');
  assert.ok(exists(ctx, '/home/guest/todo.txt'));
  assert.equal(exists(ctx, '/home/guest/notes.txt'), false);
  run(ctx, 'mv todo.txt /tmp');
  assert.ok(exists(ctx, '/tmp/todo.txt'));
});

test('mv папки внутрь самой себя — ошибка, ничего не теряется', () => {
  const ctx = mkCtx();
  run(ctx, 'mkdir a'); run(ctx, 'mkdir a/b');
  assert.match(run(ctx, 'mv a a/b').err, /внутрь самой себя/);
  assert.match(run(ctx, 'mv a a/b/c').err, /внутрь самой себя/);
  assert.ok(exists(ctx, '/home/guest/a/b'));
});

test('mv текущей папки запрещён; mv a a — ничего не делает', () => {
  const ctx = mkCtx('/home/guest/quest');
  assert.match(run(ctx, 'mv /home/guest/quest /tmp').err, /в которой находишься/);
  assert.equal(run(ctx, 'mv start.txt start.txt').err, undefined);
  assert.ok(exists(ctx, '/home/guest/quest/start.txt'));
});

test('mv в запертый сейф нельзя', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'mv notes.txt quest/cellar/vault').err, /Заперто/);
  assert.ok(exists(ctx, '/home/guest/notes.txt'));
});

test('cp: файл копируется, копия независима', () => {
  const ctx = mkCtx();
  run(ctx, 'cp notes.txt copy.txt');
  run(ctx, 'echo changed > copy.txt');
  assert.match(run(ctx, 'cat notes.txt').out, /TODO/);
  assert.equal(run(ctx, 'cat copy.txt').out, 'changed');
});

test('cp папки: только с -r и не внутрь себя', () => {
  const ctx = mkCtx();
  assert.match(run(ctx, 'cp quest /tmp').err, /cp -r/);
  assert.equal(run(ctx, 'cp -r quest /tmp').err, undefined);
  assert.ok(exists(ctx, '/tmp/quest/hall/.dust'));
  assert.match(run(ctx, 'cp -r quest quest/hall').err, /внутрь самой себя/);
  assert.match(run(ctx, 'cp notes.txt notes.txt').err, /один и тот же/);
});

test('копия подсказки квеста не засчитывается как найденная', () => {
  const ctx = mkCtx();
  run(ctx, 'cp quest/kitchen/recipe.txt /tmp/r.txt');
  ctx.onRead = require('../src/quest.js').onRead;
  run(ctx, 'cat /tmp/r.txt');
  assert.match(run(ctx, 'quest').out, /\[ _ _ _ _ \]/);
});
