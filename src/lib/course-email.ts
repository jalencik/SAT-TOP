// ONE EMAIL, WRITTEN THE WAY IT IS COMPARED.
//
// Staff type a student's address from a Telegram message; the student signs in
// with the address Google has for them. The two can differ in ways that are
// not a difference: capital letters always, and on Gmail the dots and anything
// after a plus - aziz.karimov@gmail.com, AzizKarimov@gmail.com and
// azizkarimov+sat@gmail.com are one mailbox. Compared as typed, the student is
// told the books are closed to somebody who is on the list.
//
// Only Gmail does this. On any other provider a dot is part of the name, and
// dropping it could open the books for a stranger.
//
// No imports, so the admin screen and the tests can both use it.

const GMAIL = new Set(["gmail.com", "googlemail.com"]);

// Loose on purpose: something, one @, something with a dot in it. Whether the
// mailbox exists is not a question a pattern can answer.
const LOOKS_LIKE_EMAIL = /^[^\s@,;<>()"']+@[^\s@,;<>()"']+\.[^\s@,;<>()"'.]{2,}$/;

export function isEmail(value: string): boolean {
  return value.length <= 254 && LOOKS_LIKE_EMAIL.test(value);
}

/** The form an email is stored and looked up under. Empty when it is not one. */
export function emailKey(email: string): string {
  const cleaned = email.trim().toLowerCase();
  if (!isEmail(cleaned)) return "";
  const at = cleaned.lastIndexOf("@");
  const domain = cleaned.slice(at + 1);
  if (!GMAIL.has(domain)) return cleaned;
  const name = cleaned.slice(0, at).split("+")[0].replaceAll(".", "");
  return name ? `${name}@gmail.com` : "";
}

export type ParsedEmails = {
  /** One entry per student, in the order they were typed. */
  emails: { key: string; email: string }[];
  /** Pieces that were clearly meant as an email and are not one. */
  invalid: string[];
};

/**
 * Reads whatever staff paste: one per line, or separated by commas, semicolons
 * or spaces, with or without a name in front ("Aziz <aziz@mail.ru>").
 *
 * A piece with no @ in it is a name, not a mistake, and is dropped without a
 * word. A piece WITH an @ that is still not an email is a typo worth showing.
 */
export function parseEmails(text: string): ParsedEmails {
  const emails = new Map<string, string>();
  const invalid: string[] = [];
  for (const piece of text.split(/[\s,;<>()"']+/)) {
    // A full stop or a colon left over from the sentence it was pasted out of.
    const word = piece.replace(/^[.:]+|[.:]+$/g, "");
    if (!word.includes("@")) continue;
    const key = emailKey(word);
    if (!key) invalid.push(word);
    else if (!emails.has(key)) emails.set(key, word);
  }
  return { emails: [...emails].map(([key, email]) => ({ key, email })), invalid };
}
