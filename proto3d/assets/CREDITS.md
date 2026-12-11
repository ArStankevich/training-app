# Credits — realistic body (`body.glb`, `muscles.png`)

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
a normal map and a small vertex displacement. No atlas geometry is shipped. Build scripts: `../tools/`.

The figure is a generic male model and is not a likeness of any person.
