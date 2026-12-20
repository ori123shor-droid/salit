(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const SAMPLE_COUPON_SMS = `איזה כיף שרכשת הטבה בלאומי בונוס.
ברכישת תו תו בונוס - תו קנייה בשווי 240 ₪ לרשת Carrefour
קיבלת תוספת של 20.00%.
שווי התו הינו ₪240.
הקוד למימוש ההטבה תו בונוס - תו קנייה בשווי 240 ₪ לרשת Carrefour הינו: 9376-7601-9958-7714
תוקף: 12/31
קוד אימות (CVV): 200

ברכישת תו תו בונוס - תו קנייה בשווי 240 ₪ לרשת Carrefour
קיבלת תוספת של 20.00%.
שווי התו הינו ₪240.
הקוד למימוש ההטבה תו בונוס - תו קנייה בשווי 240 ₪ לרשת Carrefour הינו: 9376-7601-9961-7719
תוקף: 12/31
קוד אימות (CVV): 264

תוקף למימוש ההטבה: 15-12-2031
בכפוף לתקנון התוכנית ופרטי ההטבה.`;

  // [pattern, canonical Hebrew display name] (ordered longest-first)
  const STORE_ALIASES = [
    ['שופרסל דיל', 'שופרסל דיל'],
    ['שופרסל שלי', 'שופרסל שלי'],
    ['שופרסל אונליין', 'שופרסל'],
    ['שופרסל', 'שופרסל'],
    ['shufersal', 'שופרסל'],
    ['carrefour', 'קרפור'],
    ['קרפור', 'קרפור'],
    ['רמי לוי', 'רמי לוי'],
    ['rami levy', 'רמי לוי'],
    ['סופר-פארם', 'סופר-פארם'],
    ['סופר פארם', 'סופר-פארם'],
    ['סופרפארם', 'סופר-פארם'],
    ['super-pharm', 'סופר-פארם'],
    ['super pharm', 'סופר-פארם'],
    ['be פארם', 'Be פארם'],
    ['בי פארם', 'Be פארם'],
    ['גוד פארם', 'גוד פארם'],
    ['יוחננוף', 'יוחננוף'],
    ['ויקטורי', 'ויקטורי'],
    ['victory', 'ויקטורי'],
    ['אושר עד', 'אושר עד'],
    ['חצי חינם', 'חצי חינם'],
    ['טיב טעם', 'טיב טעם'],
    ['יינות ביתן', 'יינות ביתן'],
    ['מחסני השוק', 'מחסני השוק'],
    ['קשת טעמים', 'קשת טעמים'],
    ['פרשמרקט', 'פרשמרקט'],
    ['סטופ מרקט', 'סטופ מרקט'],
    ['סופר יודה', 'סופר יודה'],
    ['am:pm', 'AM:PM'],
    ['ampm', 'AM:PM'],
    ['וולט', 'וולט'],
    ['wolt', 'וולט'],
    ['תן ביס', 'תן ביס'],
    ['10bis', 'תן ביס'],
    ['buyme', 'BuyMe'],
    ['ביי מי', 'BuyMe'],
    ['מקס סטוק', 'מקס סטוק'],
    ['איקאה', 'איקאה'],
    ['ikea', 'איקאה'],
    ['הום סנטר', 'הום סנטר'],
    ['ace', 'ACE'],
    ['פוקס הום', 'פוקס הום'],
    ['פוקס', 'פוקס'],
    ['גולף', 'גולף'],
    ['קסטרו', 'קסטרו'],
    ['זארה', 'זארה'],
    ['דקטלון', 'דקטלון'],
    ['decathlon', 'דקטלון'],
    ['ksp', 'KSP'],
    ['אייבורי', 'אייבורי'],
    ['סטימצקי', 'סטימצקי'],
    ['צומת ספרים', 'צומת ספרים'],
    ['yellow', 'Yellow'],
    ['ילו', 'Yellow'],
    ['מנטה', 'מנטה']
  ];

  const NOISE_SENTENCE_PATTERNS = [
    /להסר[הת]\s+.*$/i,
    /להפסקת\s+קבלת\s+.*$/i,
    /השב\s+["']?הסר["']?.*$/i,
    /שלח[ו]?\s+["']?(הסר|9|stop)["']?.*$/i,
    /בכפוף\s+לתקנון[^.\n]*/gi,
    /תקנון\s+המבצע[^.\n]*/gi,
    /אופן\s+המימוש\s*:.*$/i,
    /על\s+מנת\s+לממש\s+את\s+ההטבה.*$/i,
    /איזה\s+כיף\s+שרכשת[^.\n]*/gi,
    /ט\.?ל\.?ח\.?/gi,
    /התמונה\s+להמחשה\s+בלבד/gi,
    /אין\s+כפל\s+(מבצעים|הנחות|הטבות)[^.\n]*/gi,
    /עד\s+גמר\s+המלאי/gi,
    /הודעה\s+זו\s+נשלחה[^.\n]*/gi,
    /פרסומת[:\s-]*/gi,
    /^(היי|שלום|הי|לקוח\/?ה?\s+יקר\/?ה?|חבר\/?ת?\s+מועדון\s+יקר\/?ה?)[,!\sא-ת]{0,24}[!.,\n]*/i
  ];

  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function extractUrls(text) {
    const matches = text.match(/https?:\/\/[^\s<>")]+/gi) || [];
    return matches.filter((u) => !/(unsub|optout|remove|stop|hasara)/i.test(u));
  }

  function detectStore(text) {
    const lower = text.toLowerCase();
    for (let i = 0; i < STORE_ALIASES.length; i++) {
      if (lower.includes(STORE_ALIASES[i][0])) {
        return STORE_ALIASES[i][1];
      }
    }
    // Check "לרשת <Name>"
    const chainMatch = text.match(/לרשת\s+([א-תA-Za-z0-9"'&-]{2,20})/);
    if (chainMatch) return chainMatch[1].trim();

    // Check "<store>:" at start
    const colonStart = text.trim().match(/^([א-תA-Za-z0-9\s"'&-]{2,22}):\s+/);
    if (colonStart && !/^(קוד|תוקף|הטבה|קופון|מבצע|הנחה|פרסומת|תזכורת|אופן המימוש|קוד אימות)$/i.test(colonStart[1].trim())) {
      return colonStart[1].trim();
    }
    return '';
  }

  function extractCvv(text) {
    const patterns = [
      /(?:קוד\s+אימות\s*(?:\(CVV\))?|CVV|CVC)\s*[:\-–]?\s*(\d{3,4})\b/i
    ];
    for (let i = 0; i < patterns.length; i++) {
      const m = text.match(patterns[i]);
      if (m && m[1]) return m[1].trim();
    }
    return '';
  }

  function extractCode(text) {
    const noUrls = text.replace(/https?:\/\/[^\s]+/gi, ' ');
    // Mask CVV line so CVV isn't mistaken for coupon code
    const noCvv = noUrls.replace(/(?:קוד\s+אימות\s*(?:\(CVV\))?|CVV|CVC)\s*[:\-–]?\s*\d{3,4}/gi, ' ');

    // 1. 16-digit card-style voucher (e.g. 9376-7601-9958-7714)
    const cardMatch = noCvv.match(/\b(\d{4}(?:[-\s]\d{4}){3})\b/);
    if (cardMatch) return cardMatch[1].replace(/\s+/g, '-');

    // 2. "... הינו: <code>" / "... הוא: <code>" (common in Leumi Bonus, Max, Isracard)
    const heinuMatch = noCvv.match(/(?:הינו|הוא)\s*[:\-–]\s*["'״׳]?([A-Za-z0-9][A-Za-z0-9\-_]{3,28})["'״׳]?/);
    if (heinuMatch && !/^\d{1,2}[./\-]\d{1,2}[./\-]\d{2,4}$/.test(heinuMatch[1])) {
      return heinuMatch[1].trim();
    }

    // 3. Explicit label followed by code
    const labeledMatch = noCvv.match(
      /(?:קוד\s+(?:קופון|הטבה|שובר|הנחה|מימוש|למימוש|מבצע|אישי|בקופה)(?:\s+למימוש(?:\s+בקופה)?)?|קוד|שובר|ברקוד|coupon(?:\s+code)?|promo(?:\s+code)?|code)\s*[:\-–]?\s*["'״׳]?([A-Za-z0-9][A-Za-z0-9\-_]{3,28})["'״׳]?/i
    );
    if (labeledMatch && labeledMatch[1]) {
      const candidate = labeledMatch[1].trim();
      if (!/^\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}$/.test(candidate)) {
        return candidate;
      }
    }

    // 4. Standalone uppercase+digit promo code (e.g. SHUF-2598, SP99214)
    const promoMatch = noCvv.match(/\b([A-Z]{2,}[A-Z0-9\-_]*\d[A-Z0-9\-_]*)\b/);
    if (promoMatch) return promoMatch[1];

    // 5. Long standalone numeric voucher code (6-16 digits, not Israeli phone prefix)
    const numMatches = noCvv.match(/\b(\d{6,16})\b/g) || [];
    for (let i = 0; i < numMatches.length; i++) {
      if (!/^0[2-9]/.test(numMatches[i])) {
        return numMatches[i];
      }
    }

    return '';
  }

  function normalizeDateDisplay(raw) {
    const clean = raw.trim();
    // Card-style MM/YY (e.g. 12/31) -> keep as MM/YY!
    if (/^\d{1,2}\/\d{2}$/.test(clean)) {
      const [m, y] = clean.split('/');
      const mNum = Number(m);
      if (mNum >= 1 && mNum <= 12) {
        return `${m.padStart(2, '0')}/${y}`;
      }
    }

    const parts = clean.split(/[./\-]/).map((p) => p.trim());
    if (parts.length < 2) return clean;
    const d = parts[0].padStart(2, '0');
    const m = parts[1].padStart(2, '0');
    let y = parts[2] || String(new Date().getFullYear());
    if (y.length === 2) y = '20' + y;
    return `${d}/${m}/${y}`;
  }

  function extractExpiry(text) {
    // 1. Explicit MM/YY card expiry (e.g. "תוקף: 12/31")
    const mmYyMatch = text.match(/(?:תוקף|exp(?:iry)?)\s*[:\-]?\s*(\d{2}\/\d{2})(?!\d|\/)/i);
    if (mmYyMatch) return normalizeDateDisplay(mmYyMatch[1]);

    // 2. Full date after expiry keyword ("תוקף למימוש ההטבה: 15-12-2031", "בתוקף עד 31.12.2026")
    const fullLabeled = text.match(
      /(?:תוקף\s+למימוש\s+ההטבה|בתוקף\s+עד|תקף\s+עד|תוקף(?:\s+עד)?|עד\s+תאריך|עד\s+ל?(?:יום)?|valid\s+until|exp(?:ires)?)\s*[:\-]?\s*(\d{1,2}[./\-]\d{1,2}[./\-]\d{2,4})/i
    );
    if (fullLabeled) return normalizeDateDisplay(fullLabeled[1]);

    // 3. Standalone full date
    const standalone = text.match(/\b(\d{1,2}[./\-]\d{1,2}[./\-](?:20)?\d{2})\b/);
    if (standalone) return normalizeDateDisplay(standalone[1]);

    return '';
  }

  function parseExpiryDateObj(expiryStr) {
    if (!expiryStr) return null;
    // MM/YY format -> end of that month
    if (/^\d{2}\/\d{2}$/.test(expiryStr)) {
      const [m, y] = expiryStr.split('/').map(Number);
      if (m >= 1 && m <= 12) {
        return new Date(2000 + y, m, 0, 23, 59, 59);
      }
    }
    // DD/MM/YYYY format
    const parts = expiryStr.split('/').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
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
    return { label: `תוקף ${expiryStr}`, state: 'ok' };
  }

  function extractOfferSummary(rawText, store, code) {
    // Fast clean path for gift vouchers with explicit value ("שווי התו הינו ₪240" or "תו קנייה בשווי 240 ₪")
    const voucherValMatch = rawText.match(/(?:שווי\s+התו\s+(?:הינו|הוא)\s*:?\s*|תו\s+קנייה\s+בשווי\s+)(₪\s*\d[\d,.]*|\d[\d,.]*\s*(?:₪|ש"ח|ש״ח))/i);
    if (voucherValMatch) {
      const amount = voucherValMatch[1].replace(/\s+/g, ' ').trim();
      const normalizedAmt = amount.startsWith('₪') ? `${amount.slice(1).trim()} ₪` : amount;
      return `תו קנייה בשווי ${normalizedAmt}`;
    }

    const cleanedLines = rawText
      .replace(/\r\n/g, '\n')
      .split(/\n+/)
      .map((line) => {
        let s = line.trim();
        if (/^(קוד\s+אימות|CVV|CVC|תוקף|אופן\s+המימוש|הקוד\s+למימוש)/i.test(s)) return '';
        s = s.replace(/https?:\/\/[^\s]+/gi, '').trim();
        NOISE_SENTENCE_PATTERNS.forEach((re) => {
          s = s.replace(re, ' ');
        });
        if (code) {
          s = s.replace(
            new RegExp(`(?:קוד\\s+(?:קופון|הטבה|שובר|הנחה|מימוש|למימוש)(?:\\s+למימוש(?:\\s+בקופה)?)?|קוד|שובר|ברקוד)\\s*[:\\-–]?\\s*["'״׳]?${escapeRegExp(code)}["'״׳]?`, 'gi'),
            ''
          );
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

    const offerSignal = /(%|₪|ש"ח|ש״ח|שח|הנחה|חינם|מתנה|1\+1|2\+1|בקנייה|מעל|הטבה|קופון|שובר|תו)/i;
    const offerLines = cleanedLines.filter((l) => offerSignal.test(l));

    let chosen = offerLines.length ? offerLines.slice(0, 2).join(' • ') : cleanedLines.slice(0, 2).join(' • ');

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

  function parseSingleCouponBlock(blockText, fallbackContext) {
    const store = detectStore(blockText) || (fallbackContext && fallbackContext.store) || 'קופון כללי';
    const code = extractCode(blockText);
    const cvv = extractCvv(blockText);
    const expiry = extractExpiry(blockText) || (fallbackContext && fallbackContext.expiry) || '';
    const urls = extractUrls(blockText);
    const link = urls[0] || (fallbackContext && fallbackContext.link) || '';
    const summary = extractOfferSummary(blockText, store, code);

    return {
      store,
      summary,
      code,
      cvv,
      expiry,
      link,
      rawText: blockText.trim()
    };
  }

  // Main multi-coupon extractor: splits messages containing multiple vouchers into separate coupon objects
  function parseCouponsLocal(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return [];

    // Global fallback context (e.g. footer expiry "תוקף למימוש ההטבה: 15-12-2031" or top store name)
    const globalFallback = {
      store: detectStore(text),
      expiry: extractExpiry(text),
      link: extractUrls(text)[0] || ''
    };

    // 1. Split by blank lines (standard multi-voucher format like Leumi Bonus, Max, BuyMe emails)
    const paragraphs = text
      .replace(/\r\n/g, '\n')
      .split(/\n\s*\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (paragraphs.length > 1) {
      // Find paragraphs that contain an actual coupon/voucher code
      const codeBlocks = paragraphs.filter((p) => Boolean(extractCode(p)));
      if (codeBlocks.length >= 2) {
        return codeBlocks.map((block) => parseSingleCouponBlock(block, globalFallback));
      }
    }

    // 2. Check if multiple 16-digit card codes exist without blank lines between them
    const allCardCodes = text.match(/\b\d{4}(?:[-\s]\d{4}){3}\b/g) || [];
    if (allCardCodes.length >= 2) {
      const chunks = [];
      let cursor = 0;
      allCardCodes.forEach((c, idx) => {
        const pos = text.indexOf(c, cursor);
        const nextPos = idx + 1 < allCardCodes.length ? text.indexOf(allCardCodes[idx + 1], pos + c.length) : text.length;
        // Include lines shortly before and after each code up to next code's block start
        const start = idx === 0 ? 0 : Math.max(cursor, text.lastIndexOf('\n', pos) + 1);
        const sliceEnd = nextPos;
        chunks.push(text.slice(start, sliceEnd));
        cursor = sliceEnd;
      });
      return chunks.map((chunk) => parseSingleCouponBlock(chunk, globalFallback));
    }

    // 3. Single coupon message
    return [parseSingleCouponBlock(text, globalFallback)];
  }

  // Backward-compatible single wrapper
  function parseCouponLocal(rawText) {
    const arr = parseCouponsLocal(rawText);
    return arr[0] || null;
  }

  Salit.coupons = {
    SAMPLE_COUPON_SMS,
    parseCouponsLocal,
    parseCouponLocal,
    getExpiryStatus
  };
})(window);
