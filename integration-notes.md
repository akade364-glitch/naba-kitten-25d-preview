# ملاحظات جاهزية الدمج المستقبلي (`integration-notes.md`)

> **تنبيه أمان:** لم يُعدَّل ملف الموقع الرئيسي (`index.html` في Google Drive أو أي مستودع آخر) خلال هذه المرحلة. يُنفَّذ الدمج أدناه **فقط بعد** معاينة المستخدم لصفحة `kitten-preview.html` وموافقته على شكل القطة وحركتها.

## 1. استبدال كائن `#kitten-actor` الحالي
- احذف الـ 7 صور المنفصلة (`kitten.png`, `kitten_walk.png`, `kitten_surprised.png`, `kitten_eat.png`, `kitten_wind.png`, `kitten_jealous.png`, `kitten_jump.png`) وحمّل ملفاً واحداً فقط:
  - `assets/kitten_atlas.webp`
  - `kitten-rig-25d.js`
- أنشئ المثيل مرة واحدة عند تحميل التطبيق:
  ```js
  const kitten = window.NabaKitten25D.create({
    atlasUrl: 'assets/kitten_atlas.webp',
    mount: document.body,
    scale: window.innerWidth < 640 ? 0.28 : 0.34,
    onSpeechChange: () => {}
  });
  ```

## 2. إصلاح تعليق `cakeSurprised` في `goToStage(3)` (منع المسح بعد 50ms)
في النسخة الأصلية من `index.html` (أسطر `2590–2594` مقابل `2608–2609`)، كان `introLine` يُستدعى عند `600ms` ويمسح تعليق دهشة القطة المعروض عند `550ms`. استبدله بـ:
```js
if (stageNum !== 3) {
  const introLine = (I18N[currentLang].kittenTalk[stageNum] || [])[0];
  if (introLine) setTimeout(() => kitten.say(introLine, 3600), 600);
}
```
وعند دخول المرحلة 3:
```js
setTimeout(() => {
  kitten.setState('SURPRISED', 3800);
  kitten.say(getExpressiveLine('cakeSurprised'), 4200);
}, 550);
```

## 3. حذف تكرار لافتة الإرشاد الطويلة في `stage6` (سطر `3191`)
بدلاً من `showKittenSpeech(gt.guides[stepNum], 4000)` الذي يكرر نفس نص اللافتة العلوية:
```js
const shortCues = {
  1: 'أي تاج تختارين لي؟',
  2: 'جاهزة للخلط معكِ!',
  3: 'لنزيّنها معاً',
  4: 'هيا نقطف التوليب',
  5: 'ما أجمل حفلتنا!'
};
if (stepNum < 6 && shortCues[stepNum]) kitten.say(shortCues[stepNum], 2800);
```
(مع ربط النصوص بقاموس `GAME_I18N` للغات الثلاث `ar / ckb / en`).

## 4. تحديث `safeZones` عند `resize` وتبديل المراحل فقط (صفر `Forced Reflow`)
```js
function refreshKittenSafeZones() {
  const selectors = [
    '#top-nav-bar',
    '#candle-controls',
    '#post-slice-controls',
    '#birthday-card-modal:not(.hidden)',
    '#jar-panel:not(.hidden)',
    '#bouquet-reveal:not(.hidden)',
    '#wish-sheet:not(.hidden)',
    '#stage6-hud-wrap #game-guide-banner',
    '#gstep-1:not(.hidden)',
    '#gstep-2:not(.hidden) .glass-card',
    '#gstep-3:not(.hidden) .glass-card',
    '#gstep-5:not(.hidden) .glass-card'
  ];
  kitten.setSafeZones(selectors);
}
window.addEventListener('resize', () => {
  refreshKittenSafeZones();
  kitten.handleResize();
});
```

## 5. توحيد ساحة الفراشات (`stage6 step 6`)
احذف الرسم المنفصل للقطة داخل `loop()` في `startButterflyGame()` (`ctx.drawImage(kImgDraw, ...)`) واستبدله بتفعيل القفز المقوّس لنفس القطة:
```js
// عند دخول step 6:
kitten.setState('IDLE');
// عند لمس/اصطياد فراشة عند (bfX, bfY):
kitten.jumpArcTo(bfX, Math.min(bfY, window.innerHeight - 90), { height: 115, duration: 0.62 });
// عند انتهاء الجولة:
kitten.setState('DANCE', 3200);
```
وتأكّد من تصفير مصفوفة `balloons.length = 0` عند دخول `step 6` حتى لا تطفو بالونات المراحل السابقة فوق العداد.

## 6. ربط الإكسسوارات والخُرخُرة والمهام الجديدة
- عند اختيار تاج/فيونكة/قبعة في المتجر: `kitten.setAccessory('crown' | 'bow' | 'hat' | 'none')`.
- عند إطعام الكعكة: `kitten.setState('EAT', 3000)` ثم تلقائياً `kitten.setState('DANCE', 2600)`.
- عند نفخ الشموع: `kitten.setState('WIND_BLOWN', 2400)`.
- عند فتح الرسالة: `kitten.setState('JEALOUS', 3400)`.
- مسح الرأس (`PETTING`) يعمل ذاتياً باللمس/السحب فوق منطقة رأس القطة مع خُرخُرة Web Audio موجبة الغلاف بلا أزيز، ويتوقف تلقائياً عند `visibilitychange`.
