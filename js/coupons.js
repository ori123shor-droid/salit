(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const SAMPLE_COUPON_SMS = `היי אורי! שופרסל מפנקת אותך בהטבה אישית לחברי המועדון 🎉
קיבלת קופון 25 ש"ח הנחה בקנייה מעל 200 ש"ח בסניפים ובאונליין!
קוד קופון למימוש בקופה: SHUF-2598
בתוקף עד 31.12.2026. אין כפל מבצעים, בכפוף לתקנון. ט.ל.ח.
להסרה מרשימת התפוצה השב הסר או לחץ: https://unsubscribe.example.com/stop`;

  const KNOWN_STORES = [
    'שופרסל דיל', 'שופרסל שלי', 'שופרסל אונליין', 'שופרסל',
    'רמי לוי', 'סופר-פארם', 'סופר פארם', 'סופרפארם', 'Be פארם', 'בי פארם',
    'קרפור', 'יוחננוף', 'ויקטורי', 'אושר עד', 'חצי חינם', 'טיב טעם',
    'יינות ביתן', 'מחסני השוק', 'קשת טעמים', 'סופר יודה', 'AM:PM', 'AMPM',
    'וולט', 'Wolt', 'תן ביס', '10bis', 'BuyMe', 'ביי מי', 'מקס סטוק',
    'איקאה', 'IKEA', 'ACE', 'הום סנטר', 'פוקס הום', 'פוקס', 'גולף', 'קסטרו',
    'זארה', 'דקטלון', 'KSP', 'אייבורי', 'באג', 'סטימצקי', 'צומת ספרים',
    'גוד פארם', 'פרשמרקט', 'סטופ מרקט', 'דור אלון', 'פז', 'ילו', 'Yellow', 'סונול', 'מנטה'
  ];

  // Boilerplate / SMS spam patterns to remove when filtering relevant coupon text
  const NOISE_SENTENCE_PATTERNS = [
    /להסר[הת]\s+.*$/i,
    /להפסקת\s+קבלת\s+.*$/i,
    /השב\s+["']?הסר["']?.*$/i,
    /שלח[ו]?\s+["']?(הסר|9|stop)["']?.*$/i,
    /בכפוף\s+לתקנון[^.\n]*/gi,
    /תקנון\s+המבצע[^.\n]*/gi,
    /ט\.?ל\.?ח\.?/gi,
    /התמונה\s+להמחשה\s+בלבד/gi,
    /אין\s+כפל\s+(מבצעים|הנחות|הטבות)[^.\n]*/gi,
    /עד\s+גמר\s+המלאי/gi,
    /הודעה\s+זו\s+נשלחה[^.\n]*/gi,
    /פרסומת[:\s-]*/gi,
    /^(היי|שלום|הי|לקוח\/?ה?\s+יקר\/?ה?|חבר\/?ת?\s+מועדון\s+יקר\/?ה?)[,!\sא-ת]{0,24}[!.,\n]*/i
  ];

  function extractUrls(text) {
    const matches = text.match(/https?:\/\/[^\s<>")]+/gi) || [];
    // Filter out obvious unsubscribe links
    return matches.filter((u) => !/(unsub|optout|remove|stop|hasara)/i.test(u));
  }

  function detectStore(text) {
    const lower = text.toLowerCase();
    for (let i = 0; i < KNOWN_STORES.length; i++) {
      if (lower.includes(KNOWN_STORES[i].toLowerCase())) {
        return KNOWN_STORES[i];
      }
    }
    // Check "מאת: <store>" or "<store>:" at start
    const colonStart = text.trim().match(/^([א-תA-Za-z0-9\s"'&-]{2,22}):\s+/);
    if (colonStart && !/^(קוד|תוקף|הטבה|קופון|מבצע|הנחה|פרסומת|תזכורת)$/i.test(colonStart[1].trim())) {
      return colonStart[1].trim();
    }
    return '';
  }

  function extractCode(text) {
    // Strip URLs first so URL slugs aren't mistaken for coupon codes
    const noUrls = text.replace(/https?:\/\/[^\s]+/gi, ' ');

    // 1. Explicit label followed by code
    const labeledPatterns = [
      /(?:קוד\s+(?:קופון|הטבה|שובר|הנחה|מימוש|למימוש|מבצע|אישי|בקופה)(?:\s+למימוש(?:\s+בקופה)?)?|קוד|שובר|ברקוד|coupon(?:\s+code)?|promo(?:\s+code)?|code)\s*[:\-–]?\s*["'״׳]?([A-Za-z0-9][A-Za-z0-9\-_]{3,24})["'״׳]?/i
    ];
    for (let i = 0; i < labeledPatterns.length; i++) {
      const m = noUrls.match(labeledPatterns[i]);
      if (m && m[1]) {
        const candidate = m[1].trim();
        // Exclude pure date like 31-12-2026
        if (!/^\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}$/.test(candidate)) {
          return candidate;
        }
      }
    }

    // 2. Standalone uppercase+digit promo code (e.g. SHUF2598, SAVE20, SP-99214)
    const promoMatch = noUrls.match(/\b([A-Z]{2,}[A-Z0-9\-_]*\d[A-Z0-9\-_]*)\b/);
    if (promoMatch) return promoMatch[1];

    // 3. Long standalone numeric voucher code (6-16 digits, not a phone number starting with 05/07/02/03/04/08/09)
    const numMatches = noUrls.match(/\b(\d{6,16})\b/g) || [];
    for (let i = 0; i < numMatches.length; i++) {
      if (!/^0[2-9]/.test(numMatches[i])) {
        return numMatches[i];
      }
    }

    return '';
  }

  function extractExpiry(text) {
    const patterns = [
      /(?:בתוקף\s+עד|תקף\s+עד|תוקף(?:\s+עד)?|עד\s+תאריך|עד\s+ל?(?:יום)?|valid\s+until|exp(?:ires)?)\s*[:\-]?\s*(\d{1,2}[./\-]\d{1,2}(?:[./\-]\d{2,4})?)/i,
      /\b(\d{1,2}[./]\d{1,2}[./](?:20)?\d{2})\b/
    ];
    for (let i = 0; i < patterns.length; i++) {
      const m = text.match(patterns[i]);
      if (m && m[1]) {
        return normalizeDateDisplay(m[1]);
      }
    }
    return '';
  }

  function normalizeDateDisplay(raw) {
    const parts = raw.split(/[./\-]/).map((p) => p.trim());
    if (parts.length < 2) return raw;
    const d = parts[0].padStart(2, '0');
    const m = parts[1].padStart(2, '0');
    let y = parts[2] || String(new Date().getFullYear());
    if (y.length === 2) y = '20' + y;
    return `${d}/${m}/${y}`;
  }

  function parseExpiryDateObj(ddmmyyyy) {
    if (!ddmmyyyy) return null;
    const parts = ddmmyyyy.split('/').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    // End of expiry day
    return new Date(parts[2], parts[1] - 1, parts[0], 23, 59, 59);
  }

  function getExpiryStatus(expiryStr) {
    const dt = parseExpiryDateObj(expiryStr);
    if (!dt) return { label: expiryStr || '', state: 'none' };
    const now = new Date();
    const diffDays = Math.ceil((dt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return { label: `פג תוקף (${expiryStr})`, state: 'expired' };
    if (diffDays === 0) return { label: `פג היום! (${expiryStr})`, state: 'soon' };
    if (diffDays <= 5) return { label: `עוד ${diffDays} ימים (${expiryStr})`, state: 'soon' };
    return { label: `עד ${expiryStr}`, state: 'ok' };
  }

  function extractOfferSummary(rawText, store, code, expiry) {
    // Try to find the core discount/offer sentence first
    const cleanedLines = rawText
      .replace(/\r\n/g, '\n')
      .split(/\n+/)
      .map((line) => {
        let s = line.trim();
        // Remove URLs
        s = s.replace(/https?:\/\/[^\s]+/gi, '').trim();
        // Remove noise patterns
        NOISE_SENTENCE_PATTERNS.forEach((re) => {
          s = s.replace(re, ' ');
        });
        // Remove explicit code/expiry labels already extracted separately
        if (code) {
          s = s.replace(new RegExp(`(?:קוד\\s+(?:קופון|הטבה|שובר|הנחה|מימוש|למימוש)(?:\\s+למימוש(?:\\s+בקופה)?)?|קוד|שובר|ברקוד)\\s*[:\\-–]?\\s*["'״׳]?${escapeRegExp(code)}["'״׳]?`, 'gi'), '');
          s = s.replace(new RegExp(escapeRegExp(code), 'g'), '');
        }
        s = s.replace(/(?:בתוקף\s+עד|תקף\s+עד|תוקף(?:\s+עד)?)\s*[:\-]?\s*\d{1,2}[./\-]\d{1,2}(?:[./\-]\d{2,4})?\.?/gi, '');
        s = s.replace(/^\s*(קיבלת(?:ם)?\s+(?:קופון|הטבה)?|מגיע\s+לך|מפנקי?ם?\s+אותך\s+ב?)\s*/i, '');
        s = s.replace(/[🎉🎁✨🔥💥👇➡️]+/g, ' ');
        s = s.replace(/(?:\.\s*){2,}/g, '. ');
        s = s.replace(/\s+\./g, '.');
        s = s.replace(/\s+/g, ' ').replace(/^[\s,.:;\-–!]+|[\s,.:;\-–]+$/g, '').trim();
        return s;
      })
      .filter((s) => s.length >= 3);

    // Prioritize lines containing discount/offer signals (%, ש"ח, ₪, הנחה, חינם, 1+1, מתנה, בקנייה)
    const offerSignal = /(%|₪|ש"ח|ש״ח|שח|הנחה|חינם|מתנה|1\+1|2\+1|בקנייה|מעל|הטבה|קופון|שובר)/i;
    const offerLines = cleanedLines.filter((l) => offerSignal.test(l));

    let chosen = offerLines.length ? offerLines.slice(0, 2).join(' • ') : cleanedLines.slice(0, 2).join(' • ');

    // Remove redundant store prefix ("שופרסל: ..." or "שופרסל ...") if already shown in header
    if (store) {
      const storePrefixRe = new RegExp(`^${escapeRegExp(store)}\\s*[:\\-–•]?\\s+`, 'i');
      const stripped = chosen.replace(storePrefixRe, '').trim();
      if (stripped.length >= 6) chosen = stripped;
    }

    if (!chosen) {
      chosen = store ? `קופון ל-${store}` : 'קופון שמור';
    }

    return chosen.slice(0, 140);
  }

  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function parseCouponLocal(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;

    const store = detectStore(text);
    const code = extractCode(text);
    const expiry = extractExpiry(text);
    const urls = extractUrls(text);
    const summary = extractOfferSummary(text, store, code, expiry);

    return {
      store: store || 'קופון כללי',
      summary,
      code,
      expiry,
      link: urls[0] || '',
      rawText: text
    };
  }

  Salit.coupons = {
    SAMPLE_COUPON_SMS,
    parseCouponLocal,
    getExpiryStatus
  };
})(window);
