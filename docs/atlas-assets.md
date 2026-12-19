# The Warmth Atlas textile library

A field of blue twill opens into a shallow miniature city. An interrupted blanket stitch follows the raised perimeter throughout the fold. The collection canopy and the receiving hall share the same fabric, but the canopy exposes a low stack while the hall has a ribbed arch and a lit entrance. The oat bundle carries rust bands around the hems so it is recognizable in either place.

All geometry, dyes, stitch layouts and texture maps in [loom.glb](../apps/web/experience/art/loom.glb) come from [loom.py](../scripts/atlas-assets/loom.py). The supplied concept image informed the palette and silhouettes. The file contains no reference images, third-party models, private text, entity identifiers, geographic data or saved reports.

## Model manifest

Transform each named parent, leaving its children's internal quantization transforms intact. Y is up and entrances face +Z. One unit is a compositional unit. Counts below describe the exported library before reuse or runtime geometry.

| Parent | Meshes | Triangles | Use |
| --- | --- | ---: | --- |
| `Terrain` | `Loom` | 27,200 | A 12 by 8 surface. `Fold` weight 1 brings side panels over the center at Y ≈ 0.30. Weight 0 opens the field. `Crest` adds lift partway through the turn. The bound edge and stitched thread deform with the surface. |
| `Hall` | `HallCloth`, `HallLight` | 8,742 | Receiving site with a fabric barrel roof, transom and amber `Window` panes. |
| `Depot` | `DepotCloth`, `Lantern` | 6,798 | Collection point with stock and `Porch` lights. The runtime places a movable bundle at [0, 0.36, 0.31], scale 0.75. |
| `Bundle` | `BundleCloth` | 1,680 | One visual token for a lot or mission. `Open` spreads the folded layers and their bindings together. Fold count has no quantity meaning. |
| `District` | `DistrictCloth` | 1,366 | Background apartments. The roof overhang and wall share a profile to make repeated instances cheaper. |
| `Grove` | `GroveCloth` | 1,170 | A group of three tapered felt trees for depth. |

[Studio](../apps/web/experience/render/studio.ts) positions the objects and animates their shape keys. The [runtime weave](../apps/web/experience/render/weave.ts) supplies the extreme close-up, thread geometry and illumination. The Blender study includes a separate stack, camera and three studio lights. Those stay in the authoring file. The GLB has no animation clock or business rules.

## Rebuild

The application uses the checked-in GLB. Only artists rebuilding it need these tools. At the repository root on Windows, the tested versions were Python 3.11.9, Node 24.23.0 and npm 11.21.3. Install outside the application's dependency tree.

```powershell
py -3.11 -m pip install --target .local/atlas-assets/py bpy==4.5.4 numpy==1.26.4 Pillow==13.0.0
npm.cmd install --prefix .local/atlas-assets --save-exact --no-fund --no-audit @gltf-transform/cli@4.3.0 @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1
node scripts/atlas-assets/build.mjs --study --check
```

The [build tool](../scripts/atlas-assets/build.mjs) writes to ignored `.local/atlas-assets/`. It creates `loom.blend` with packed textures, a raw `loom.glb`, the optimized `candidate.glb`, and `inspect.txt` and `validate.txt`. The optional `--study` flag renders the Blender Cycles lighting study to `study.png`. The `--check` flag compares the candidate byte for byte with the application asset. After changing the generator, run without `--check`, review the study and use `--publish` to replace the local GLB for browser review. That flag copies a local file only. Save manual Blender edits separately because regeneration rewrites the scratch file.

Build-time licenses from the installed packages are Blender Python GPL-3.0, NumPy BSD, Pillow MIT-CMU and glTF Transform MIT. These tools remain outside the browser bundle. The GLB embeds original 256 × 256 JPEG albedo (sRGB) and PNG normal (linear data) maps. The generator builds the two-over, two-under twill with a seeded strand pattern, then calculates normals from the height gradient. Per-vertex dye multiplies the shared base map.

## Export and visual checks

| Export | Bytes | Finding |
| --- | ---: | --- |
| Blender GLB | 2,378,244 | Comparison baseline |
| Unrestricted quantization | 1,816,476 | Dark rectangular patches on the closed blanket in Chromium |
| Meshopt comparison | 658,836 | Size experiment only. It would require a decoder. |
| Position and color quantization | 2,065,528 | Selected. Fold normals and repeating UVs remain floating point. |

The horizontal flip of the outer panels can move a normal from +1 to −1. The `Fold` deltas reached approximately ±2, with 9,133 components outside ±1. Reducing them to a normalized signed range broke the lighting. Separate position and color passes preserved the fold in the Three.js GLTFLoader preview. The optimized file needs only `KHR_mesh_quantization` and `KHR_materials_emissive_strength`. Native image decoding handles the two small textures without a KTX2 transcoder or WebAssembly policy change.

The local `--study --check` run reproduced SHA-256 `413c75fdfe0c430769635bd47a94c3964d90fa9705542dde845b1c840005e122`. The asset has 29,404 vertices, 46,956 triangles and eight primitives. Node gzip produced 1,346,620 bytes locally. This excludes JavaScript and says nothing about CDN transfer encoding.

glTF validation reported zero errors and six generated tangent-space warnings. Three.js derives the tangent frame at render time for the twill, including the moving surface. Other renderers may shade it differently. Headless Chromium with software WebGL was used to inspect the fully folded, mid-lift and open meshes, the city, grove, canopy, hall and bundle. Those checks led to planar cover UVs, wrapped bands with extra clearance at half and full spread, a simpler district profile and the revised quantization. They do not measure real phone GPU throughput.
