# Сборка реалистичного тела (`assets/body.glb`, `assets/muscles.png`, `assets/body.json`)

Тело и риг — MakeHuman (через MPFB), мышцы — из атласа Z-Anatomy. Исходники в репозиторий не кладутся,
они лежат в рабочей папке (ниже `WORK`, например `C:\Users\<user>\AppData\Local\BlenderWork`).

## Что нужно
- Blender 4.5 LTS (проверено на 4.5.17), запуск без интерфейса.
- MPFB 2.0.18 — https://extensions.blender.org/add-ons/mpfb/ (код GPL-3.0, ассеты MakeHuman CC0):
  `blender --command extension install-file -r user_default -e mpfb-2.0.18.zip`
- Z-Anatomy, `Z-Anatomy.zip` → `Z-Anatomy/Startup.blend` — https://github.com/Z-Anatomy/Models-of-human-anatomy
  (ветка master, коммит 5b56752, файл от 2023-05-02; CC BY-SA 4.0). Положить в `WORK/dl/zanatomy/`.

## Команды
```
blender -b --factory-startup --disable-autoexec --python 01_extract_atlas.py -- WORK/dl/zanatomy/Z-Anatomy/Startup.blend WORK/atlas_subset.blend
blender -b --factory-startup --python 02_build_body.py -- --work WORK --out ../assets --res 2048 --jpeg
```
Второй шаг идёт несколько минут. Параметры: `--res` (разрешение запекания, маска вдвое меньше при 2048), `--gain` (сила рельефа, 0.6),
`--bulge` (добавка объёма мышц, м), `--nstr` (сила карты нормалей), `--wsmooth N` (сглаживание весов плеча и таза),
`--preview` (контрольные рендеры в `WORK/debug`), `--jpeg` (текстуры в GLB в JPEG).

## Как это устроено
1. `01_extract_atlas.py` берёт из атласа левую половину мышц, костей и участков кожи (правая — зеркалом).
2. `02_build_body.py`: MPFB создаёт мужчину 184 см с ригом `game_engine`; сетка подразделяется один раз (~107 тыс. треугольников).
   Тело ставится в позу атласа, кожа атласа подгоняется к коже тела (по сегментам, затем нежёстко).
   Для каждого текселя и вершины луч идёт внутрь атласа: какая мышца под кожей и на какой глубине.
   Отсюда маска групп (`muscles.png`: R — номер группы, G — покрытие, B — «рентген» ромбовидных и разгибателей),
   рельеф (смещение вершин + карта нормалей) и цвет (кожа, шорты).
3. `03_rig_export.py` (вызывается из шага 2): глаза, кости скручивания плеча/предплечья/бедра, каноническая поза
   (руки вниз, ноги прямо — «ноль» поз прототипа), экспорт GLB. Сетка в файле — в позе привязки, поза — в узлах костей;
   `real.js` строит по ней скелет без поворотов, поэтому позы и IK прототипа работают как есть.

Лицензии результата — `../assets/CREDITS.md`.
