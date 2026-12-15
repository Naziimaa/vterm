// parser.js — строка ввода → токены. Чистая функция, без DOM и без ФС.
(function (root) {
  'use strict';

  function isSpace(ch) {
    return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
  }

  /**
   * parse(line) → { ok:true, steps:[{ op:null|';'|'&&'|'||', pipeline:[{tokens, redirect}] }],
   *                   tokens, redirect }   ← tokens/redirect первой команды, для простого случая
   *             | { ok:false, error:string }
   */
  function parse(line) {
    if (typeof line !== 'string') line = String(line == null ? '' : line);

    // Каждый токен: { text, quoted } — quoted нужен, чтобы отличить > от ">"
    var tokens = [];
    var cur = '';
    var inToken = false;   // нужен, чтобы "" дал пустой аргумент
    var curQuoted = false;
    var state = 'normal';  // normal | single | double

    function push() {
      if (inToken) tokens.push({ text: cur, quoted: curQuoted });
      cur = ''; inToken = false; curQuoted = false;
    }

    for (var i = 0; i < line.length; i++) {
      var ch = line[i];

      if (state === 'single') {
        if (ch === "'") state = 'normal';
        else cur += ch;
        continue;
      }

      if (state === 'double') {
        if (ch === '"') { state = 'normal'; continue; }
        if (ch === '\\' && i + 1 < line.length && (line[i + 1] === '"' || line[i + 1] === '\\')) {
          cur += line[++i];
          continue;
        }
        cur += ch;
        continue;
      }

      // state === 'normal'
      if (isSpace(ch)) { push(); continue; }
      if (ch === "'") { state = 'single'; inToken = true; curQuoted = true; continue; }
      if (ch === '"') { state = 'double'; inToken = true; curQuoted = true; continue; }
      if (ch === '\\') {
        if (i + 1 < line.length) { cur += line[++i]; inToken = true; curQuoted = true; }
        continue; // одинокий \ в конце строки просто игнорируем
      }
      // > — оператор, только если начинает новое слово: "echo hi > f", "echo hi >f".
      // Внутри слова (<b>жирный</b>) это обычный символ — иначе HTML ломал бы разбор.
      if (ch === '>' && !inToken) {
        if (line[i + 1] === '>') { tokens.push({ text: '>>', op: 'redir' }); i++; }
        else tokens.push({ text: '>', op: 'redir' });
        continue;
      }
      // Цепочки и конвейер: ; && || |  (одиночный & — обычный символ: "Tom&Jerry")
      if (ch === ';' || ch === '|' || (ch === '&' && line[i + 1] === '&')) {
        push();
        if ((ch === '|' || ch === '&') && line[i + 1] === ch) { tokens.push({ text: ch + ch, op: 'chain' }); i++; }
        else tokens.push({ text: ch, op: ch === '|' ? 'pipe' : 'chain' });
        continue;
      }
      cur += ch; inToken = true;
    }

    if (state === 'single') return { ok: false, error: "незакрытая кавычка '" };
    if (state === 'double') return { ok: false, error: 'незакрытая кавычка "' };
    push();

    // Делим на шаги (по ; && ||), шаги — на команды конвейера (по |).
    var steps = [], pipeline = [], current = [], nextOp = null;
    function endCommand(opText) {
      if (!current.length) return 'пустая команда перед ' + opText;
      var c = command(current);
      if (c.error) return c.error;
      pipeline.push(c);
      current = [];
      return null;
    }
    for (var k = 0; k < tokens.length; k++) {
      var t = tokens[k], e;
      if (t.op === 'pipe') {
        if ((e = endCommand('|'))) return { ok: false, error: e };
      } else if (t.op === 'chain') {
        if ((e = endCommand(t.text))) return { ok: false, error: e };
        steps.push({ op: nextOp, pipeline: pipeline });
        pipeline = []; nextOp = t.text;
      } else current.push(t);
    }
    if (current.length) {
      var e2 = endCommand('');
      if (e2) return { ok: false, error: e2 };
    } else if (pipeline.length) return { ok: false, error: 'после | нужна команда' };
    else if (nextOp && nextOp !== ';') return { ok: false, error: 'после ' + nextOp + ' нужна команда' };
    if (pipeline.length) steps.push({ op: nextOp, pipeline: pipeline });

    // перенаправление в середине конвейера бессмысленно — запрещаем явно
    for (var s1 = 0; s1 < steps.length; s1++) {
      var pl = steps[s1].pipeline;
      for (var s2 = 0; s2 < pl.length - 1; s2++) {
        if (pl[s2].redirect) return { ok: false, error: 'перенаправление > можно только в последней команде конвейера' };
      }
    }

    // Совместимость: tokens/redirect первой команды — для простого случая
    var first = steps.length ? steps[0].pipeline[0] : { tokens: [], redirect: null };
    return { ok: true, tokens: first.tokens, redirect: first.redirect, steps: steps };
  }

  // Одна команда: слова + не больше одного перенаправления в конце.
  function command(toks) {
    var redirect = null, opIndex = -1;
    for (var j = 0; j < toks.length; j++) {
      if (toks[j].op) {
        if (opIndex !== -1) return { error: 'поддерживается только одно перенаправление' };
        opIndex = j;
      }
    }
    if (opIndex !== -1) {
      var target = toks[opIndex + 1];
      if (!target || target.op) return { error: 'после ' + toks[opIndex].text + ' нужно имя файла' };
      if (opIndex + 2 !== toks.length) return { error: 'перенаправление должно быть в конце команды' };
      if (opIndex === 0) return { error: 'нет команды перед ' + toks[opIndex].text };
      redirect = { mode: toks[opIndex].text === '>>' ? 'append' : 'write', target: target.text };
      toks = toks.slice(0, opIndex);
    }
    return { tokens: toks.map(function (t) { return t.text; }), redirect: redirect };
  }

  var api = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VParser = api;
})(this);
