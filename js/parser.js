(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const HEBREW_NUMBERS = {
    'אחד': 1, 'אחת': 1,
    'שני': 2, 'שניים': 2, 'שתיים': 2, 'שתי': 2, 'זוג': 2, 'צמד': 2,
    'שלוש': 3, 'שלושה': 3,
    'ארבע': 4, 'ארבעה': 4,
    'חמש': 5, 'חמישה': 5,
    'שש': 6, 'שישה': 6,
    'שבע': 7, 'שבעה': 7,
    'שמונה': 8,
    'תשע': 9, 'תשעה': 9,
    'עשר': 10, 'עשרה': 10,
    'חצי': 0.5, 'רבע': 0.25, 'שליש': 0.33,
    'שישייה': 6, 'שישיית': 6, 'רביעייה': 4, 'רביעיית': 4
  };

  const UNIT_MAP = {
    'ק"ג': 'ק"ג', 'קג': 'ק"ג', 'קילו': 'ק"ג', 'קילוגרם': 'ק"ג', 'kg': 'ק"ג',
    'גרם': 'גרם', 'גר\'': 'גרם', 'ג\'': 'גרם', 'gr': 'גרם', 'g': 'גרם',
    'ליטר': 'ליטר', 'ליטרים': 'ליטר', 'ל\'': 'ליטר', 'ml': 'מ"ל', 'מ"ל': 'מ"ל',
    'חבילה': 'חבילה', 'חבילת': 'חבילה', 'חבילות': 'חבילה', 'חב\'': 'חבילה',
    'מארז': 'מארז', 'מארזי': 'מארז', 'מארזים': 'מארז',
    'שקית': 'שקית', 'שקיות': 'שקית',
    'בקבוק': 'בקבוק', 'בקבוקי': 'בקבוק', 'בקבוקים': 'בקבוק',
    'קופסה': 'קופסה', 'קופסא': 'קופסה', 'קופסאות': 'קופסה', 'קופסת': 'קופסה',
    'גביע': 'גביע', 'גביעי': 'גביע', 'גביעים': 'גביע',
    'צרור': 'צרור', 'צרורות': 'צרור',
    'פחית': 'פחית', 'פחיות': 'פחית',
    'תבנית': 'תבנית', 'תבניות': 'תבנית',
    'כיכר': 'כיכר', 'כיכרות': 'כיכר',
    'יח\'': '', 'יחידה': '', 'יחידות': '', 'יח': '',
    'כוס': 'כוס', 'כוסות': 'כוס',
    'כף': 'כף', 'כפות': 'כף',
    'כפית': 'כפית', 'כפיות': 'כפית',
    'שיני': 'יח\'', 'שיניים': 'יח\''
  };

  // Compound phrases with "ו" that should NOT be split
  const KEEP_VAV_PHRASES = [
    'מלח ופלפל', 'פירות וירקות', 'לחם וחמאה', 'חמוץ ומתוק', 'שחור ולבן', 'כחול ולבן', 'שמפו ומרכך'
  ];

  // Conversational filler prefixes users type/speak ("צריך לקנות ...", "תוסיף ...")
  const FILLER_PREFIX_RE = /^(צריך|צריכים|לקנות|תקנה|תקני|תביא|תביאי|להביא|תוסיף|תוסיפי|להוסיף|אפשר|בבקשה|גם|עוד|שיהיה|חסר|חסרים|נגמר|נגמרו)\s+/;

  function cleanFiller(str) {
    let s = str.trim();
    let changed = true;
    while (changed) {
      changed = false;
      const next = s.replace(FILLER_PREFIX_RE, '').trim();
      if (next !== s) {
        s = next;
        changed = true;
      }
    }
    return s;
  }

  function splitByVavSmart(segment) {
    const trimmed = segment.trim();
    if (!trimmed) return [];

    // Do not split if it's a known compound phrase
    for (let i = 0; i < KEEP_VAV_PHRASES.length; i++) {
      if (trimmed.includes(KEEP_VAV_PHRASES[i])) return [trimmed];
    }

    // Look for " ו<word>" where right side is a known item or starts with a quantity/number
    const parts = [];
    const tokens = trimmed.split(/\s+/);
    let current = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (i > 0 && current.length > 0 && /^ו[א-ת0-9]/.test(tok) && tok.length >= 3) {
        const withoutVav = tok.slice(1);
        const restPhrase = [withoutVav].concat(tokens.slice(i + 1)).join(' ');
        const leftPhrase = current.join(' ');

        const rightLooksNumeric = /^\d/.test(withoutVav) || HEBREW_NUMBERS[withoutVav] !== undefined;
        const rightKnown = Salit.categories.isKnownItem(withoutVav) || Salit.categories.isKnownItem(restPhrase);
        const leftKnown = Salit.categories.isKnownItem(leftPhrase) || current.length >= 2;

        // Avoid breaking multi-word items like "תפוחי אדמה" (no vav) or "גבינה ו..."
        if ((rightLooksNumeric || rightKnown) && leftKnown) {
          parts.push(leftPhrase);
          current = [withoutVav];
          continue;
        }
      }
      current.push(tok);
    }

    if (current.length) parts.push(current.join(' '));
    return parts;
  }

  function parseQuantityToken(tok) {
    if (!tok) return null;
    const clean = tok.replace(/^[x×*]|[x×*]$/gi, '');
    if (/^\d+([.,]\d+)?$/.test(clean)) {
      return parseFloat(clean.replace(',', '.'));
    }
    if (clean === '½') return 0.5;
    if (clean === '¼') return 0.25;
    if (clean === '¾') return 0.75;
    if (/^\d+\/\d+$/.test(clean)) {
      const [a, b] = clean.split('/').map(Number);
      if (b > 0) return Math.round((a / b) * 100) / 100;
    }
    if (HEBREW_NUMBERS[clean] !== undefined) {
      return HEBREW_NUMBERS[clean];
    }
    return null;
  }

  function parseSingleSegment(raw, customOverrides) {
    let text = raw
      .replace(/^[\s•\-–—*✓✔☐☑\d]+[.)]?\s+(?=[א-תa-zA-Z])/, (m) => {
        // Keep leading quantity numbers like "2 חלב", only strip bullet/list markers like "1. חלב" or "- חלב"
        if (/^\s*\d+\s+$/.test(m)) return m;
        return '';
      })
      .replace(/^[•\-–—*]\s*/, '')
      .trim();

    text = cleanFiller(text);
    if (!text) return null;

    // Extract parenthetical note e.g., "קוטג' (5% תנובה)"
    let note = '';
    const parenMatch = text.match(/\(([^)]+)\)/);
    if (parenMatch) {
      note = parenMatch[1].trim();
      text = text.replace(parenMatch[0], ' ').replace(/\s+/g, ' ').trim();
    }

    // Handle "2x חלב" or "חלב x2" or "חלב * 2"
    let qty = 1;
    let unit = '';

    const trailMul = text.match(/\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*$/i);
    if (trailMul) {
      qty = parseFloat(trailMul[1].replace(',', '.'));
      text = text.slice(0, trailMul.index).trim();
    }

    const tokens = text.split(/\s+/).filter(Boolean);
    if (!tokens.length) return null;

    // Check leading quantity: "2 חלב", "חצי קילו עגבניות", "1.5 ק\"ג תפוחים"
    const firstQty = parseQuantityToken(tokens[0]);
    if (firstQty !== null && tokens.length >= 2) {
      // Special case: "שישיית מים" -> keep "שישיית מים" or qty 1 מארז? Better: qty 1 + keep name if "שישיית"
      if (tokens[0] === 'שישיית' || tokens[0] === 'רביעיית') {
        qty = 1;
      } else {
        qty = firstQty;
        tokens.shift();
      }
    } else if (/^(\d+(?:[.,]\d+)?)(ק"ג|קג|גרם|ג'|ליטר|מ"ל|kg|g|ml)$/i.test(tokens[0]) && tokens.length >= 2) {
      const m = tokens[0].match(/^(\d+(?:[.,]\d+)?)(.+)$/);
      qty = parseFloat(m[1].replace(',', '.'));
      unit = UNIT_MAP[m[2].toLowerCase()] || m[2];
      tokens.shift();
    }

    // Check leading unit after quantity (or standalone unit like "חבילת פסטה", "קילו עגבניות")
    if (tokens.length >= 2 && !unit) {
      const u = UNIT_MAP[tokens[0].toLowerCase()];
      if (u !== undefined) {
        // Don't strip "שיני" from "שיני שום" without keeping unit meaningful
        if (tokens[0] === 'שיני') {
          unit = 'שיניים';
        } else {
          unit = u;
        }
        tokens.shift();
        // Handle "חבילה של פסטה" -> strip "של"
        if (tokens[0] === 'של' && tokens.length >= 2) {
          tokens.shift();
        }
      }
    }

    // Check trailing quantity e.g., "חלב 2" (only if number is <= 50 and doesn't end with %)
    if (qty === 1 && tokens.length >= 2) {
      const last = tokens[tokens.length - 1];
      if (/^\d+$/.test(last)) {
        const val = parseInt(last, 10);
        if (val >= 1 && val <= 30) {
          qty = val;
          tokens.pop();
        }
      }
    }

    // Extract percentage note like "חלב 3%" or "קוטג' 5%" -> keep readable!
    let name = tokens.join(' ').trim();
    name = name.replace(/^[,.;:!?]+|[,.;:!?]+$/g, '').trim();
    if (!name) return null;

    // Normalize display: avoid trailing/leading extra spaces
    const category = Salit.categories.categorize(name, customOverrides);

    return {
      name,
      quantity: qty,
      unit,
      note,
      category
    };
  }

  function parseFreeText(input, customOverrides) {
    if (!input || !input.trim()) return [];

    // Split by newlines, commas, semicolons, slashes (when spaces around)
    const rawChunks = input
      .replace(/\r\n/g, '\n')
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const expanded = [];
    rawChunks.forEach((chunk) => {
      splitByVavSmart(chunk).forEach((sub) => {
        if (sub.trim()) expanded.push(sub.trim());
      });
    });

    const parsed = [];
    expanded.forEach((seg) => {
      const item = parseSingleSegment(seg, customOverrides);
      if (item) parsed.push(item);
    });

    return parsed;
  }

  function formatQuantity(qty, unit) {
    if (unit) {
      return `${formatNum(qty)} ${unit}`;
    }
    if (qty && qty !== 1) {
      return `×${formatNum(qty)}`;
    }
    return '';
  }

  function formatNum(n) {
    const num = Number(n);
    if (isNaN(num)) return String(n || 1);
    if (num === 0.5) return '½';
    if (num === 0.25) return '¼';
    if (num === 0.75) return '¾';
    return Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100);
  }

  Salit.parser = {
    parseFreeText,
    parseSingleSegment,
    formatQuantity,
    formatNum
  };
})(window);
