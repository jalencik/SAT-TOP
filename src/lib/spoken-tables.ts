// TABLES THAT ARE PICTURES.
//
// Thirteen tables of the question bank are stored as a photo of a table. A
// photo cannot be selected, read aloud, or made bigger without going blurry,
// and on a phone its numbers are smaller than the text around it. Each one
// comes with its content in words:
//
//   <img src=".../stimulus-0.webp" alt="The figure presents a 2-column table,
//   with 3 rows of data. The heading for the first column is “x.” ... Row 1.
//   x, 1; f of x, 5. ...">
//
// writeOutTables() turns those words into a real table, which globals.css then
// draws like every other table of the bank. If the words do not add up to the
// number of rows and columns they promise, the picture stays: a table with a
// number missing is worse than a photo.

import { spokenMath } from "./spoken-math";

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
};
const count = (word: string) => NUMBERS[word.toLowerCase()] ?? Number(word);

function plainText(alt: string): string {
  return alt
    .replace(/&[lr]dquo;|[“”]/g, '"')
    .replace(/&[lr]squo;|&#39;|&apos;/g, "’")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// "63 percent", "16 point 7", "negative 2", "question mark", "Magazines / brochures"
function cell(words: string): string {
  const text = words.trim().replace(/\s*\/\s*/g, "/");
  if (/^question mark$/i.test(text)) return "?";
  if (/^(?:[a-z]|f of x)$/.test(text)) return spokenMath(text) ?? escape(text);
  const number = /^(negative )?(zero|[\d,]+)(?: point (zero|\d+(?: \d)*))?( percent)?$/i.exec(text);
  if (!number) return escape(text);
  const digits = (part: string) => part.replace(/zero/i, "0").replace(/ /g, "");
  return `${number[1] ? "−" : ""}${digits(number[2])}${number[3] ? `.${digits(number[3])}` : ""}${number[4] ? "%" : ""}`;
}

type Table = { title: string; head: string[]; rows: string[][]; sideways: boolean };

const quoted = (text: string) => text.replace(/[.,]$/, "");

function headings(intro: string, line: "column" | "row", size: number): string[] | null {
  const found: string[] = [];
  const which = line === "column" ? /headings? (?:for|of) (?:the (\w+) column|column (\d+)) is "([^"]*)"/gi : /headings? (?:for|of) (?:the (\w+) row|row (\d+)) is "([^"]*)"/gi;
  for (const [, word, digit, name] of intro.matchAll(which)) found[count(word ?? digit) - 1] = quoted(name);
  for (const [, word] of intro.matchAll(/The (\w+) column has no heading/gi)) found[count(word) - 1] = "";
  const listed = /Columns (\d+) through (\d+) have the following headings: (.*?),? respectively/i.exec(intro);
  if (listed) {
    const names = listed[3].split(/,\s*(?:and\s+)?/).filter(Boolean);
    if (names.length !== Number(listed[2]) - Number(listed[1]) + 1) return null;
    names.forEach((name, i) => (found[Number(listed[1]) - 1 + i] = name));
  }
  const all = Array.from({ length: size }, (_, i) => found[i]);
  return all.every((name) => name !== undefined) && found.length === size ? all : null;
}

// One row in words, with or without the heading in front of every value.
function valuesOf(row: string, head: string[]): string[] {
  const text = row.trim().replace(/[.;]$/, "");
  // "High temperature, in degrees Fahrenheit, for Monday ...: 73, 56, 62"
  const together = /^([^,:]+),[^:]*respectively: (.+)$/i.exec(text);
  if (together) return [together[1], ...together[2].split(/,\s*/)];
  // "Play a school sport: Males, 312; Females, 220"
  const named = head[0] === "" ? /^([^:]+): (.+)$/.exec(text) : null;
  const parts = (named?.[2] ?? text).split(/;\s*|\.\s+/);
  const values = (parts.length === 1 && head.length === 2 ? text.split(/,\s*/) : parts).map((part) => {
    const heading = head.find((name) => name !== "" && part.startsWith(`${name}, `));
    return heading ? part.slice(heading.length + 2) : part;
  });
  return named ? [named[1], ...values] : values;
}

function read(alt: string): Table | null {
  const text = plainText(alt);
  const columns = /presents a (\w+)[ -]column table,? with (\w+) rows of data/i.exec(text);
  const rowsOnly = /presents a (\w+)[ -]row table,? with (\w+) columns of data/i.exec(text);
  const size = columns ?? rowsOnly;
  if (!size) return null;
  const sideways = columns === null;
  const [across, down] = [count(size[1]), count(size[2])];
  const word = sideways ? "Column" : "Row";
  const pieces = text.split(new RegExp(`\\b${word} \\d+\\.\\s*`));
  const intro = pieces[0];

  const head = headings(intro, sideways ? "row" : "column", across);
  if (!head || pieces.length !== down + 1) return null;
  const rows = pieces.slice(1).map((piece) =>
    sideways
      ? piece.trim().replace(/\.$/, "").split(/\.\s+/).map((part, i) => part.replace(`${head[i]} is `, ""))
      : valuesOf(piece, head)
  );
  if (rows.some((row) => row.length !== across || row.some((value) => value.trim() === ""))) return null;

  const title = /titled "([^"]*)"(?:,? in ([a-z ]+?)[.,])?/i.exec(intro);
  const unit = title?.[2] ? ` (${title[2].replace("fahrenheit", "Fahrenheit")})` : "";
  return { title: title ? quoted(title[1]) + unit : "", head, rows, sideways };
}

function draw({ title, head, rows, sideways }: Table): string {
  const caption = title ? `<caption>${escape(title)}</caption>` : "";
  if (sideways) {
    const lines = head.map(
      (name, i) => `<tr><th scope="row">${cell(name)}</th>${rows.map((row) => `<td>${cell(row[i])}</td>`).join("")}</tr>`
    );
    return `<table class="table_WithBorder">${caption}<tbody>${lines.join("")}</tbody></table>`;
  }
  const top = head.map((name) => (name ? `<th scope="col">${cell(name)}</th>` : "<td></td>")).join("");
  const body = rows.map(
    (row) => `<tr>${row.map((value, i) => (i === 0 && head[0] === "" ? `<th scope="row">${cell(value)}</th>` : `<td>${cell(value)}</td>`)).join("")}</tr>`
  );
  return `<table class="table_WithBorder">${caption}<thead><tr>${top}</tr></thead><tbody>${body.join("")}</tbody></table>`;
}

/** The table in words, as HTML. Null when the words are about something else. */
export function spokenTable(alt: string): string | null {
  const table = read(alt);
  return table && draw(table);
}

const PICTURE = /<img\b[^>]*\balt\s*=\s*"([^"]*\btable\b[^"]*)"[^>]*>/gi;

// Every picture of a table in a piece of question HTML, written out.
export function writeOutTables<T extends string | null | undefined>(html: T): T {
  if (!html || !/\btable\b/.test(html)) return html;
  return html.replace(PICTURE, (tag, alt: string) => spokenTable(alt) ?? tag) as T;
}
