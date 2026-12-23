# حكايتنا — Hekayetna

لعبة للمتجوزين، الاتنين على موبايل واحد. بتتسلّموه لبعض، وكل واحد بيختار في سرّه،
واللعبة هي اللي بتقرّب بينكم.

**١٨ لعبة · ٣ مستويات · عربي · تشتغل أوفلاين · مفيش حسابات · مفيش تتبّع**

---

## المحتوى

| المجموعة | الألعاب |
| --- | --- |
| **ألعاب القرب** | على نفس الموجة · مفاجأة النهاردة · جولة في البيت · رمية حظ · تعرفني؟ · صراحة ولا تحدّي |
| **كلام واختيارات** | مين أكتر واحد… · ده ولا ده · لو خيروك · عمري ما… · خمّن بالإيموجي |
| **ألعاب ومسابقات** | قولها من غير ما تقولها · من غير كلام · ارسمها · اسم ٣ حاجات · كمّل الحكاية · ٢٠ سؤال · التحدّي الصامت |

كل لعبة فيها ٣ مستويات: **لطيف** (هادي ورومانسي)، **دافي** (قرب وضحك وجرأة)،
**مولّع** (أجرأ، ولسه محترم). انتوا اللي تختاروا كل مرة.

## المبدأ

- **موبايل واحد.** كل حاجة مصممة لاتنين بيتسلّموا الموبايل، مش لجهازين.
- **مفيش إنترنت.** التطبيق بيشتغل بالكامل أوفلاين بعد أول تحميل. الخطوط والأيقونات كلها جوه المشروع.
- **مفيش حسابات ولا سيرفر.** كل حاجة على الجهاز.
- **الاختيارات مش بتتحفظ.** اللي بيتحفظ في المتصفح هو الأسماء وإعدادات السن بس؛
  اختيارات اللعب بتتمسح مع آخر نفس.
- **+18 للمتجوزين.** في بوابة سن أول مرة.

---

## التشغيل على ويندوز

**الأسهل:** افتح `index.html` بدبل كليك. اللعبة هتشتغل في المتصفح على طول.

**على الموبايل عن طريق الواي فاي:**

1. دبل كليك على `start-windows.bat`.
2. هيفتح نافذة سودا فيها عنوانين، واحد زي `http://192.168.1.5:8080`.
3. الموبايل على نفس الواي فاي: افتح العنوان ده في المتصفح.
4. لو مفيش Node ولا Python، الملف هيقولك تنزّل Node من [nodejs.org](https://nodejs.org).

**أو من الترمنال:**

```bash
node server.js          # يطبع عنوان الشبكة المحلية
# أو
python -m http.server 8080 --bind 0.0.0.0
```

## التشغيل على ماك أو لينكس

```bash
./start-mac-linux.sh
# أو
node server.js
```

## التثبيت على شاشة الموبايل (PWA)

التطبيق فيه `manifest.json` و service worker، فبيتثبت زي أي أبليكيشن.
المتصفحات بتسمح بالتثبيت والأوفلاين على **https** أو **localhost** بس،
فلو فتحته من عنوان `http://192.168...` على الواي فاي هتلاقيه شغال عادي
بس من غير تثبيت ولا أوفلاين.

عشان تثبته على الموبايل: حطّه على أي استضافة https (تحت)، وبعدين من المتصفح
اختار «إضافة إلى الشاشة الرئيسية» / «Install app».

## النشر على GitHub Pages

```bash
git init
git add .
git commit -m "Hekayetna"
git branch -M main
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```

بعدين من الريبو: **Settings → Pages → Source: Deploy from a branch → main / (root)**.
هيشتغل على `https://<user>.github.io/<repo>/` (المسارات كلها نسبية، فالريبو الفرعي شغال عادي).

أي استضافة ستاتيك تانية بتشتغل كمان (Netlify, Cloudflare Pages, Vercel) — مفيش build ولا أوامر.

## إضافة لعبة جديدة

1. **المحتوى:** زوّد بيانات اللعبة في `content.js` (مصفوفة لكل مستوى).
2. **المحرّك:** اكتب دالة صغيرة في `app.js` بترجّع `{ mount, restart, unmount }`،
   زي المحرّكات الموجودة (أبسطهم `emojiEngine`).
3. **التسجيل:** ضيفها في `ENGINES` جوه `app.js`، وضيف عنصر في `games` جوه `content.js`
   (بالـ `id` والاسم والإيموجي و`group`).
4. **الكاش:** غيّر `VERSION` في `sw.js` عشان النسخة القديمة تتشال.

## بنية المشروع

```
index.html      الشاشات الأساسية
styles.css      التصميم (RTL، موبايل أولًا)
app.js          المنطق ومحرّكات الألعاب
content.js      كل نصوص الألعاب
manifest.json   بيانات التطبيق (PWA)
sw.js           أوفلاين
server.js       سيرفر محلي صغير (Node، من غير مكتبات)
fonts/          خط Cairo مضمّن
icons/          أيقونات التطبيق
```

## الرخصة والمحتوى

الكود والنصوص كلها مكتوبة من الأول للمشروع ده، ومرخّصة تحت **MIT** — شوف `LICENSE`.

المشروع مش تابع لأي منتج أو تطبيق تاني، ومش بيستخدم أي اسم أو علامة أو نص أو
صورة من حد. الأفكار العامة للألعاب (زي «لو خيروك» أو «صراحة ولا تحدّي») أفكار
شائعة ومش محمية، لكن كل كلمة هنا مكتوبة مخصوص للمشروع ده.

المحتوى للمتجوزين +18، ومكتوب بطريقة دافية ومحترمة.

---

# Hekayetna (English)

A couples' game for two people sharing one phone. You pass it back and forth,
each of you picks in secret, and the game does the rest.

**18 games · 3 intensity levels · Arabic · fully offline · no accounts · no tracking**

## What's inside

- **Closeness games:** same-wavelength picks, blind surprise cards, house tour, dice + timer, how-well-do-you-know-me, truth-or-dare.
- **Talk & choices:** who's more likely, this-or-that, would-you-rather, never-have-I-ever, emoji riddles.
- **Party & quiz:** describe-it, charades, drawing, name-three-things, story chain, 20 questions, silent challenge.

Each game has three levels: **gentle**, **warm**, and **blazing** — you choose every time.

## Run it

```bash
# simplest: open index.html in a browser
node server.js                 # http://localhost:8080 + LAN address for your phone
python -m http.server 8080 --bind 0.0.0.0
```

On Windows, double-click `start-windows.bat`. For phone-over-wifi, use the LAN URL it prints.

## Install as an app

The project ships a web app manifest and a service worker, so it installs and works
offline. Browsers only allow that on **https** or **localhost** — over a plain LAN
`http://` address the game still works, just without install/offline.

## Deploy

Static hosting only, no build step: GitHub Pages (Settings → Pages → main / root),
Netlify, Cloudflare Pages, or any web server.

## Add a game

Add its content to `content.js`, write a small engine in `app.js` returning
`{ mount, restart, unmount }`, register it in `ENGINES`, add it to `games`, and bump
`VERSION` in `sw.js`.

## License

MIT — see `LICENSE`. All code and all game text were written for this project.
No names, text, images or design were taken from any other product. Generic game
formats (would-you-rather, truth-or-dare, charades) are common ideas; the wording
here is original. Content is for married adults (18+).
