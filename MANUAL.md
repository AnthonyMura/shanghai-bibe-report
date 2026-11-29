# Как этот сайт устроен и как собирать его без AI-агента

Для человека с Python-бэкграундом. Термины веб-разработки поясняются по ходу.

## 1. Общая архитектура: это не «программа», это датасет + рендерер

Сайт статический: никакого сервера, базы данных, сборки (webpack/npm) и зависимостей.
GitHub Pages — это просто CDN для папки репозитория: что лежит в `main`, то отдаётся
по HTTPS через 1–2 минуты после `git push`.

Ментальная модель из data science:

    data/web/data.json   →  датасет (chapters → groups(stops) → photos)
    assets/app.js        →  рендерер: читает датасет и генерирует HTML
    index.html           →  шаблон + стили + тексты интерфейса
    data/web/media/      →  артефакты (jpg 400px thumbs, 1600px full, mp4)

Язык страницы: HTML = структура (как XML), CSS = оформление, JavaScript = логика.
JS здесь «ванильный» (без фреймворков), написан как обычный скрипт на ~150 строк;
синтаксис отличается от Python, но идеи те же: функции, словари (объекты), списки.

## 2. Карта

- `vendor/leaflet/` — библиотека Leaflet (как matplotlib, но для карт), лежит локально.
- Тайлы (плитки карты) тянутся живьём с серверов Gaode/autonavi — альтернатива Google
  в Китае. Единственный внешний ресурс в рантайме.
- Китай смещает координаты на ~300–600 м ( datum GCJ-02 против спутникового WGS-84).
  Поэтому в `app.js` есть функция `gcj()`: конвертирует GPS из EXIF перед отрисовкой.

## 3. Локальный запуск

Нужен только Python (fetch не работает с `file://`, нужен HTTP-сервер):

    cd shanghai-report
    python3 -m http.server 8899
    # открыть http://localhost:8899

Всё. Перезагрузка страницы (Cmd+R) подхватывает любые правки файлов.

## 4. Что где редактировать

| Задача | Файл |
|---|---|
| Подписи/названия мест, описания остановок (EN и RU) | `data/web/data.json` |
| Порядок групп/фото, layout | `data/web/data.json` |
| Тексты интерфейса («НА ЭТОЙ СТРАНИЦЕ» и т.п.) | `index.html`, функция `T(en, ru)` |
| Цвета/шрифты | `assets/base.css`, `<style>` в `index.html` |
| Логика (лайтбокс, карта, переключатель языка) | `assets/app.js` |

`data.json` — обычный JSON, правится любым редактором или Питоном:

```python
import json
d = json.load(open('data/web/data.json'))
for ch in d['chapters']:
    for g in ch['groups']:
        for p in g['photos']:
            if p['jpg'].endswith('img_8438.jpg'):
                p['place'] = 'New place name'
                p['place_ru'] = 'Новое название'
json.dump(d, open('data/web/data.json', 'w'), ensure_ascii=False, indent=1)
```

Поля фото: `place`/`place_ru` — подпись; `time` — метка времени; `ar` — пропорция
«ширина/высота» (нужна, чтобы страница не прыгала при подгрузке; для портретных
снимков — вертикальная, например `"3/4"`). Layout группы (`groups[].layout`):
`single` = одно фото, `angles` = два фото одного объекта, `grid` = сетка N штук,
`video` = плеер. `single` показывает ТОЛЬКО первое фото группы — если фото «исчезло»,
скорее всего виноват layout.

## 5. Пайплайн фото (HEIC → сайт)

Оригиналы лежат в `raw/*.HEIC` (iPhone). Формат пути = id: `IMG_8438.HEIC` →
`img_8438` → `data/web/media/full/img_8438.jpg` + `media/thumbs/img_8438.jpg`.

Добавить одно фото (macOS, без установки чего-либо):

```bash
# 1) конвертация: полная версия ~1600px, превью 400px (quality 82 ≈ остальным)
sips -s format jpeg -s formatOptions 82 --resampleWidth 1600 raw/IMG_9001.HEIC \
     --out data/web/media/full/img_9001.jpg
sips -s format jpeg -s formatOptions 82 --resampleHeightWidthMax 400 raw/IMG_9001.HEIC \
     --out data/web/media/thumbs/img_9001.jpg
```

Важно про `sips`: он НЕ поворачивает пиксели, а переносит тег EXIF Orientation —
браузер сам довернёт. НЕ пересохраняйте файлы PIL/Pandas-картинками «на всякий
случай»: `Image.open(...).save()` без `ImageOps.exif_transpose()` теряет ориентацию,
и фото на сайте ляжет набок (именно так сломались 8438/8512/8471).

Затем запись в `data.json` (см. п.4) в нужную группу: `file`, `time`, `place`,
`place_ru`, `jpg`, `thumb`, `ar`. `ar` возьмите из реальных размеров превью с учётом
тега ориентации (теги 5–8 меняют местами ширину и высоту):

```python
from PIL import Image
im = Image.open('data/web/media/thumbs/img_9001.jpg')
w, h = im.size
if im.getexif().get(274, 1) in (5, 6, 7, 8):
    w, h = h, w
ar = f"{w}/{h}"
```

## 6. Деплой

    git add data/web/data.json data/web/media/... index.html assets/...
    git commit -m "what changed"
    git push origin main
    # через 60–90 сек изменения на https://anthonymura.github.io/shanghai-bibe-report/

Кэш браузера/CDN иногда держит старые файлы 1–2 минуты; `Cmd+Shift+R` или `?v=123`
в адресе сбрасывают.

## 7. Чего НЕ делать

- Не запускайте `tools/build_data.py` — он пересобирает `data.json` из сырых
  метаданных с нуля и затирает ручные правки (подписи, layout, `ar`).
  Правьте `data.json` питоном, как в п.4.
- Не трогайте `vendor/` (это vendored Leaflet) и `.dsh/` (служебная папка агента,
  в git не попадает).
- `data/metadata.json`, `data/captions.json`, `data/*.json` — рабочие файлы
  пайплайна, сайту не нужны (кроме `data/web/*`).
- В `raw/` нет IMG_8499/8504 — они не восстанавливаются, не ищите.

## 8. Инструменты в `tools/` (справочно)

- `extract.py` — вытащить EXIF/GPS из HEIC → `metadata.json`
- `optimize.py` — исходная генерация thumbs/full (то же, что `sips` команды выше)
- `geocode.py` — адреса по GPS
- `contact_sheet.py` — контактный лист превью для просмотра архива
- `build_data.py` — первая сборка data.json (см. «чего не делать»)

## 9. Стек одной строкой

HTML5 + CSS3 + vanilla JavaScript (ES modules не используются) · Leaflet 1.9
(vendored) · тайлы Gaode · GitHub Pages (статик-хостинг) · `sips`/Python 3 для
медиа-пайплайна · git как единственный «CI».
