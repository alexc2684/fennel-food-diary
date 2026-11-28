export type LabelDraft = {
  portion?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
};

export const nutritionFields = [
  ["calories", "Calories", "kcal"],
  ["protein", "Protein", "g"],
  ["carbs", "Total carbohydrate", "g"],
  ["fat", "Total fat", "g"],
] as const;
type Nutrient = (typeof nutritionFields)[number][0];

const headings: Record<Nutrient, RegExp> = {
  calories: /^(?:(?:total\s+)?calories?\b(?!\s+from)|energy\b)/i,
  protein: /^(?:total\s+)?protein\b/i,
  carbs: /^(?:total\s+)?carbohydrates?\b/i,
  fat: /^(?:total\s+)?fat\b/i,
};
const number = /\d+(?:[.,]\d+)?/g;

function readAmount(field: Nutrient, text: string): number | undefined {
  // Discard %DV before reading gram values. Multiple remaining gram figures
  // represent ambiguity such as a lost dual-column header or as-prepared data.
  const value = text.replace(/\d+(?:[.,]\d+)?\s*%/g, "").trim();
  if (/(?:<|less than|under)\s*\d/i.test(value)) return;
  let match: string | undefined;
  if (field === "calories") {
    const kcal = [...value.matchAll(/(\d+(?:[.,]\d+)?)\s*kcal\b/gi)];
    if (
      kcal.length === 1 &&
      !value.replace(/\d+(?:[.,]\d+)?\s*(?:kj|kcal)\b/gi, "").match(number)
    )
      match = kcal[0][1];
    else if (
      /^(?:total\s+)?calories?(?:\s+per\s+serving)?\s*[:|\-]?\s*\d+(?:[.,]\d+)?\s*$/i.test(
        value,
      )
    )
      match = value.match(number)?.[0];
  } else {
    const grams = [...value.matchAll(/(\d+(?:[.,]\d+)?)\s*g(?:rams?)?\b/gi)];
    if (grams.length === 1 && value.match(number)?.length === 1)
      match = grams[0][1];
  }
  if (match === undefined) return;
  const n = Number(match.replace(",", "."));
  // Never silently truncate an implausible OCR number.
  if (
    Number.isFinite(n) &&
    n >= 0 &&
    n <= (field === "calories" ? 10000 : 1000)
  )
    return n;
}

export function readNutritionLabel(ocr: string): {
  draft: LabelDraft;
  notices: string[];
} {
  const lines = ocr
    .split(/[\r\n]+/)
    .map((line) =>
      line
        .replace(/[│¦]/g, "|")
        .replace(/^[\s|:]+|[\s|]+$/g, "")
        .replace(/\s+/g, " "),
    )
    .filter(Boolean);
  const servingHeader = /^(?:serving size|portion size)\b\s*[:|]?\s*/i;
  const index = lines.findIndex((line) => servingHeader.test(line));
  const draft: LabelDraft = {};
  const notices: string[] = [];
  let portionLine = index;
  if (index >= 0) {
    let value = lines[index].replace(servingHeader, "").trim();
    if (!value && lines[index + 1]) {
      portionLine++;
      value = lines[portionLine];
    }
    if (
      /^[\d¼½¾⅓⅔⅛]/.test(value) &&
      value.length <= 100 &&
      !/\b(?:per |calories?|protein|fat|carbohydrates?|kcal|kj|daily value|servings? per)\b/i.test(
        value,
      )
    )
      draft.portion = value;
  }

  // The serving itself may legitimately weigh 100 g. Remove only the recognized
  // serving-size line before looking elsewhere for an additional basis.
  const table = lines
    .filter((_, i) => !draft.portion || (i !== index && i !== portionLine))
    .join("\n");
  const externalBasis = table.replace(
    /(?:\d+(?:[.,]\d+)?|one|two|several|about)\s+servings?\s+per\s+(?:container|pack(?:age)?)\b/gi,
    "",
  );
  const otherBasis =
    /(?:\bper|\/|\bfor(?:\s+each)?)\s*[:=]?\s*(?:100|one hundred)\s*(?:g(?:rams?)?|ml)\b|(?:^|\n)\s*100\s*(?:g|ml)\b|\bper\s+(?:container|bottle|pack(?:age)?|bag|can)\b|\bas\s+(?:prepared|packaged)\s+(?:as\s+)?(?:prepared|packaged)\b/i.test(
      externalBasis,
    );
  // "Typical values 100 g" and other compact column headings may omit "per".
  const metricColumn = externalBasis
    .split("\n")
    .some(
      (line) =>
        /\b100\s*(?:g(?:rams?)?|ml)\b/i.test(line) &&
        !Object.values(headings).some((heading) => heading.test(line)),
    );
  if (otherBasis || metricColumn) {
    notices.push(
      "This label shows another nutrition basis. Enter amounts from the per-serving column, or retake the photo with only that column visible.",
    );
    return { draft, notices };
  }
  if (
    !draft.portion &&
    !/\b(?:per|each)\s+(?:serving|portion)\b|\bamount\s+(?:in|for)\s+(?:one|1)\s+serving\b/i.test(
      table,
    )
  ) {
    notices.push(
      "The serving basis could not be read. Include the serving heading and its nutrition values in the photo.",
    );
    return { draft, notices };
  }

  for (const [key, name] of nutritionFields) {
    const matches = lines.flatMap((line, i) => {
      const heading = headings[key].exec(line);
      if (!heading || /(?:from fat|percent|daily values?)/i.test(line))
        return [];
      // Some labels print the number on the next line. Only attach a purely
      // numeric amount, which prevents borrowing a neighboring nutrient's value.
      const next = lines[i + 1] || "";
      const bareHeading = /^[\s:|]*$/.test(line.slice(heading[0].length));
      return [
        bareHeading && /^\d+(?:[.,]\d+)?\s*(?:g|kcal)?$/i.test(next)
          ? line + " " + next
          : line,
      ];
    });
    const amount =
      matches.length === 1 ? readAmount(key, matches[0]) : undefined;
    if (amount === undefined)
      notices.push(`Check ${name.toLowerCase()} on the package.`);
    else draft[key] = amount;
  }
  if (!draft.portion)
    notices.push("Add the serving size shown on the package.");
  return { draft, notices };
}
