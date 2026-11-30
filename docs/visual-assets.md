# Cold Mines visual assets

The male and female hunters, matching mittens, cave brute, hinged chest, and gems are original Three.js models in [hunter-model.js](../src/client/hunter-model.js) and [chase-models.js](../src/client/chase-models.js). The frost hound and rimebound skeleton are authored in [monster-models.js](../src/client/monster-models.js), with animated paws and jaw for the hound and articulated limbs for the skeleton. The hunters share their articulated joints and movement animations. Surfaces are batched by part and use vertex colors so the hero models require no additional image downloads.

| Material | Poly Haven source | Runtime maps |
| --- | --- | --- |
| Stratified mine walls | [Dark Rock 02](https://polyhaven.com/a/dark_rock_02) | 1024 px diffuse and 512 px OpenGL normal |
| Stone tunnel floor | [Dry Riverbed Rock](https://polyhaven.com/a/dry_riverbed_rock) | 1024 px diffuse and 512 px OpenGL normal |
| Outdoor snow | [Snow 01](https://polyhaven.com/a/snow_01) | 1024 px diffuse |
| Mine timbers | [Dark Wood](https://polyhaven.com/a/dark_wood) | 1024 px diffuse |

The images are [CC0](https://polyhaven.com/license). The game ships local JPEG copies of the original maps. UVs tile in world metres, and the renderer supplies the cold tint and lighting. The desktop Dungeon Master map stays schematic.
