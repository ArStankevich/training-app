# Credits — realistic body (`body.glb`, `muscles.png`) and muscle figure (`muscles.glb`, `muscles_hi.glb`, `muscles.json`)

The files in this folder are a derived work and are distributed under
**Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)** —
https://creativecommons.org/licenses/by-sa/4.0/

Sources:

- **Body mesh, skeleton and skin weights** — MakeHuman / MPFB 2.0.18 (base mesh, macro targets, `game_engine` rig).
  MakeHuman assets are released under CC0. https://static.makehumancommunity.org/ · https://extensions.blender.org/add-ons/mpfb/
- **Muscle outlines and surface relief** — derived from "Z-Anatomy — The libre 3D atlas of anatomy", CC BY-SA 4.0.
  Authors of the human model: Kousaku Okubo, Gauthier Kervyn. https://www.z-anatomy.com/ · https://github.com/Z-Anatomy/Models-of-human-anatomy
- Z-Anatomy is itself based on **"BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International"**.
  https://dbarchive.biosciencedbc.jp/en/bodyparts3d/

Changes made: the atlas skin was fitted to the MakeHuman body; for every point of the body surface the muscle
lying under the atlas skin and its depth were sampled; the result was baked into a muscle-group mask (`muscles.png`),
a normal map and a small vertex displacement. `body.glb` contains no atlas geometry.

`muscles.glb` / `muscles_hi.glb` (the "Мышцы" level) do contain geometry derived from Z-Anatomy: the meshes of muscles,
tendons, a few fasciae/ligaments and bones (left half, mirrored to the right). Changes made: the meshes were warped to
the MakeHuman body, parts not visible from outside were removed, the abdominal aponeuroses in front of rectus abdominis
were cut away, the iliotibial tract and fascia lata were left out, the meshes were decimated, skin weights were copied
from the MakeHuman body and the result was bound to the MakeHuman `game_engine` rig. Head, hands, feet and the
under-layer are the MakeHuman body mesh. Fibre striations are drawn procedurally (not part of the atlas); the fibre
axis per muscle and the muscle names from the atlas are stored in `muscles.json`. Build scripts: `../tools/`.

The figure is a generic male model and is not a likeness of any person.
