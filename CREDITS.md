# Credits & Licenses

## 3D Skinned Cat Model (`assets/cat_rigged_3d.glb`)
- **Original Title:** `Bengal Cat Non Commercial`
- **Author:** [osmanarici2004_1](https://sketchfab.com/osmanarici2004_1)
- **Original Source:** [Sketchfab model page](https://sketchfab.com/3d-models/bengal-cat-non-commercial-ad99670274254e4aa539a90a5dbdb24e)
- **License Metadata:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (embedded glTF metadata & Sketchfab page license field: CC Attribution). Note: the original author title includes the words "Non Commercial" while the license field is CC BY 4.0; this project keeps both facts transparently and is a personal non-commercial birthday gift.
- **Retrieved via:** [Yuki6722/companion-collar](https://github.com/Yuki6722/companion-collar) (mirrored from Objaverse 1.0 `allenai/objaverse`, `glbs/000-035/ad99670274254e4aa539a90a5dbdb24e.glb`).
- **Modifications for this preview:** Removed unused baked `All Animations` clip, compressed embedded PBR textures to `1024×1024` WebP (`quality: 86`), quantized attributes (`KHR_mesh_quantization`), added a runtime warm golden-ginger tabby coat shader (with toggle back to the original Bengal coat), procedural 3D knitted scarf, head-mounted 3D crown/bow/hat accessories, 3D cake slice prop, and live 93-bone IK & facial animation engine (`cat-rig-3d.js`).

## Audio SFX (`assets/cat_purr.*`, `assets/cat_meow.*`)
- Synthesized/rendered via [earshot](https://github.com/Leonxlnx/earshot) from public-domain recordings (free for personal & commercial use without required attribution), loudness-normalized with FFmpeg.

## Runtime Library (`assets/vendor/three-cat-runtime.min.js`)
- [Three.js](https://threejs.org/) (`MIT License`), bundled locally with `GLTFLoader` and `RoomEnvironment`.
