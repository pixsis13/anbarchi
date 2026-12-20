# انبارچی (Anbarchi)

سیستم مدیریت انبارداری و فاکتور — فارسی، راست‌به‌چپ، کاملاً لوکال.

سه فایل وب در ریشهٔ ریپو (`index.html`، `styles.css`، `app.js`) هم در مرورگر کار می‌کنند و هم داخل اپ اندروید بسته‌بندی می‌شوند.

## دو نحوهٔ استفاده

| حالت | چطور | داده کجا می‌ماند |
|---|---|---|
| مرورگر | باز کردن `index.html` یا سرو کردن پوشه روی LAN | `localStorage` همان مرورگر |
| اپ اندروید | نصب APK | `localStorage` همان گوشی (آفلاین، جدا از نسخهٔ دسکتاپ) |

> در نسخهٔ اندروید، داده فقط روی همان گوشی است. با حذف اپ یا ریست‌فکتوری گوشی، اطلاعات از بین می‌رود — فعلاً ابزار خروجی/پشتیبان‌گیری وجود ندارد.

## ساخت APK

بیلد روی GitHub Actions انجام می‌شود (Runner های گیت‌هاب Android SDK را از پیش دارند).

۱. ریپو را private بسازید و این پوشه را push کنید.
۲. در `Settings → Secrets and variables → Actions` چهار secret اضافه کنید:

| نام secret | مقدار |
|---|---|
| `KEYSTORE_BASE64` | محتوای `keystore/KEYSTORE_BASE64.txt` (یک خط بلند) |
| `KEYSTORE_PASSWORD` | رمز keystore |
| `KEY_ALIAS` | `anbarchi-release` |
| `KEY_PASSWORD` | رمز کلید (معمولاً همان رمز keystore) |

۳. از تب **Actions** اجرا را start کنید (یا یک push به `main` بزنید).
۴. APK از بخش **Artifacts** با نام `anbarchi-release-apk` دانلود می‌شود.

اگر secret ها تنظیم نشده باشند، workflow خطا نمی‌دهد؛ به‌جایش APK با keystore دیباگ امضا می‌شود تا مسیر بیلد تست شود. در `Step summary` نوشته می‌شود که کدام حالت استفاده شده.

### بیلد محلی

نیاز به Android SDK (این ماشین به‌دلیل فیلتر `dl.google.com` و `maven.google.com` نمی‌تواند آن را نصب کند):

```bash
npm ci
npm run apk:release     # یا apk:debug
```

خروجی: `android/app/build/outputs/apk/release/app-release.apk`

## ساختار

```
index.html  styles.css  app.js     ← کد اصلی اپ (در ریشه، برای مرورگر)
fonts/                             ← فونت‌های محلی (وزیرمتن متغیر + لاله‌زار) — اپ بدون اینترنت هم درست رندر می‌شود
vendor/chart.umd.js                ← Chart.js محلی (بدون CDN)
scripts/sync-www.js                ← کپی سه فایل + fonts/ + vendor/ به www/
capacitor.config.json              ← تنظیمات پکیج اندروید
www/                               ← تولیدشده، gitignore شده
android/                           ← پروژه native که cap sync به‌روزرسانی می‌کند
keystore/                          ← کلید امضا، gitignore شده
.github/workflows/android-apk.yml  ← بیلد CI
```

`android/app/src/main/assets/public` و فایل‌های پیکربندی تولیدی عمداً commit نشده‌اند؛ `npx cap sync android` در CI آن‌ها را می‌سازد.

## هشدار دربارهٔ keystore

`keystore/anbarchi-release.jks` و رمز آن **فقط** راه امضای نسخه‌های بعدی هستند. اگر گم شوند، روی گوشی‌های نصب‌شده نمی‌توانید آپدیت بدهید و باید uninstall/reinstall انجام شود (با از دست رفتن دادهٔ محلی). از هر دو نسخهٔ پشتیبان بیرون از این ماشین نگه دارید.

 این پوشه در `.gitignore` است و هرگز push نمی‌شود.

## نکات فنی

- `androidScheme: https` → اپ در origin ایمن اجرا می‌شود، پس `crypto.randomUUID` و APIهای secure-context در دسترس‌اند.
- تاریخ شمسی: تبدیل تقویم داخل خود `app.js` است (بدون کتابخانه و بدون وابستگی به ICU). تاریخ‌ها در داده‌ها به‌صورت ISO میلادی ذخیره می‌شوند تا فاکتورهای قبلی خراب نشوند، اما هر چیزی که کاربر می‌بیند یا وارد می‌کند شمسی است — فیلد تاریخ با تقویم شمسی، لیست فاکتورها، چاپ فاکتور، و نمودار فروش بر اساس ماه‌های سال شمسی.
- بدون وابستگی به اینترنت: فونت‌ها، آیکون‌ها (SVG درون‌خطی) و Chart.js همه محلی‌اند؛ اپ بسته‌بندی‌شده هیچ درخواستی به بیرون نمی‌فرستد.
- چاپ فاکتور: در مرورگر `window.print()`؛ در اندروید چون WebView هندلر چاپ ندارد، فایل HTML خودکفا در پوشهٔ Cache نوشته می‌شود و شیت اشتراک‌گذاری باز می‌شود (از Chrome → Print).
- ریسپانسیو موبایل: نوار تب پایین، تبدیل جدول‌ها به کارت، تاچ‌تارگت ۴۴px، `safe-area-inset`، و خاموش‌کردن `backdrop-filter` روی دستگاه لمسی.
- `minSdk 23` (اندروید ۶) تا `targetSdk 35` (اندروید ۱۵).
