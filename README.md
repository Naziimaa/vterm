# vterm — собери свой терминал

Терминал в браузере с **виртуальной** файловой системой. Ничего не выполняется
по-настоящему: файлы — это объект в памяти, команды — JS-функции.

## Запуск

Откройте `index.html` в браузере двойным кликом — или, если браузер
блокирует скрипты с `file://`, запустите локальный сервер:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

и откройте http://127.0.0.1:8765

## Тесты

```bash
node --test tests/
```

Без зависимостей, нужен Node 18+.

## Что попробовать

```
help
ls -a
cat .secret
theme granny          # или retro, cyber
cowsay "привет, мир"
echo <script>alert(1)</script>     # выведется текстом
cd ../../../..        # остаётесь в /
cd ~/quest
cat start.txt         # квест «Бабушкин сейф»
```

## Документы

* [design.md](design.md) — команды, структура ФС, разбор ввода
* [prompts/](prompts/README.md) — лог промптов
* [docs/traps.md](docs/traps.md) — ловушки для разбора: XSS, пути, кавычки,
  история и анти-пример «настоящего» shell в вебе

## Структура

```
index.html, style.css
src/parser.js     строка → токены
src/vfs.js        виртуальная ФС
src/commands.js   команды уровня 1, история, выполнение, Tab
src/quest.js      мини-игра
src/fun.js        темы, загрузка, свои команды, пасхалки
src/terminal.js   DOM (только textContent)
tests/            node --test
```
