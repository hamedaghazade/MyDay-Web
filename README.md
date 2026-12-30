# MyDay Web

نسخهٔ وب برنامهٔ MyDay؛ با هدف ارائهٔ تجربه‌ای واکنش‌گرا برای موبایل، تبلت و دسکتاپ.

## فناوری‌ها

- React و TypeScript
- Vite
- Firebase Authentication با ورود از طریق حساب Google
- Cloud Firestore برای همگام‌سازی داده‌های کاربر
- GitHub Pages برای میزبانی

## انتشار

وب‌سایت از طریق GitHub Actions و در مسیر زیر منتشر می‌شود:

https://hamedaghazade.github.io/MyDay-Web/

Workflow انتشار با Push به شاخهٔ `main` اجرا می‌شود. برای فعال‌سازی اولیه، در تنظیمات مخزن به مسیر **Settings → Pages → Build and deployment** بروید و **GitHub Actions** را به‌عنوان Source انتخاب کنید.

Workflow برای ساخت برنامه به این GitHub Actions Repository Secrets نیاز دارد:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

دامنهٔ `hamedaghazade.github.io` نیز باید در Firebase Authentication به‌عنوان Authorized domain ثبت شود تا ورود Google از وب‌سایت مجاز باشد.

## امنیت و داده‌ها

- احراز هویت از طریق Firebase Authentication انجام می‌شود.
- دسترسی به داده‌ها باید با قوانین امنیتی Firestore محدود به مالک هر داده باشد.
- مقادیر پیکربندی Firebase در زمان Build از GitHub Actions Secrets خوانده می‌شوند؛ کلید خصوصی یا اطلاعات حساب سرویس نباید در خروجی وب قرار بگیرند.
- ساختار اسناد و شناسهٔ دیتابیس Firestore باید با نسخهٔ اندروید یکسان بماند.

## توسعه

```bash
npm install
npm run dev
npm test
npm run build
```

تغییرات از طریق شاخه‌های مستقل و Pull Request بازبینی می‌شوند.
