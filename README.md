# Kora — ovozli hamroh

Kora — yagona **Gemini Live** miyasi bilan ishlaydigan, kameradan kuzatadigan,
ovozli va jonli animatsiyali hamroh. Ekranda doim turadi, shaffof va ramkasiz,
boshqa barcha oynalar ustida ko‘rinadi, istalgan joyga sudrab ko‘chiriladi.

> Freefall alohida jarayon sifatida ishga tushmaydi. Uning haqiqiy bosish/yozish
> tuzilmasi `src/brain/` ichiga ko‘chirildi va to‘g‘ridan-to‘g‘ri Kora ichida ishlaydi.

## Asosiy xatti-harakat

- **Faqat Ctrl+Space bosib turganda tinglaydi.** Wake word yo‘q — `kora` ni
  `cora` deb eshitish muammosi endi amalga ta’sir qilmaydi. Tugma qo‘yilganda jim turadi.
- **Qisqa, tabiiy javob.** Haqiqiy odamdek 1–2 gap, uzun ma’ruza yo‘q.
  «Isming nima?» desangiz — **Men Kora** deb javob beradi.
- **Kamera bilan ko‘radi.** Tugma bosib turilganda kadr taxminan 1 sekundda bir marta
  Gemini Live ga yuboriladi; model ko‘rgan narsasi haqida gapiradi.
- **Ifoda va qo‘l harakati.** Yuz ifodasi va qo‘l holati avatar animatsiyasiga
  ta’sir qiladi: xursand → `delighted`, g‘amgin → `deflated`, hayrat → `startled`,
  xavotir → `unsure`, jahldor → `docile`, ochiq kaft → `delighted`, musht → `curious`.
- **Gapirganda** ovoz balandligiga qarab avatar harakatlanadi va imo qiladi.
- **Har doim ustda**, vazifalar panelida ko‘rinmaydi, diqqatni tortmaydi.

## Nima qila oladi

`Ctrl+Space` ni bosib turing va gapiring (`kora`/`cora` aytilishi shart emas):

| Buyruq | Misol | Tasdiq |
| --- | --- | --- |
| Ilova ochish | `bloknotni och` | yo‘q |
| Matn yozish | `salom deb yoz` | yo‘q |
| Tugma bosish | `enter bosing`, `ctrl s` | yo‘q |
| Koordinataga bosish | `click 721 399` | yo‘q |
| Ekranga qarash | `ekranga qara` | yo‘q |
| Fayl/papka o‘chirish | `shu faylni o‘chir` | **ha** |
| Ilova o‘chirish | `ilovani o‘chir` | **ha** |

Eski `kora, ...` va `cora, ...` shakllari ham ishlaydi — chaqiriq so‘zi matndan
tozalanadi, lekin u endi tinglashni boshlash uchun talab qilinmaydi.

Faqat o‘chirish oldidan tasdiq so‘raladi. Ochish, yozish va bosish tasdiqsiz,
va oldingi oynaning fokusini o‘g‘irlamaydi.

**Taqiqlangan:** terminal/shell (`cmd`, `PowerShell`, `wt`, `bash/wsl` va h.k.),
`C:\Windows`, `System32`, `Program Files`, `.git`, disk ildizi va uy papkasi ildizi.
Terminal faqat sizga ishonib topshirilgan — Kora uni ochmaydi.

## Qanday ishlaydi

- Ovozli suhbat **OpenCode lokal API** orqali olinadigan Gemini Live tokeni bilan
  boradi (`%USERPROFILE%\.local\state\opencode\service.json`). Alohida API kalit kerak emas.
- OpenCode ishga tushgan va internet bor bo‘lishi kerak.
- Transkript Gemini Live dan keladi; buyruqlar `src/brain/commands.js` da ajratilib,
  `src/brain/executor.js` tomonidan bajariladi. Alohida Freefall miyasi yo‘q.
- Kamera kadrlari `src/brain/screen.js` orqali JPEG sifatida yuboriladi.
- Sessiya uzilsa, qayta ulanishda Gemini sessiyasi tiklanadi va qisqa tarix yuboriladi.

## Tuzilma

```
src/
  voice.js          Gemini Live: doimiy tinglash, wake filter, VAD, audio, sendFrame()
  camera.js         yuz/qo‘l tahlili
  brain/
    wake.js         “kora” uyg‘otish so‘zi
    commands.js     Freefall grammatikasi: open/type/key/click/delete/done/screen
    safety.js       o‘chirish niyati, himoyalangan yo‘llar
    executor.js     decide → act → verify (tasdiq faqat o‘chirishda)
    screen.js       kamera kadrini Gemini Live ga yuborish
  main.jsx          React UI, ovoz/kamera/avatar/brain bog‘lanishi
main.cjs            Electron, IPC, tray, xavfsizlik
preload.cjs         renderer ↔ main ko‘prigi
```

## Ishga tushirish

Talab: Windows 10/11, Node.js 20+, internet, mikrofon va kamera.

Start Menyudagi **Kora** yorlig‘ini bosing yoki:

```powershell
cd companion
npm install
npm run prepare-app
npm start
```

`start.cmd` kerak bo‘lsa paketlarni o‘zi o‘rnatadi va rendererni yig‘adi.

## Boshqarish

- **Ctrl+Space (push-to-talk)** — tugmani bosib turing, gapiring, keyin qo‘ying.
  Yagona tinglash usuli; wake word ishlatilmaydi.
- Avatarni sichqoncha bilan sudrab istalgan joyga qo‘ying.
- Tray menyusi: kamera, kompyuter boshqarish, ko‘rinish, joyga qaytarish, chiqish.

## Noutbukni asrash

- Ekran qulflanganda kamera, mikrofon va tarmoq to‘xtatiladi.
- Uzoq bo‘sh turishdan keyin Gemini ulanishi yopiladi va ovoz uxlaydi.
- Yuz ko‘rinmasa kamera tahlili sekinlashadi.
- Oyna faqat lokal `127.0.0.1` dan yuklanadi, tashqi havolalar bloklangan.

## Muammolar

- **«Mikrofon topilmadi»** — Windows ruxsatini tekshiring.
- **Kora javob bermayapti** — `Ctrl+Space` ni bosib turganingizga ishonch hosil qiling.
  `kora`/`cora` deb chaqirish shart emas.
- **«OpenCode ochiq emas»** — OpenCode Desktop ishga tushgan bo‘lsin.
- **Ovoz eshitilmayapti** — Windows ovoz qurilmasini tekshiring.

## Sinov

```powershell
npm test        # 35 test
npm run build
```
