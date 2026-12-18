# Как показать проект за 5 минут

Сайт: https://naziimaa.github.io/vterm/

Перед показом введи `reset --yes`: терминал вернётся к началу.
Текст после `#` вводить не нужно, это пояснение.

## 1. Главная мысль

Терминал работает в браузере, файлы в нём ненастоящие (виртуальная ФС в памяти).
Настоящие команды он никогда не запускает, поэтому он безопасный.

## 2. Обычные команды

```
ls                          # показать файлы и папки
mkdir test                  # создать папку test
cd test                     # зайти в папку test
echo "привет мир" > a.txt   # записать текст в файл a.txt
cat a.txt                   # показать, что внутри файла
```

Стрелка ↑ возвращает прошлую команду.

## 3. Ловушки

```
echo <script>alert(1)</script>   # код не выполняется, печатается как текст
cd ../../../..                   # выше корня не уйти, остаёшься в /
cat nofile.txt                   # понятная ошибка «Нет такого файла»
echo "hello     world"           # кавычки работают, пробелы сохраняются
```

Обнови страницу (F5) и введи `history`: история сохранилась.

## 4. Фишки

```
cowsay Привет   # корова говорит твой текст
fortune         # случайная фраза
theme cyber     # тема киберпанк (ещё retro и granny)
hack            # «взлом» как в кино
```

## 5. Квест «Бабушкин сейф»

<details>
<summary>Прохождение (спойлер)</summary>

```
cd ~/quest              # зайти в игру
cat start.txt           # правила
cd hall
ls -a                   # скрытый файл .dust виден только с -a
cat .dust               # 1-я цифра
cd ../kitchen
cat recipe.txt          # 2-я цифра
cd ../attic/old/box
cat letter.txt          # 3-я цифра
cat /etc/grandma.conf   # 4-я цифра
quest                   # прогресс
cd ~/quest/cellar
unlock XXXX             # код из найденных цифр
cd vault
cat treasure.txt        # приз
grandma                 # секретная команда
```

</details>

## 6. На GitHub

* [design.md](../design.md) — план до кода
* [prompts/](../prompts/) — журнал промптов
* [tests/](../tests/) — 74 автотеста + 15 тестов в браузере
* [traps.md](traps.md) — разбор ловушек
* [xss-demo.html](https://naziimaa.github.io/vterm/docs/xss-demo.html) — живое демо XSS
