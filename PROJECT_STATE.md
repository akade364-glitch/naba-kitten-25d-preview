# PROJECT_STATE — Naba Cat 3D Skeletal Preview

- **Phase:** ترقية المعاينة المستقلة إلى **قطة ثلاثية الأبعاد بهيكل عظمي كامل (93 عظمة حقيقية)** — قبل الدمج بالموقع الرئيسي.
- **Repo:** `akade364-glitch/naba-kitten-25d-preview`
- **Live Preview URL:** https://akade364-glitch.github.io/naba-kitten-25d-preview/kitten-preview.html
- **Drive Folder (original files untouched):** `1HyaMpLDTbEQz7S72rkt0TCxVfXjsOMrr`

## Progress Checklist
- [x] تنزيل وتحسين نموذج القطة ثلاثية الأبعاد (`assets/cat_rigged_3d.glb` — `1.94 MB`, `93` عظمة، `35,574` مثلث، WebP `1024×1024` + `KHR_mesh_quantization` بدون WASM خارجي، `CREDITS.md` CC BY 4.0).
- [x] توليد وتغليف صوت مواء حقيقي (`assets/cat_meow.ogg` `7.6 KB`, `.mp3` `9.8 KB`) بجانب صوت الخُرخُرة (`assets/cat_purr.ogg` `23 KB`, `.mp3` `32 KB`) عبر `earshot`.
- [x] تجميع محرك Three.js محلي ذاتي الاحتواء (`assets/vendor/three-cat-runtime.min.js`, `790.5 KB` خام).
- [x] بناء محرك `cat-rig-3d.js` بـ 15 حالة حقيقية (مشي IK رباعي بلا انزلاق، فتح فك ولسان للأكل والتثاؤب والمواء وتنظيف الكف، نوم ملتّف وأجفان مغلقة، استلقاء، تمدّد، جلوس، مسح رأس وخُرخُرة، قفز مقوّس، رقص، ريح، غيرة، سحب)، شيدر فرو ذهبي دافئ مع زر بنغالي، وشاح محبوك 3D، إكسسوارات 3D مثبتة على الجمجمة، وقطعة كيك فراولة 3D.
- [x] تحديث `kitten-preview.html` و`index.html` على مقاس `390×844` بـ 3 زوايا كاميرا (`3/4`، `وجه`، `جانبي`)، دوران حر `360°`، وساحة الفراشات.
- [x] فحص بصري متعدد الوضعيات محلياً (`qa2`/`qa3`/`qa4` على `390×844` — `IDLE`, `EAT` بفك مفتوح ولسان وفراولة 3D، `STRETCH` بتثاؤب وأسنان، `SLEEP` برأس مطأطأ وعينين مغلقتين وذيل ملتّف أفقياً، `WALK`, `PETTING` مع ساحة الفراشات، وقبعة الحفلة والتاج والوشاح المحبوك). صفر أخطاء JS/Shader، `overflowX: false` (`390/390`)، `drawCalls: 20–64`، `purrLoaded: true`، `meowLoaded: true`.
- [ ] المرحلة القادمة: الدمج في الموقع الرئيسي بعد موافقة المستخدم على الرابط الحي.
