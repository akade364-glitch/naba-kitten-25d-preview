# PROJECT_STATE — Naba Kitten 2.5D Preview

- **Phase:** المرحلة الأولى — معاينة مستقلة لشخصية القطة `2.5D` شبه الواقعية الدافئة (قبل الدمج بالموقع الرئيسي).
- **Repo:** `akade364-glitch/naba-kitten-25d-preview`
- **Live Preview URL:** https://akade364-glitch.github.io/naba-kitten-25d-preview/kitten-preview.html
- **Drive Folder (original files untouched):** `1HyaMpLDTbEQz7S72rkt0TCxVfXjsOMrr`

## Progress Checklist
- [x] تفكيك أصل القطة شبه الواقعية الدافئة إلى 8 طبقات شفافة (`512×512`, `groundY=486`) + 3 إكسسوارات مرسومة + قطعة الكيك في Atlas واحد (`assets/kitten_atlas.webp`, `132.6 KB`).
- [x] بناء `kitten-rig-25d.js` بفيزياء مستقلة عن معدل الإطارات (`dt <= 0.05`)، نوابض `springStep` فرعية 4×، إيقاف `rAF` عند الخروج من الشاشة أو إخفاء التبويب، وتحويلات GPU (`translate3d`) بصفر `ForcedReflow`.
- [x] ترقية صوت الخُرخُرة عبر `earshot` (`cat/purr` متعلم من تسجيل ملكية عامة، `3.99s`، مرمّز إلى `assets/cat_purr.ogg` بحجم `23 KB` و`assets/cat_purr.mp3` بحجم `32 KB`) مع احتياطي Web Audio متعدد التوافقيات وموجب الطور لسماعات الهاتف.
- [x] إصلاح موضع فقاعة الكلام `.k-speech` (خارج stacking context الخاص بالقطة مع تجنّب `safeZones`)، إعادة تعيين حالة `EAT` عند تبديل المشهد، نقل الكعكة المرجعية للجهة المقابلة، ضبط القبعة بين الأذنين، وإزالة `aria-live` من عداد FPS.
- [ ] المرحلة 2: دمج القطة في الموقع الرئيسي بعد معاينة المستخدم وموافقته على الرابط الحي.
