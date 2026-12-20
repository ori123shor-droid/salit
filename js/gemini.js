(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const STORAGE_KEY = 'salit_gemini_api_key';
  const MODEL = 'gemini-2.5-flash';

  function getApiKey() {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  }

  function setApiKey(key) {
    try {
      const clean = String(key || '').trim();
      if (clean) localStorage.setItem(STORAGE_KEY, clean);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  function isEnabled() {
    return Boolean(getApiKey());
  }

  async function callGeminiJSON(prompt) {
    const key = getApiKey();
    if (!key) throw new Error('NO_KEY');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) {
      throw new Error(`GEMINI_HTTP_${res.status}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('GEMINI_EMPTY');
    return JSON.parse(text);
  }

  const VALID_CATS = [
    'produce', 'dairy', 'bakery', 'meat', 'pantry', 'frozen', 'drinks', 'snacks', 'home', 'baby_pets', 'other'
  ];

  function sanitizeItems(rawArr, customOverrides) {
    if (!Array.isArray(rawArr)) return [];
    return rawArr
      .map((it) => {
        const name = String(it?.name || '').trim();
        if (!name) return null;
        const norm = Salit.categories.normalizeHe(name);
        const overrideCat = customOverrides && customOverrides[norm];
        const cat = overrideCat || (VALID_CATS.includes(it.category) ? it.category : Salit.categories.categorize(name, customOverrides));
        const qty = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
        return {
          name,
          quantity: qty,
          unit: String(it.unit || '').trim(),
          note: String(it.note || '').trim(),
          category: cat
        };
      })
      .filter(Boolean);
  }

  async function parseFreeTextAI(text, customOverrides) {
    const prompt = `אתה עוזר חכם לרשימת קניות ישראלית בעברית.
פרק את הודעת המשתמש הבאה לרשימת פריטים לקנייה בסופר.
החזר מערך JSON בלבד (ללא טקסט נוסף) שבו כל איבר הוא אובייקט עם השדות:
- "name": שם המוצר הנקי בעברית (למשל "חלב", "עגבניות", "קוטג'")
- "quantity": מספר (ברירת מחדל 1)
- "unit": יחידת מידה קצרה בעברית אם צוינה (כמו "ק\\"ג", "גרם", "ליטר", "חבילה", "מארז", "שקית", "צרור") או ""
- "note": הערה קצרה אם צוינה (מותג, אחוז שומן, סוג) או ""
- "category": אחד מ- ${VALID_CATS.join(', ')}

הודעת המשתמש:
"""
${text}
"""`;

    const parsed = await callGeminiJSON(prompt);
    const arr = Array.isArray(parsed) ? parsed : parsed.items;
    return sanitizeItems(arr, customOverrides);
  }

  async function extractRecipeAI(recipeText, customOverrides, existingItems) {
    const prompt = `אתה עוזר חכם לרשימת קניות ישראלית בעברית.
חלץ מתוך המתכון הבא אך ורק את המצרכים שצריך לקנות בסופר (התעלם מהוראות הכנה).
נקה תיאורי הכנה כמו "קצוץ", "פרוס", "מגורד".
החזר מערך JSON בלבד שבו כל איבר הוא אובייקט עם:
- "name": שם המצרך הנקי בעברית
- "quantity": מספר (ברירת מחדל 1)
- "unit": יחידת מידה קצרה בעברית אם רלוונטי או ""
- "note": הערה קצרה אם רלוונטי או ""
- "category": אחד מ- ${VALID_CATS.join(', ')}

המתכון:
"""
${recipeText}
"""`;

    const parsed = await callGeminiJSON(prompt);
    const arr = Array.isArray(parsed) ? parsed : parsed.items;
    const clean = sanitizeItems(arr, customOverrides);

    const existingNorms = new Set(
      (existingItems || [])
        .filter((it) => !it.checked)
        .map((it) => Salit.categories.normalizeHe(it.name))
    );

    return clean.map((item) => {
      const norm = Salit.categories.normalizeHe(item.name);
      const alreadyInList = existingNorms.has(norm);
      const isStaple = Salit.recipe.isPantryStaple(item.name);
      return {
        ...item,
        alreadyInList,
        isStaple,
        selected: !alreadyInList && !isStaple
      };
    });
  }

  async function parseCouponsAI(rawText) {
    const prompt = `אתה עוזר חכם לסינון הודעות קופונים ותווי קנייה בישראל בעברית.
קבלת הודעת SMS, מייל או וואטסאפ שיכולה להכיל קופון אחד או מספר קופונים נפרדים (למשל 3 תווים של לאומי בונוס).
סנן החוצה ברכות, משפטי הסרה, אופן מימוש ותקנונים, והחזר מערך JSON בלבד שבו כל איבר הוא קופון נפרד עם השדות:
- "store": שם החנות או הרשת בעברית (למשל "קרפור" במקום Carrefour, "שופרסל", "סופר-פארם") או "קופון כללי"
- "summary": תיאור קצר ונקי של ההטבה או השווי בלבד (למשל "תו קנייה בשווי 240 ₪" או "25 ₪ הנחה בקנייה מעל 200 ₪")
- "code": קוד הקופון / מספר התו למימוש אם קיים, אחרת ""
- "cvv": קוד אימות (CVV) אם קיים, אחרת ""
- "expiry": תוקף הכרטיס/קופון (כמו "12/31" או "31/12/2026") אם קיים, אחרת ""
- "link": קישור למימוש (לא קישור הסרה!) אם קיים, אחרת ""

ההודעה:
"""
${rawText}
"""`;

    const parsed = await callGeminiJSON(prompt);
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.coupons) ? parsed.coupons : [parsed];
    const clean = arr
      .filter((obj) => obj && typeof obj === 'object')
      .map((obj) => ({
        store: String(obj.store || 'קופון כללי').trim(),
        summary: String(obj.summary || 'קופון שמור').trim(),
        code: String(obj.code || '').trim(),
        cvv: String(obj.cvv || '').trim(),
        expiry: String(obj.expiry || '').trim(),
        link: String(obj.link || '').trim(),
        rawText: String(rawText || '').trim()
      }));
    if (!clean.length) throw new Error('GEMINI_BAD_COUPON');
    return clean;
  }

  Salit.gemini = {
    getApiKey,
    setApiKey,
    isEnabled,
    parseFreeTextAI,
    extractRecipeAI,
    parseCouponsAI
  };
})(window);
