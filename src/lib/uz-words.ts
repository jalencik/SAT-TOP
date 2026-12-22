// UZBEK FOR WHAT THE DATABASE HOLDS IN ENGLISH.
//
// Teachers and prices are typed once, in Admin, in English, and the page for
// parents shows the same rows in Uzbek. A word this file does not know is shown
// the way it was typed: an English word is better than a wrong Uzbek one.

/** 3287 -> "3 287". Thousands are set apart here with a space, and it never breaks. */
export function uzNumber(n: number): string {
  return n.toLocaleString("en-US").replace(/,/g, "\u00A0");
}

const MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
];

/** "2027-03-06" -> "6-mart" */
export function uzDay(isoDate: string): string {
  const [, month, day] = isoDate.split("-").map(Number);
  return `${day}-${MONTHS[month - 1]}`;
}

/** "2027-03-06" -> "2027-yil 6-mart" */
export function uzDate(isoDate: string): string {
  return `${Number(isoDate.slice(0, 4))}-yil ${uzDay(isoDate)}`;
}

const PRICE_WORDS: [RegExp, string][] = [
  [/^(\d+) months?$/i, "$1 oy"],
  [/^(\d+) weeks?$/i, "$1 hafta"],
  [/^(\d+) lessons?$/i, "$1 ta dars"],
  [/^(\d+) subjects?$/i, "$1 ta fan"],
  [/^math$/i, "matematika"],
  [/^english$/i, "ingliz tili"],
];

/** "Math + English / 2 months" -> "Matematika + ingliz tili / 2 oy" */
export function uzPriceNote(note: string): string {
  // The brackets keep the signs between the words: every second part is one.
  const parts = note.trim().split(/(\s*[/+]\s*)/);
  let text = "";
  for (const [i, part] of parts.entries()) {
    if (i % 2 === 1) {
      text += part;
      continue;
    }
    const rule = PRICE_WORDS.find(([says]) => says.test(part));
    if (!rule) return note;
    text += part.replace(rule[0], rule[1]);
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const ROLES: Record<string, string> = {
  "sat expert": "SAT mutaxassisi",
  "math teacher": "Matematika o'qituvchisi",
  "english teacher": "Ingliz tili o'qituvchisi",
  developer: "Dasturchi",
};

export function uzRole(role: string): string {
  return ROLES[role.trim().toLowerCase()] ?? role;
}

/** "SAT EBRW 710+" -> "SAT ingliz tili 710+": no parent knows what EBRW is. */
export function uzScoreLabel(label: string): string {
  return label.replace(/\bEBRW\b/, "ingliz tili");
}
