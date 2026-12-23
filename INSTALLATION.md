# Kora Companion — O'rnatish va sozlash yo'riqnomasi

Bu hujjat **Kora** (open-visi-companion) loyihasini noldan ishga tushirish bo'yicha to'liq qo'llanma.

## 1. Loyiha nima

Kora — Windows uchun Electron asosidagi ovozli desktop hamroh.
- **Ctrl+Space** bosib turganda tinglaydi (push-to-talk).
- Gemini Live orqali javob beradi (OpenCode lokal tokeni orqali).
- Kameradan yuz ifodasi va qo'l holatini o'qiydi.
- Xavfsiz kompyuter boshqaruvi: ilova ochish, matn yozish, tugma bosish, koordinata bo'yicha bosish.
- O'chirish amallari faqat tasdiq bilan.

## 2. Tizim talablari

- **OS:** Windows 10/11 (x64)
- **Node.js:** 20+ (LTS tavsiya etiladi)
- **npm:** Node bilan birga keladi
- **Internet:** birinchi o'rnatishda (npm paketlar + modellar) va Gemini Live ishlashi uchun kerak
- **OpenCode Desktop:** o'rnatilgan va tizimga kirilgan bo'lishi kerak (Gemini Live tokeni undan olinadi)
- **Mikrofon va kamera:** ruxsat berilgan bo'lishi kerak

Tekshirish:

```powershell
node -v
npm -v
```

## 3. Tez ishga tushirish (tavsiya)

```powershell
cd companion
npm install
npm run prepare-app
npm start
```

Yoki Windowsda tayyor skript:

```powershell
cd companion
.\start.cmd
```

`start.cmd` quyidagilarni avtomatik qiladi:
- `node_modules` yo'q bo'lsa `npm install`
- `assets/models` yo'q bo'lsa modellarni yuklaydi
- `dist/renderer.js` yo'q bo'lsa renderer build qiladi
- `npm start` bilan ilovani ishga tushiradi

## 4. Bosqichma-bosqich o'rnatish

### 4.1. Reponi yuklab olish

```powershell
git clone https://github.com/diyorbek-kora/companion.git
cd companion
```

> Agar repo nomi boshqa bo'lsa, URL ni moslang.

### 4.2. NPM paketlarini o'rnatish

```powershell
npm install
```

Bu `dependencies` va `devDependencies` ni o'rnatadi (Electron, esbuild, React, face-api, mediapipe, uiohook-napi va boshqalar).

### 4.3. AI modellarni yuklab olish

```powershell
npm run models
```

Bu skript `scripts/fetch-models.mjs` orqali quyidagilarni `assets/models/` papkasiga yuklaydi:
- `tiny_face_detector_model-*` (yuz aniqlash, face-api.js)
- `face_expression_model-*` (ifoda aniqlash, face-api.js)
- `hand_landmarker.task` (qo'l harakati, MediaPipe)

Manbalar:
- face-api.js weights: `https://github.com/justadudewhohacks/face-api.js` (MIT)
- hand landmarker: Google MediaPipe model storage

### 4.4. Renderer ni build qilish

```powershell
npm run build
```

Natija: `dist/renderer.js` yaratiladi.

### 4.5. Ilovani ishga tushirish

```powershell
npm start
```

Electron oynasi ochiladi. Avatar ekranda ko'rinadi.

## 5. Qanday ishlatish

- **Ctrl+Space** — bosib turing, gapiring, qo'yib yuboring. Shu paytda mikrofon tinglaydi va (kamera yoqilgan bo'lsa) kadr yuboriladi.
- Avatarni sichqoncha bilan sudrab joyini o'zgartiring.
- Tray menyusi (tizim treyidagi belgi):
  - Kamera yoq/o'chir
  - Kompyuter boshqaruvi yoq/o'chir
  - Ko'rinish (Visi / Tinch / Salomlashuv)
  - Joyga qaytarish
  - Chiqish

### Ovozli buyruq misollari

- "Bloknotni och"
- "Salom dunyo deb yoz"
- "Enter bos"
- "Ctrl S bos"
- "400 300 ni bos" (koordinata)
- "Ekranga qara"
- "Bu faylni o'chir" (tasdiq so'raladi)

## 6. GitHub repoga joylanmagan fayllar va ularni tiklash

Quyidagi fayl/papkalar ataylab repoga kiritilmagan. Sababi va tiklash yo'li:

| Fayl/Papka | Nega repoda yo'q | Qanday tiklanadi |
|---|---|---|
| `node_modules/` | Juda katta, npm orqali qayta o'rnatiladi | `npm install` |
| `dist/` | Build natijasi, qayta yasaladi | `npm run build` |
| `assets/models/` | Katta binary model fayllar (7+ MB), tashqi manbadan yuklanadi | `npm run models` |
| `*.log` | Log fayllar | Kerak emas |
| `.env` (agar bo'lsa) | Maxfiy sozlamalar | Qo'lda yarating (hozir loyiha `.env` talab qilmaydi) |

### 6.1. `assets/models/` ichida nimalar bo'lishi kerak

`npm run models` muvaffaqiyatli tugagach quyidagi fayllar bo'ladi:

```
assets/models/
  face_expression_model-shard1
  face_expression_model-weights_manifest.json
  hand_landmarker.task
  tiny_face_detector_model-shard1
  tiny_face_detector_model-weights_manifest.json
```

Agar `npm run models` internet/xatolik sababli ishlamasa:
1. Internet borligini tekshiring.
2. `node scripts/fetch-models.mjs` ni qayta ishga tushiring.
3. Firewall/proxy `raw.githubusercontent.com` va `storage.googleapis.com` ga ruxsat berishini tekshiring.
4. Qo'lda yuklash kerak bo'lsa:
   - face-api weights: https://github.com/justadudewhohacks/face-api.js/tree/master/weights dan `tiny_face_detector_model-*` va `face_expression_model-*` fayllarini oling.
   - hand landmarker: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task

### 6.2. `dist/` tiklash

```powershell
npm run build
```

Build `src/main.jsx` ni bundle qilib `dist/renderer.js` chiqaradi. Agar xato bersa, `node_modules` to'liq o'rnatilganini tekshiring (`npm install`).

### 6.3. `node_modules/` tiklash

```powershell
npm install
```

Agar `uiohook-napi` o'rnatishda native build muammosi bo'lsa:
- Visual Studio Build Tools (C++ workload) o'rnatilgan bo'lishi kerak.
- Yoki `npm install --ignore-scripts` qilib ko'ring (ba'zi funksiyalar cheklanadi).

### 6.4. Agar `start.cmd` ishlamasa

Qo'lda bajaring:

```powershell
npm install
npm run models
npm run build
npm start
```

## 7. OpenCode bilan bog'lash (muhim)

Kora ovozli muloqot uchun OpenCode'ning lokal voice service'idan token oladi.

1. OpenCode Desktop o'rnatilgan bo'lsin.
2. OpenCode ishga tushgan bo'lsin (service fayl yaratiladi): `%USERPROFILE%\.local\state\opencode\service.json`
3. Internet ulanishi bo'lsin.

Agar "OpenCode ochiq emas" xatosi chiqsa — OpenCode Desktop'ni qayta ishga tushiring.

## 8. Xavfsizlik cheklovlari

Kora quyidagilarni **qilmaydi**:
- Terminal/cmd/powershell/wsl ochish
- Tizim papkalarini o'chirish (`C:\Windows`, `Program Files`, `.git`, disk ildizi, home ildizi)
- To'lov/tasdiqlash tugmalarini o'zi bosish (og'zaki tasdiq talab qilinadi)

O'chirish amallari doim tasdiq so'raydi.

## 9. Muammolarni bartaraf etish

### Mikrofon ishlamayapti
- Windows Settings -> Privacy -> Microphone -> ruxsat bering.
- Ilovani qayta ishga tushiring.

### Kamera ishlamayapti
- Windows Settings -> Privacy -> Camera -> ruxsat bering.
- Tray menyudan "Kamera" yoqilganini tekshiring.

### Kora javob bermayapti
- `Ctrl+Space` ni bosib turib gapiring (bosib turmasangiz tinglamaydi).
- OpenCode Desktop ishlab turganini tekshiring.
- Internet borligini tekshiring.

### `npm run models` xato beradi
- Internet/proxy tekshiring.
- `node scripts/fetch-models.mjs` ni alohida ishga tushirib ko'ring.

### `electron` ochilmaydi
- `npm install` to'liq tugaganini tekshiring.
- Antivirus Electron'ni bloklamayotganini tekshiring.

## 10. Loyiha tuzilmasi

```
companion/
  assets/
    looks/            # Avatar ko'rinishlari (webp)
    tray.png          # Tray ikonka
    models/           # (lokal, repoda yo'q) yuz/qo'l modellari
  scripts/
    build.mjs         # Renderer build (esbuild)
    fetch-models.mjs  # Modellarni yuklash
  src/
    main.jsx          # React UI + voice/camera/brain ulanishi
    voice.js          # Gemini Live WebSocket klienti
    camera.js         # Yuz ifodasi + qo'l kuzatuvi
    control.js        # Buyruq parsing/validatsiya
    mood.js           # Kayfiyat tracker
    styles.css        # UI uslublar
    index.html        # Renderer HTML
    brain/            # Buyruq ajratish, xavfsizlik, executor
  tests/              # node:test testlari
  main.cjs            # Electron main process
  preload.cjs         # IPC bridge
  ui.cjs              # Windows UI Automation helper
  start.cmd           # Windows tez start
  package.json
  README.md
  INSTALLATION.md     # Shu qo'llanma
```

## 11. Test va build

```powershell
npm test
npm run build
```

Testlar: `tests/mood.test.mjs`, `tests/voice.test.mjs`, `tests/control.test.mjs`, `tests/hands.test.mjs`, `tests/brain.test.mjs`.

---

Savol yoki muammo bo'lsa, repo Issues bo'limiga yozing.
