# Integration Notes — NabaCat3D (93-Bone Articulated 3D Cat)

This standalone preview repository now ships a **true 93-bone skinned 3D domestic cat** (`cat-rig-3d.js` + `assets/cat_rigged_3d.glb` + `assets/vendor/three-cat-runtime.min.js`). The legacy `kitten-rig-25d.js` remains untouched in the repo for reference, and **the main birthday website has NOT been modified yet**.

## Files Required for Integration
- `assets/vendor/three-cat-runtime.min.js` (`790.5 KB`, ~160–220 KB gzip — zero external CDN dependency)
- `assets/cat_rigged_3d.glb` (`1.94 MB`, 93 bones, 35,574 triangles, WebP textures + `KHR_mesh_quantization`)
- `assets/cat_purr.ogg` / `assets/cat_purr.mp3` & `assets/cat_meow.ogg` / `assets/cat_meow.mp3`
- `cat-rig-3d.js` (ES module exporting `createNabaCat3D(opts)`)
- `CREDITS.md` (preserve CC BY 4.0 attribution line in the final site footer/credits)

## Drop-in Usage
```js
import { createNabaCat3D } from './cat-rig-3d.js';

const cat = createNabaCat3D({
  mount: document.getElementById('stage'),
  modelUrl: 'assets/cat_rigged_3d.glb'
});
await cat.ready;
cat.setState('EAT');       // IDLE, WALK, EAT, SLEEP, LIE_DOWN, STRETCH, SIT, GROOM, PETTING, MEOW, JUMP_ARC, DANCE, WIND_BLOWN, JEALOUS, DRAGGED
cat.setCameraPreset('face'); // 'hero' | 'face' | 'side'
cat.setCoat('ginger');     // 'ginger' | 'bengal'
cat.setAccessory('crown'); // 'none' | 'crown' | 'bow' | 'hat'
cat.setScarf(true);
cat.setSafeZones(['.ui-card', '#cta-btn']);
```

## Main Site Fixes Queued for Merge
1. In `goToStage(3)`: keep `cakeSurprised` speech visible instead of overwriting it with `introLine` after 50ms.
2. In `stage6`: remove duplicate long tutorial banner inside the cat speech bubble.
3. Replace linear butterfly arena swim with `cat.setButterflyMode(true)` + `cat.jumpArcTo(tx, tz)`.
