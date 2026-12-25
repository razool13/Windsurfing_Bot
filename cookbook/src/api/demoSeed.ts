import type { Cook, Recipe, RecipeDraft, Step } from '../domain/types'

const t = (min: number, max = min, label = '') => [{ label, min, max }]
const st = (method: Step['method'], text: string, timers: Step['timers'] = [], x: Partial<Step> = {}): Step => ({ method, text, timers, ...x })
const cook = (recipeId: string, userName: string, rating: number, note: string): Cook => ({ id: `${recipeId}-${userName}`, recipeId, userId: userName, userName, rating, note, createdAt: '2026-01-02T10:00:00Z' })
const rx = (id: string, ownerId: string, ownerName: string, title: string, category: Recipe['category'], servings: string, ing: [string, string][], steps: Step[], cooks: Cook[] = []): Recipe => ({
  id, ownerId, ownerName, title, category, servings, description: '', ground: false, notes: '', source: '', createdAt: '2026-01-01T10:00:00Z',
  ingredients: ing.map(([name, amount]) => ({ name, amount })), steps, cooks,
})

export const DEMO_RECIPES: Recipe[] = [
  rx('d1', 'יואב', 'יואב', 'בריסקט מעושן', 'בקר', '10 מנות', [['בריסקט שלם', '5 ק"ג'], ['מלח גס', '60 גרם'], ['פלפל שחור גרוס', '60 גרם'], ['חרדל', '3 כפות']], [
    st('prep', 'מנקים שומן קשה, מורחים שכבה דקה של חרדל ומתבלים מכל הצדדים.', t(20)),
    st('smoke', 'מעשנים עם השומן כלפי מעלה, עד שנוצר קרום כהה.', t(480), { tempC: 110, wood: 'אלון', targetC: 74 }),
    st('smoke', 'עוטפים בנייר קצבים וממשיכים עד שהמדחום נכנס כמו לחמאה.', t(300), { tempC: 120, wood: 'אלון', targetC: 95, wrap: true }),
    st('prep', 'נותנים לבשר לנוח עטוף בצידנית סגורה, ופורסים נגד כיוון הסיבים.', t(120)),
  ], [cook('d1', 'דנה', 5, 'עטפתי ב-72 מעלות ויצא עסיסי מאוד.'), cook('d1', 'מיכל', 4, 'בפעם הבאה פחות פלפל.')]),
  rx('d2', 'me', 'אני', 'אנטריקוט סו-ויד וצריבה', 'בקר', '2 מנות', [['אנטריקוט', '2 נתחים'], ['מלח', 'לפי הטעם'], ['חמאה', '30 גרם'], ['טימין', '3 ענפים']], [
    st('sous_vide', 'אוטמים עם טימין ומבשלים באמבט.', t(120), { tempC: 54.5, thicknessCm: 4, sear: true }),
    st('prep', 'מייבשים היטב במגבת נייר. זה הסוד לצריבה טובה.', t(5)),
    st('grill', 'צורבים על גחלים לוהטות, הופכים פעם אחת ומורחים חמאה.', t(3), { heat: 'ישיר', sideMinutes: 1.5 }),
  ], [cook('d2', 'יואב', 5, 'צריבה של דקה וחצי מכל צד זה בדיוק.')]),
  rx('d3', 'מיכל', 'מיכל', 'פוקצ׳ה עם זיתים', 'לחם', '8 מנות', [['קמח לחם', '500 גרם'], ['מים פושרים', '400 גרם'], ['שמרים יבשים', '5 גרם'], ['מלח', '10 גרם'], ['שמן זית', '60 גרם']], [
    st('prep', 'מערבבים את הבצק ומקפלים כמה פעמים בקערה.', t(15)), st('prep', 'מתפיחים עד הכפלה ומעבירים לתבנית משומנת.', t(150)),
    st('bake', 'עושים גומות באצבעות, מפזרים זיתים ורוזמרין ואופים עד הזהבה.', t(20, 24), { tempC: 230, ovenMode: 'טורבו', pan: '30×40' }),
  ], [cook('d3', 'דנה', 5, 'הילדים חיסלו חצי תבנית.')]),
  rx('d4', 'דנה', 'דנה', 'פרגיות על האש', 'עוף', '4 מנות', [['פרגיות', '1 ק"ג'], ['שמן זית', '3 כפות'], ['פפריקה מעושנת', '1 כף'], ['לימון', '1']], [
    st('prep', 'משרים במרינדה במקרר.', t(120)), st('grill', 'צולים על אש בינונית-גבוהה.', t(10), { heat: 'ישיר', sideMinutes: 5, targetC: 74 }),
  ], [cook('d4', 'יואב', 4, 'הוספתי צ׳ילי.')]),
  rx('d5', 'יואב', 'יואב', 'חזה עוף סו-ויד', 'עוף', '3 מנות', [['חזה עוף', '3 נתחים'], ['מלח', '10 גרם'], ['שמן זית', '2 כפות']], [
    st('sous_vide', 'אוטמים כל נתח בנפרד ומבשלים באמבט.', t(90), { tempC: 58, thicknessCm: 3, sear: true }), st('grill', 'צורבים מהר משני הצדדים.', t(2), { heat: 'ישיר', sideMinutes: 1 }),
  ]),
  rx('d6', 'דנה', 'דנה', 'סטייק דג בתנור עם לימון', 'דגים', '4 מנות', [['סטייקים של דג לבן', '4'], ['לימון', '2'], ['צלפים', 'חופן'], ['שמן זית', '6 כפות']], [
    st('prep', 'מעסים את הדג בשמן ומניחים מעליו פרוסות לימון.'), st('bake', 'אופים עד שהבשר מתפורר במזלג.', [...t(15, 15, 'בלי עצם'), ...t(25, 25, 'עם עצם')], { tempC: 200, targetC: 63 }),
  ]),
  rx('d7', 'דנה', 'דנה', 'גולש בקר בסיר', 'בקר', '6 מנות', [['כתף בקר בקוביות', '1.5 ק"ג'], ['בצל', '4'], ['פפריקה מתוקה', '3 כפות'], ['תפוחי אדמה', '6'], ['ציר בקר', '1 ליטר']], [
    st('cook', 'משחימים את הבשר במנות ומוציאים לצלחת.', t(15), { heat: 'גבוהה', vessel: 'סיר כבד' }), st('cook', 'מטגנים את הבצל עד הזהבה, ומוסיפים פפריקה מחוץ לאש.', t(12), { heat: 'בינונית', vessel: 'סיר כבד' }),
    st('cook', 'מחזירים את הבשר, מכסים בציר ומבשלים בבעבוע עדין. את תפוחי האדמה מוסיפים ב-40 הדקות האחרונות.', t(150), { heat: 'נמוכה', vessel: 'סיר מכוסה' }),
  ], [cook('d7', 'יואב', 5, 'למחרת עוד יותר טוב.')]),
]

export const DEMO_SCAN: { draft: RecipeDraft; sourceLines: string[]; uncertain: string[] } = {
  draft: {
    title: 'כתף טלה בצלייה איטית', description: '', category: 'טלה', ground: false, servings: '6', notes: '', source: '',
    ingredients: [{ name: 'כתף טלה עם עצם', amount: '2 ק"ג (במקור: 4½ lb)' }, { name: 'שיני שום', amount: '', uncertain: true }, { name: 'שמן זית', amount: '2 כפות' }, { name: 'מלח גס', amount: '1 כף' }],
    steps: [
      st('bake', 'משפשפים בשמן, שום ומלח וצולים מכוסה עד שהבשר מתפרק.', t(240, 240, 'צלייה'), { tempC: 163, targetC: 91 }),
      st('grill', 'חושפים ומשחימים על גחלים לוהטות לפני ההגשה.', [], { heat: 'ישיר', uncertain: ['timers'] }),
    ],
  },
  sourceLines: ['Slow-Roasted Lamb Shoulder', 'Serves 6', '1 lamb shoulder, bone in (4½ lb)', '[?] cloves garlic', '2 tbsp olive oil', '1 tbsp coarse salt', 'Heat oven to 325°F. Rub the lamb with oil, garlic and salt. Roast, covered, for 4 hours, until the meat reaches 195°F and pulls apart.', 'Uncover and brown over hot coals before serving.'],
  uncertain: ['כמות השום מוכתמת בצילום'],
}
