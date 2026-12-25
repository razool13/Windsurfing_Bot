# ספר הבישול שלנו

אפליקציית מתכונים לקבוצה סגורה: סו-ויד, עישון, מנגל, אפייה ובישול, עם מצב בישול, אזהרות בטיחות וסריקת מתכונים מתמונות.

## הרצה במחשב

צריך Node 22 ומעלה.

```
npm install
npm run dev
```

בלי הגדרות האפליקציה עולה ב**מצב הדגמה**: נתונים לדוגמה, הכל נשמר בדפדפן בלבד.

## העלאה לאוויר

הכל במסלולים חינמיים. אל תוסיפו אמצעי תשלום ל-Gemini, וכך לא יהיה חיוב.

### 1. Supabase

1. יוצרים פרויקט ב-[supabase.com](https://supabase.com), באזור באירופה.
2. ב-SQL Editor מריצים את כל התוכן של `supabase/migrations/0001_init.sql`.
3. באותו מסך מגדירים מי המנהל, עם כתובת ה-Google שלכם:
   ```sql
   insert into public.app_setup(admin_email) values ('you@gmail.com');
   ```
4. ב-Edge Functions יוצרים פונקציה בשם `scan` עם שני הקבצים `index.ts` ו-`extract.ts` מהתיקייה `supabase/functions/scan`, ומכבים את Verify JWT. הפונקציה בודקת בעצמה מי פונה אליה.
5. ב-Edge Functions, תחת Secrets, מוסיפים `GEMINI_API_KEY` עם מפתח מ-[Google AI Studio](https://aistudio.google.com/apikey). את המפתח לא שומרים בקוד ולא שולחים בצ'אט.

### 2. כניסה עם Google

1. ב-[Google Cloud Console](https://console.cloud.google.com/apis/credentials) יוצרים OAuth client מסוג Web application.
2. ב-Authorized redirect URIs מוסיפים את הכתובת שמופיעה ב-Supabase תחת Authentication, Providers, Google.
3. מעתיקים את Client ID ו-Client Secret לאותו מסך ב-Supabase ומפעילים.
4. באותו מקום מכבים את הכניסה עם Email. היא לא בשימוש.

### 3. Cloudflare Pages

1. מחברים את הריפו. פקודת בנייה: `npm run build`. תיקיית פלט: `dist`.
2. מוסיפים משתני סביבה: `VITE_SUPABASE_URL` ו-`VITE_SUPABASE_ANON_KEY` (המפתח הציבורי, publishable או anon). שניהם מופיעים ב-Supabase תחת Project Settings.
3. את כתובת האתר שהתקבלה מוסיפים ב-Supabase תחת Authentication, URL Configuration: גם ב-Site URL וגם ב-Redirect URLs.

### 4. כניסה ראשונה

נכנסים עם חשבון ה-Google של המנהל, כותבים שם, ולוחצים "אני מנהל הקבוצה, וזו הכניסה הראשונה". משם יוצרים קישור הזמנה לחברים.

## טוב לדעת

- Supabase משהה פרויקט חינמי שלא נעשה בו שימוש. האפליקציה תגיד זאת, והמנהל מפעיל אותו מחדש בלוח הבקרה.
- אין גיבוי אוטומטי במסלול החינמי. במסך "הקבוצה" יש ייצוא של כל המתכונים לקובץ, בלי התמונות.
- במסלול החינמי של Gemini, Google רשאית להשתמש בתמונות שנסרקו. מסך הסריקה מזהיר על כך.
- ספי הבטיחות נמצאים ב-`src/domain/safety.ts`.
- המודל וההנחיות של הסריקה נמצאים ב-`supabase/functions/scan/extract.ts`.

## בדיקות

| פקודה | מה נבדק |
|---|---|
| `npm test` | כללי בטיחות, זמנים, חיפוש, טיימרים, פענוח סריקה |
| `npm run test:sql` | הרשאות ומכסות מול Postgres מקומי (צריך Postgres מותקן) |
| `npm run test:e2e` | מעבר על האפליקציה בדפדפן, במצב הדגמה (צריך Playwright) |
| `node e2e/real.mjs` | אותה אפליקציה מול Supabase מקומי ב-Docker. מוחק את הנתונים המקומיים |
| `node scripts/live-scan.mts page.jpg` | סריקה אמיתית אחת ב-Gemini |

להרצת `e2e/real.mjs`: `npx supabase start`, אחר כך `npx supabase functions serve --env-file <קובץ>` עם השורה `GEMINI_BASE_URL=http://host.docker.internal:8787`, ולהעביר את `SB_KEY` ו-`SB_SECRET` מתוך `npx supabase status`.
