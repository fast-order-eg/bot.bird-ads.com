# 📌 ملف تسليم واستكمال المشروع (Bird Ads Bot)

> **تاريخ التحديث الأخير:** 30 نوفمبر 2026  
> **الهدف من الملف:** تلخيص كل تفاصيل المشروع، إحنا كنا واقفين فين، المشاكل اللي اتحلت، والخطوات الجاية بالترتيب بحيث لو فتحت في أي جلسة جديدة تقدر تكمل علطول بدون أي تشتت.

---

## 1. نظرة عامة على المشروع (Project Overview)
- **المشروع:** منصة بوتات وتواصل ذكي **Bird Ads** (`bot.bird-ads.com`).
- **الوظيفة:** إدارة الصفحات والرد الآلي على رسائل فيسبوك ماسنجر، إنستجرام، وواتساب، مع نظام ردود سريعة بالصور ونظام تدوير الأدمنز (Round-Robin) لتفادي حظر الحسابات.
- **مسار المشروع على جهازك:** `e:\programing\flutter project\bot.bird-ads.com`
- **بيانات السيرفر (Linux VPS):**
  - الاتصال بالسيرفر: `ssh my-cyberpanel`
  - مسار المشروع على السيرفر: `/home/bird-ads.com/bot.bird-ads.com`
  - إدارة التشغيل: شغال بـ `PM2` تحت اسم: `whatsapp-bot` (رقم العملية 4).
  - أمر إعادة التشغيل: `ssh my-cyberpanel "pm2 restart whatsapp-bot"`
- **تطبيق ميتا (Meta / Facebook App):**
  - **معرف التطبيق (App ID):** `467899122293591`
  - **اسم التطبيق:** `bird ads`
  - **حالة التطبيق:** `Development Mode`
  - **الهدف الحالي الأساسي:** الحصول على موافقة ميتا (Meta App Review) على صلاحية **`pages_messaging` (Advanced Access)** عشان البوت يقدر يرد على أي عميل بدون ما نحتاج نضيفه كتستر.

---

## 2. المشاكل اللي واجهتنا وتم حلها في الجلسة السابقة
1. **مشكلة علامات الاستفهام في زرار الرد السريع (`???? ??????`):**
   - **السبب:** نقل الملف عبر أوامر PowerShell العادية بوظ ترميز الحروف العربي (UTF-8).
   - **الحل:** تم نقل ملف `controllers/messengerController.js` باستخدام `scp` مباشرة، وبكدا الزرار ظهر سليم باسم `📸 عرض الصور` ورجع يبعت الصور للعميل بنجاح.
2. **مشكلة ظهور حساب ليلي محمد بحالة سيلفي (Checkpoint) حمراء وبصورة صفحة تانية:**
   - **السبب:** كان كود فحص الحساب بيفترض إن أي خطأ لانتهاء الجلسة هو سيلفي، وكان بيعمم خطأ صفحة واحدة قديمة على الحساب كله، بالإضافة لسجل قديم تالف في قاعدة البيانات.
   - **الحل:** تم تعديل منطق الفحص في الكنترولر عشان يفرق بين انتهاء الجلسة والسيلفي الحقيقي، وتم تنظيف قاعدة البيانات بحذف السجلات الملغية (سجل 8 وسجل 11). دلوقتي الحسابات ظاهرة خضراء وشغالة 100%.
3. **لغز عدم ربط صفحتي "الطاووس" و "GAC" من حساب ليلي محمد:**
   - **السبب:** بعد فحص الـ Graph API، اتضح إن الصفحتين دول ملك "حسابات أعمال" (Business Portfolio): صفحة الطاووس ملك بيزنس `PC Gaming` وصفحة جاك ملك بيزنس `GAC`.
   - **قاعدة ميتا الصارمة:** فيسبوك بيمنع أي تطبيق ياخد توكن صفحة تابعة لبيزنس إلا إذا كان الشخص مضاف كـ **مسؤول أعمال (Business Admin / Full Control)** داخل إعدادات البيزنس في Meta Business Suite، ومش مجرد أدمن على الصفحة من بره. رادي ظهرت عنده الصفحات لأنه أدمن البيزنس نفسه.
4. **تحليل أسباب رفض ميتا الأخير (طلب 14 نوفمبر):**
   - **سبب الرفض الأول:** الفيديو اللي اتصور كان بيبعت رد على كومنت في بوست (Private Reply)، والمراجع طلب صراحة يشوف شات ماسنجر مباشر (رسالة من العميل داخل الماسنجر ⬅️ رد فوري من البوت في نفس الشاشة).
   - **سبب الرفض الثاني:** وجود منصة أندرويد متسجلة بالغلط في إعدادات التطبيق باسم وهمي (`com.yourcompany.newbirdy`) خلت ميتا تطلب رابط التطبيق على جوجل بلاي.

---

## 3. إحنا واقفين فين حالياً (Current Status)
- السيرفر شغال ومستقر تماماً وأحدث كود مرفوع عليه.
- لوحة التحكم (`bot.bird-ads.com/dashboard/messenger`) شغالة، والحسابات المسؤولة عن الرد ظاهرة خضراء ونشطة (أكونت Rady وأكونت ليلي محمد).
- صفحة `GAC` وصفحة `الطاووس` مربوطين وشغالين في اللوحة وبيردوا تلقائياً.
- زرار **📸 عرض الصور** شغال تمام مع الصور التوضيحية.
- كل اللي ناقصنا فقط هو **تصوير الفيديو وتقديمه لميتا** للموافقة على الإذن.

---

## 4. خطة العمل والخطوات المتبقية بالترتيب (Action Plan)

### الخطوة 1: حذف منصة Android من إعدادات ميتا
1. ادخل على حساب المطورين: [developers.facebook.com](https://developers.facebook.com)
2. افتح تطبيق `bird ads` (معرف: `467899122293591`).
3. ادخل من القائمة الجانبية على: **App settings (إعدادات التطبيق)** ⬅️ **Basic (أساسي)**.
4. انزل لآخر الصفحة عند قسم **المنصات (Platforms)**.
5. هتلاقي منصة اسمها **Android**، اضغط على زرار المسح / الحذف بتاعها، واضغط **Save changes (حفظ التغييرات)** تحت.

---

### الخطوة 2: تصفير شات العميل التجريبي قبل التصوير (لو احتاجت)
علشان البوت يبعت رسالة الترحيب وزرار الصور للعميل في الفيديو، لازم العميل ده ميكونش كلم الصفحة قبل كدا (أو نصفر سجله في الداتا بيز).  
لو هتجرب بأكونت كلم الصفحة قبل كدا، شغل الأمر ده على السيرفر لمسح سجله:
```bash
ssh my-cyberpanel "mysql -u birdads_bot -p'YOUR_DB_PASS' birdads_bot -e \"DELETE FROM messenger_conversations WHERE senderId = 'ID_العميل_التجريبي';\""
```

---

### الخطوة 3: تصوير فيديو الشاشة الجديد (مدة دقيقة واحدة فقط)
> **مهم جداً للمراجع:** اقسم الشاشة نصين، أو افتح صفحتين جنب بعض، واعمل ترجمة للموقع بالإنجليزي من المتصفح عشان المراجع يفهم بسهولة.

**سيناريو التصوير ثانية بثانية:**
1. **الثانية 00 إلى 15 (إظهار الربط في لوحة التحكم):**
   - افتح صفحة الداشبورد: `https://bot.bird-ads.com/dashboard/messenger`
   - شاور بالماوس على صفحة فيسبوك المربوطة (مثلاً صفحة `GAC`) والأكونت المسؤول عن الرد علشان المراجع يشوف الربط.
2. **الثانية 15 إلى 35 (إرسال رسالة مباشرة من الماسنجر):**
   - من شاشة تانية أو جهاز تاني، افتح شات الماسنجر الرسمي مع صفحة `GAC`.
   - اكتب رسالة بالإنجليزية مثلاً: `"Hello, I want details about products"` ودوس إرسال.
3. **الثانية 35 إلى 50 (استلام رد البوت التلقائي):**
   - وضح في الفيديو وصول الرد الفوري من البوت في نفس شاشة الماسنجر.
   - البوت هيبعت الرسالة الترحيبية مع زرار الرد السريع: `📸 عرض الصور`.
4. **الثانية 50 إلى 60 (التفاعل مع الزرار وعرض الصور):**
   - اضغط على زرار `📸 عرض الصور`.
   - وضح وصول مجموعة صور المنتجات فوراً داخل شات الماسنجر.
   - كده الفيديو غطى كل شروط المراجع (Asset Selection + Live Send + Delivered Native Message).

---

### الخطوة 4: النصوص الجاهزة لتقديم طلب المراجعة (Copy & Paste)
في شاشة التقديم لصلاحية `pages_messaging`:

- **خانة شرح طريقة الاستخدام (How is your app using pages_messaging?):**
```text
Our platform (Bird Ads) is an automated customer service and CRM management tool for Facebook Pages. We use the pages_messaging permission to allow page admins to automate replies to incoming customer inquiries via Facebook Messenger. When a customer sends a message to the business page asking for information or product catalogs, our system automatically delivers a welcome response with interactive quick-reply buttons (such as viewing product photos). Once the user clicks the action button, the app delivers relevant product images directly inside the Messenger chat, providing seamless 24/7 customer support.
```

- **خانة ملاحظات الفيديو للمراجع (Notes for the reviewer regarding screencast):**
```text
In this video demonstration, we clearly show:
1. Asset selection: The connected Facebook Page (GAC) inside our app dashboard (bot.bird-ads.com).
2. Live send action: A customer sends a direct message ("Hello, I want details about products") inside the native Messenger app.
3. Live delivery: The automated reply is immediately delivered in the native Messenger client with a quick reply button.
4. Button interaction: Clicking the photo button delivers the requested product images directly inside the Messenger thread.
```

- **بيانات تسجيل دخول المراجع للمنصة (Test Credentials):**
```text
URL: https://bot.bird-ads.com/login
Email: mh@gmail.com
Password: (استخدم الباسورد الحالي لحساب التيست)
```

---

## 5. تعليمات برمجية مهمة للجلسات الجاية
- **نقل وتعديل الملفات:** أي ملف فيه نصوص عربي لازم يتنقل بالسيرفر عن طريق `scp` مش بأمر الكتابة في التيرمينال عشان ما يحصلش أي تشويه في الـ UTF-8.
- **إضافة حسابات تانية:** لو حبيت تضيف أكونت ليلي محمد لصفحات البيزنس مستقبلاً، لازم تدخل على Meta Business Suite وتضيف الأكونت كـ Business Admin للشركة المالكة للصفحة.
