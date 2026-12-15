// parser.js — строка ввода → токены. Чистая функция, без DOM и без ФС.
(function (root) {
  'use strict';

  function isSpace(ch) {
    return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
  }

  /**
   * parse(line) → { ok:true, tokens:[], redirect:null|{mode,target} }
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
        if (line[i + 1] === '>') { tokens.push({ text: '>>', op: true }); i++; }
        else tokens.push({ text: '>', op: true });
        continue;
      }
      cur += ch; inToken = true;
    }

    if (state === 'single') return { ok: false, error: "незакрытая кавычка '" };
    if (state === 'double') return { ok: false, error: 'незакрытая кавычка "' };
    push();

    // Перенаправление: допускается одно, в самом конце: ... > target
    var redirect = null;
    var opIndex = -1;
    for (var j = 0; j < tokens.length; j++) {
      if (tokens[j].op) {
        if (opIndex !== -1) return { ok: false, error: 'поддерживается только одно перенаправление' };
        opIndex = j;
      }
    }
    if (opIndex !== -1) {
      var target = tokens[opIndex + 1];
      if (!target || target.op) return { ok: false, error: 'после ' + tokens[opIndex].text + ' нужно имя файла' };
      if (opIndex + 2 !== tokens.length) return { ok: false, error: 'перенаправление должно быть в конце команды' };
      if (opIndex === 0) return { ok: false, error: 'нет команды перед ' + tokens[opIndex].text };
      redirect = { mode: tokens[opIndex].text === '>>' ? 'append' : 'write', target: target.text };
      tokens = tokens.slice(0, opIndex);
    }

    return {
      ok: true,
      tokens: tokens.map(function (t) { return t.text; }),
      redirect: redirect
    };
  }

  var api = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VParser = api;
})(this);
