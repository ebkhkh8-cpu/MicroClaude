"""Training examples that teach the models to draw with commands and to write small HTML programs.
The app has no ready pictures or games: whatever it shows, the model has to write itself."""
import random

# canvas 400x300; commands: фон C | круг X Y R C | рект X Y W H C | треуг X1 Y1 X2 Y2 X3 Y3 C | линия X1 Y1 X2 Y2 C
COLORS = {"красный": "красный", "синий": "синий", "зеленый": "зеленый", "желтый": "желтый", "белый": "белый", "черный": "черный",
          "оранжевый": "оранжевый", "розовый": "розовый", "фиолетовый": "фиолетовый", "серый": "серый", "коричневый": "коричневый", "голубой": "голубой"}
ACC = {c: c[:-2] + ("ий" if c.endswith("ий") else c[-2:]) for c in COLORS}  # "красный круг"
FEM = {c: c[:-2] + ("юю" if c == "синий" else "ую") for c in COLORS}

def c(x, y, r, col): return f"круг {x} {y} {r} {col}"
def q(x, y, w, h, col): return f"рект {x} {y} {w} {h} {col}"
def t(a, b, d, e, f, g, col): return f"треуг {a} {b} {d} {e} {f} {g} {col}"
def l(a, b, d, e, col): return f"линия {a} {b} {d} {e} {col}"

# name in "нарисуй ..." form -> commands around column x
GROUND = {
    "дом": lambda x: [q(x-50, 170, 100, 80, "оранжевый"), t(x-60, 170, x, 115, x+60, 170, "коричневый"), q(x-12, 205, 26, 45, "черный"), q(x-40, 185, 20, 20, "желтый")],
    "елку": lambda x: [q(x-8, 225, 16, 25, "коричневый"), t(x-55, 225, x, 165, x+55, 225, "зеленый"), t(x-45, 185, x, 130, x+45, 185, "зеленый"), t(x-35, 148, x, 100, x+35, 148, "зеленый")],
    "дерево": lambda x: [q(x-9, 180, 18, 70, "коричневый"), c(x, 160, 42, "зеленый")],
    "снеговика": lambda x: [c(x, 222, 30, "белый"), c(x, 177, 22, "белый"), c(x, 142, 16, "белый"), t(x, 140, x+22, 145, x, 149, "оранжевый"), c(x-6, 136, 2, "черный"), c(x+6, 136, 2, "черный")],
    "кота": lambda x: [c(x, 215, 34, "оранжевый"), t(x-30, 200, x-34, 160, x-6, 184, "оранжевый"), t(x+30, 200, x+34, 160, x+6, 184, "оранжевый"), c(x-12, 208, 4, "черный"), c(x+12, 208, 4, "черный"), t(x-5, 222, x+5, 222, x, 228, "розовый")],
    "машину": lambda x: [q(x-60, 215, 120, 28, "красный"), q(x-30, 192, 60, 25, "голубой"), c(x-35, 245, 13, "черный"), c(x+35, 245, 13, "черный")],
    "цветок": lambda x: [l(x, 250, x, 205, "зеленый"), c(x-13, 200, 11, "розовый"), c(x+13, 200, 11, "розовый"), c(x, 188, 11, "розовый"), c(x, 212, 11, "розовый"), c(x, 200, 8, "желтый")],
    "крабика": lambda x: [q(x-44, 190, 88, 48, "оранжевый"), q(x-60, 206, 16, 16, "оранжевый"), q(x+44, 206, 16, 16, "оранжевый"), q(x-36, 238, 10, 14, "оранжевый"), q(x-14, 238, 10, 14, "оранжевый"), q(x+4, 238, 10, 14, "оранжевый"), q(x+26, 238, 10, 14, "оранжевый"), q(x-28, 200, 8, 16, "черный"), q(x+20, 200, 8, 16, "черный")],
    "гору": lambda x: [t(x-90, 250, x, 110, x+90, 250, "серый"), t(x-22, 144, x, 110, x+22, 144, "белый")],
    "человечка": lambda x: [c(x, 160, 18, "розовый"), l(x, 178, x, 220, "черный"), l(x, 190, x-25, 210, "черный"), l(x, 190, x+25, 210, "черный"), l(x, 220, x-18, 250, "черный"), l(x, 220, x+18, 250, "черный")],
}
SKY = {
    "солнце": lambda x: [c(x, 55, 32, "желтый")],
    "луну": lambda x: [c(x, 55, 28, "белый"), c(x+12, 47, 24, "синий")],
    "облако": lambda x: [c(x-28, 70, 20, "белый"), c(x, 58, 28, "белый"), c(x+28, 72, 20, "белый"), q(x-28, 70, 56, 22, "белый")],
    "звезду": lambda x: [t(x, 30, x-18, 65, x+18, 65, "желтый"), t(x, 77, x-18, 42, x+18, 42, "желтый")],
}
ASKS = ["нарисуй", "Нарисуй", "нарисуй пожалуйста", "нарисуй мне", "сделай картинку:", "сделай рисунок:", "хочу картинку", "давай нарисуем", "можешь нарисовать"]
SAY = ["Рисую:", "Вот рисунок:", "Готово:", "Держи:"]

def scene():
    sky = random.sample(list(SKY), random.choice([0, 0, 1, 1, 2]))
    if "луну" in sky and "солнце" in sky: sky.remove("солнце")
    ground = random.sample(list(GROUND), random.choice([0, 1, 1, 1, 2, 2, 3] if sky else [1, 1, 2]))
    ground = ground or ([] if sky else ["дом"])
    ground = ground[:3 - max(0, len(sky) - 1)]
    night = "луну" in sky or (not sky and random.random() < 0.15)
    cmds = ["фон " + ("синий" if night else "голубой"), q(0, 250, 400, 50, "белый" if random.random() < 0.3 else "зеленый")]
    for name, x in zip(sky, random.sample([70, 200, 330], len(sky))): cmds += SKY[name](x)
    for name, x in zip(ground, random.sample([80, 200, 320], len(ground))): cmds += GROUND[name](x)
    names = ground + sky
    random.shuffle(names)
    what = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " и " + names[-1]
    return what, cmds

def shapes():
    spots = {"в центре": (200, 150), "слева": (80, 150), "справа": (320, 150), "вверху": (200, 60), "внизу": (200, 240)}
    words, cmds = [], []
    back = random.choice(["белый", "белый", "черный"])
    cmds.append("фон " + back)
    for where in random.sample(list(spots), random.choice([1, 1, 2, 3])):
        x, y = spots[where]
        col = random.choice([k for k in COLORS if k != back])
        size = random.choice([("", 40), ("", 40), ("большой ", 65), ("маленький ", 20)])
        kind = random.choice(["круг", "квадрат", "треугольник", "линию"])
        r = size[1]
        word = (size[0].replace("ой ", "ую ").replace("ий ", "ую ") + FEM[col]) if kind == "линию" else size[0] + col
        words.append(f"{word} {kind} {where}")
        cmds.append(c(x, y, r, col) if kind == "круг" else q(x-r, y-r, 2*r, 2*r, col) if kind == "квадрат" else
                    t(x-r, y+r, x, y-r, x+r, y+r, col) if kind == "треугольник" else l(x-r, y, x+r, y, col))
    return " и ".join(words), cmds

def draw_example():
    what, cmds = scene() if random.random() < 0.65 else shapes()
    return [(f"{random.choice(ASKS)} {what}", f"{random.choice(SAY)}\n```draw\n" + "\n".join(cmds) + "\n```")]

# ---------- small programs ----------
def page(body, script, style=""):
    return ("<!doctype html>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width\">\n"
            + (f"<style>{style}</style>\n" if style else "") + body + "\n<script>\n" + script + "\n</script>")

def hue(): return random.choice(["red", "blue", "green", "orange", "purple", "crimson", "teal"])
def canvas(): return '<canvas id="c" width="300" height="400" style="background:#111"></canvas>'
CTX = "const c=document.getElementById('c'),g=c.getContext('2d');\n"

PROGRAMS = [
    (["счетчик", "кликер", "игру кликер", "кнопку которая считает нажатия"], lambda: page(
        '<h1 id="n">0</h1>\n<button onclick="add()">Жми</button>',
        "let n=0;\nfunction add(){\n  n++;\n  document.getElementById('n').textContent=n;\n}", f"body{{text-align:center}}button{{font-size:40px;color:{hue()}}}")),
    (["кнопку которая меняет цвет фона", "страницу со сменой цвета"], lambda: page(
        '<button onclick="paint()">Сменить цвет</button>',
        "function paint(){\n  const h=Math.random()*360;\n  document.body.style.background='hsl('+h+',70%,60%)';\n}", "button{font-size:30px}")),
    (["игру поймай круг", "игру нажми на круг", "игру кликни по шарику"], lambda: page(
        '<h2 id="s">0</h2>\n<div id="d"></div>',
        "let s=0;const d=document.getElementById('d');\nfunction move(){\n  d.style.left=Math.random()*80+'vw';\n  d.style.top=10+Math.random()*75+'vh';\n}\nd.onclick=()=>{\n  document.getElementById('s').textContent=++s;\n  move();\n};\nmove();\nsetInterval(move,1200);",
        f"#d{{position:absolute;width:60px;height:60px;border-radius:50%;background:{hue()}}}")),
    (["игру угадай число", "угадайку"], lambda: page(
        '<h2 id="t">Угадай число от 1 до 100</h2>\n<input id="i" type="number">\n<button onclick="go()">Проверить</button>',
        "const x=1+Math.floor(Math.random()*100);\nfunction go(){\n  const v=+document.getElementById('i').value;\n  document.getElementById('t').textContent=\n    v<x?'Больше':v>x?'Меньше':'Угадал!';\n}")),
    (["кубик", "игральный кубик", "игру с кубиком"], lambda: page(
        '<div id="d">?</div>\n<button onclick="roll()">Бросить</button>',
        "function roll(){\n  const n=1+Math.floor(Math.random()*6);\n  document.getElementById('d').textContent=n;\n}", f"body{{text-align:center}}#d{{font-size:120px;color:{hue()}}}")),
    (["секундомер", "таймер"], lambda: page(
        '<h1 id="t">0.0</h1>\n<button onclick="start()">Старт</button>\n<button onclick="stop()">Стоп</button>',
        "let n=0,id;\nfunction start(){\n  clearInterval(id);\n  id=setInterval(()=>{\n    n++;\n    document.getElementById('t').textContent=(n/10).toFixed(1);\n  },100);\n}\nfunction stop(){clearInterval(id)}")),
    (["список дел", "список покупок", "заметки"], lambda: page(
        '<input id="i">\n<button onclick="add()">Добавить</button>\n<ul id="u"></ul>',
        "function add(){\n  const i=document.getElementById('i');\n  if(!i.value)return;\n  const li=document.createElement('li');\n  li.textContent=i.value;\n  li.onclick=()=>li.remove();\n  document.getElementById('u').append(li);\n  i.value='';\n}")),
    (["прыгающий мяч", "анимацию с мячиком", "летающий шарик"], lambda: page(
        canvas(), CTX + f"let x=50,y=50,dx={random.randint(2,5)},dy={random.randint(2,5)};\nfunction loop(){{\n  x+=dx;y+=dy;\n  if(x<10||x>290)dx=-dx;\n  if(y<10||y>390)dy=-dy;\n  g.clearRect(0,0,300,400);\n  g.fillStyle='{hue()}';\n  g.beginPath();g.arc(x,y,10,0,7);g.fill();\n  requestAnimationFrame(loop);\n}}\nloop();")),
    (["игру лови мяч", "игру с платформой", "игру поймай шарик платформой"], lambda: page(
        canvas(), CTX + f"let p=150,x=150,y=0,s=0;\nc.onpointermove=e=>p=e.offsetX;\nfunction loop(){{\n  y+={random.randint(3,5)};\n  if(y>380){{\n    s=Math.abs(x-p)<40?s+1:0;\n    y=0;x=20+Math.random()*260;\n  }}\n  g.clearRect(0,0,300,400);\n  g.fillStyle='{hue()}';\n  g.fillRect(p-35,385,70,10);\n  g.fillRect(x-8,y-8,16,16);\n  g.fillText('Счет '+s,10,20);\n  requestAnimationFrame(loop);\n}}\nloop();")),
    (["игру змейка", "змейку"], lambda: page(
        '<canvas id="c" width="300" height="300"></canvas>\n<button onclick="d=(d+1)%4">Поворот</button>',
        f"g=c.getContext('2d');b=[[5,5]];d=0;f=[9,9];\nsetInterval(()=>{{\n [x,y]=b[0];\n h=[(x+[1,0,14,0][d])%15,(y+[0,1,0,14][d])%15];\n b.unshift(h);\n h+''==f?f=[Math.random()*15|0,Math.random()*15|0]:b.pop();\n g.clearRect(0,0,300,300);\n [f,...b].map(p=>g.fillRect(p[0]*20,p[1]*20,18,18))\n}},{random.choice([150,200])})")),
    (["калькулятор"], lambda: page(
        '<input id="i" placeholder="2+2">\n<button onclick="go()">=</button>\n<h2 id="r"></h2>',
        "function go(){\n  const t=document.getElementById('i').value;\n  if(!/^[0-9+\\-*/(). ]+$/.test(t))return;\n  document.getElementById('r').textContent=eval(t);\n}")),
    (["сайт про котов", "страницу о себе", "простой сайт", "страницу про космос", "сайт про игры"], lambda: page(
        '<h1>Мой сайт</h1>\n<p>Привет! Это моя страница.</p>\n<button onclick="hi()">Нажми меня</button>', "function hi(){alert('Привет!')}",
        f"body{{font-family:sans-serif;text-align:center}}h1{{color:{hue()}}}")),
]
CODE_ASKS = ["сделай {}", "напиши {}", "сделай {} на html", "напиши код: {}", "создай {}", "сделай {} в zip файле", "сделай {} можешь использовать хтмл и джава", "запили {}", "хочу {}"]

def code_example():
    names, make = random.choice(PROGRAMS)
    return [(random.choice(CODE_ASKS).format(random.choice(names)), "Вот код:\n```html\n" + make() + "\n```")]

def examples(n_draw=14000, n_code=7000):
    return [draw_example() for _ in range(n_draw)] + [code_example() for _ in range(n_code)]
