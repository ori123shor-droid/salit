(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const SAMPLE_RECIPE = `שקשוקה ביתית מושלמת

מצרכים:
6 עגבניות בשלות
2 פלפלים אדומים
1 בצל גדול
4 שיני שום
2 כפות שמן זית
2 כפות רסק עגבניות
1 כפית פפריקה מתוקה
חצי כפית כמון
מלח ופלפל שחור
6 ביצים
חצי צרור כוסברה
1 חלה טרייה לניגוב

אופן ההכנה:
מחממים שמן זית במחבת רחבה ומטגנים בצל ופלפלים כ-5 דקות.
מוסיפים שום, רסק עגבניות ותבלינים ומערבבים.
מוסיפים את העגבניות הקצוצות ומבשלים 15 דקות.
שוברים פנימה את הביצים ומכסים עד שהחלבון מתייצב.`;

  const PANTRY_STAPLES = [
    'מלח', 'מלח גס', 'פלפל שחור', 'פלפל', 'מים', 'מים רותחים', 'שמן', 'שמן זית', 'שמן קנולה',
    'סוכר', 'פפריקה', 'כמון', 'כורכום', 'אורגנו', 'קינמון', 'אבקת שום'
  ];

  const INSTRUCTION_HEADERS = /^(אופן ההכנה|הוראות הכנה|הכנה|שלבי הכנה|הוראות|directions|instructions|steps|method)[:\s]*$/i;
  const INGREDIENT_HEADERS = /^(מצרכים|מרכיבים|חומרים|לרוטב|לבצק|למילוי|לציפוי|ingredients)[:\s]*$/i;
  const COOKING_VERBS_START = /^(מחממים|מטגנים|מבשלים|מוסיפים|מערבבים|אופים|שוברים|קוצצים|חותכים|מגישים|מעבירים|מניחים|מכסים|מורידים|מכניסים|שופכים|לשים|מרדדים|בוזקים|טורפים|מקציפים|מסננים|שוטפים|מקלפים|מגרדים|חממו|טגנו|בשלו|הוסיפו|ערבבו|אפו)/;

  function isPantryStaple(name) {
    const norm = Salit.categories.normalizeHe(name);
    return PANTRY_STAPLES.some((s) => norm === s || norm.startsWith(s + ' '));
  }

  function cleanIngredientDescriptor(item) {
    // Strip preparation adjectives as whole words only (longest alternatives first so "טרייה" isn't partly stripped!)
    const prepWords = /(?:^|\s)(בטמפרטורת החדר|לפי הטעם|קצוצות|קצוצים|קצוצה|קצוץ|חתוכות|חתוכים|חתוך|פרוסות|פרוסים|מגורדת|מגורד|כתושות|כתושים|כתוש|לניגוב|להגשה|מומסת|מומס|גדולים|גדולה|גדול|בינוניים|בינונית|בינוני|קטנים|קטנה|קטן|טריים|טרייה|טרי|בשלים|בשלות|בשל|מקולפים|מקולפות|מקולף)(?=\s|$)/g;
    const cleaned = item.name.replace(prepWords, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 2) {
      item.name = cleaned;
    }
    return item;
  }

  function extractFromRecipeLocal(recipeText, customOverrides, existingItems) {
    const lines = String(recipeText || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (!lines.length) return [];

    // Check if there is an explicit ingredients header
    let startIdx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (INGREDIENT_HEADERS.test(lines[i])) {
        startIdx = i + 1;
        break;
      }
    }

    const existingUncheckedNorms = new Set(
      (existingItems || [])
        .filter((it) => !it.checked)
        .map((it) => Salit.categories.normalizeHe(it.name))
    );
    const existingCheckedNorms = new Set(
      (existingItems || [])
        .filter((it) => it.checked)
        .map((it) => Salit.categories.normalizeHe(it.name))
    );

    const results = [];
    const seen = new Set();

    for (let i = startIdx; i < lines.length; i++) {
      const line = lines[i];

      // Stop when reaching cooking instructions
      if (INSTRUCTION_HEADERS.test(line)) break;
      if (INGREDIENT_HEADERS.test(line)) continue;

      // Skip long prose sentences or lines starting with cooking verbs
      if (line.length > 85 && !line.includes(',')) continue;
      if (COOKING_VERBS_START.test(line)) continue;

      // Skip likely title line if no header was present and line has no number and isn't a known item
      if (startIdx === 0 && i === 0 && !/\d/.test(line) && !Salit.categories.isKnownItem(line)) {
        continue;
      }

      // Split "מלח ופלפל שחור" or single line
      const parsedItems = Salit.parser.parseFreeText(line, customOverrides);
      parsedItems.forEach((rawItem) => {
        const item = cleanIngredientDescriptor(rawItem);
        const norm = Salit.categories.normalizeHe(item.name);
        if (!norm || norm.length < 2 || seen.has(norm)) return;
        seen.add(norm);

        const alreadyInList = existingUncheckedNorms.has(norm) || existingCheckedNorms.has(norm);
        const alreadyInCart = !existingUncheckedNorms.has(norm) && existingCheckedNorms.has(norm);
        const staple = isPantryStaple(item.name);

        results.push({
          ...item,
          category: Salit.categories.categorize(item.name, customOverrides),
          alreadyInList,
          alreadyInCart,
          isStaple: staple,
          selected: !alreadyInList && !staple
        });
      });
    }

    return results;
  }

  Salit.recipe = {
    SAMPLE_RECIPE,
    extractFromRecipeLocal,
    isPantryStaple
  };
})(window);
