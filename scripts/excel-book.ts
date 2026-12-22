import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import type { BookFile, BookQuestion, FilePicture, OwnQuestion } from "./book-file";

// A BOOK AS IT COMES FROM THE PERSON WHO TYPED IT: a folder in questions/books
// (which .gitignore covers, the repository is public) with
//
//   one Excel file   made from questions/templates/SAT TOP book - template.xlsx
//   pictures/        the pictures the Excel names
//   site.json        what the site needs and the Excel has no column for; see
//                    SiteNotes below
//
// This file turns the folder into the same BookFile the English books come in.
// scripts/book-file.ts says whether it is fit to load, scripts/load-books.ts
// loads it.

export type SiteNotes = {
  // The address: /app/materials/hardbook.
  id: string;
  sort_order: number;
  status: "draft" | "published";
  title: string;
  summary: string;
  // The small line above each chapter's name, by chapter number.
  labels: Record<string, string>;
  // Printed in the book and kept off the site: "16.2" is chapter 16, number 2.
  left_out: string[];
  // Questions our bank has as well: "1.5" to the bank's id. The bank's own copy
  // is shown, with its official explanation, and an answer counts in both places.
  bank: Record<string, string>;
  // Not in the Excel. The question is the bank's, so only the solution is here.
  added: { at: string; steps: string[] }[];
  // What each picture shows, for a student who cannot see it.
  alt: Record<string, string>;
  // Slips in the Excel. "from" has to be there exactly once, so a corrected
  // Excel file stops the loader instead of being corrected a second time.
  corrections: { sheet: string; at: string; column: string; from: string; to: string }[];
};

type Row = Record<string, string>;
const LEVELS: Record<string, OwnQuestion["difficulty"]> = { Easy: "E", Medium: "M", Hard: "H" };
const LETTERS = ["A", "B", "C", "D"];

export function readBookFolder(folder: string): BookFile {
  const site = JSON.parse(readFileSync(path.join(folder, "site.json"), "utf8")) as SiteNotes;
  const excel = readdirSync(folder).filter((name) => name.endsWith(".xlsx") && !name.startsWith("~$"));
  if (excel.length !== 1) throw new Error(`${folder} has ${excel.length} Excel files, and it has to be one.`);
  return bookFrom(readWorkbook(readFileSync(path.join(folder, excel[0]))), site, (name) =>
    existsSync(path.join(folder, "pictures", name))
  );
}

/** The folder's contents, already read. Apart from readBookFolder so it can be tested without files. */
export function bookFrom(
  sheets: Record<string, Row[]>,
  site: SiteNotes,
  hasPicture: (name: string) => boolean
): BookFile {
  const sheet = (name: string, columns: string[]): Row[] => {
    const rows = sheets[name];
    if (!rows?.length) throw new Error(`The Excel file has no rows on a sheet called ${name}.`);
    const missing = columns.filter((column) => !(column in rows[0]));
    if (missing.length > 0) throw new Error(`The ${name} sheet has no column called ${missing.join(", ")}.`);
    return rows;
  };
  const chapterRows = sheet("Chapters", ["Chapter", "Name", "Subtitle", "Tip"]);
  const ruleRows = sheet("Rules", ["Chapter", "Rule name", "Rule"]);
  const questionRows = sheet("Questions", ["Chapter", "Number", "Topic", "Level", "Question", "Picture", ...LETTERS, "Answer"]);

  for (const { sheet: name, at, column, from, to } of site.corrections) {
    const row = sheets[name]?.find((r) => at === (name === "Questions" ? placeOf(r) : r.Chapter));
    if (row?.[column]?.split(from).length !== 2) {
      throw new Error(`site.json corrects ${name} ${at}, ${column}, and "${from}" is not there exactly once.`);
    }
    row[column] = row[column].replace(from, () => to);
  }

  const chapterId = (number: string) => {
    const chapter = chapterRows.find((row) => row.Chapter === number);
    if (!chapter) throw new Error(`Chapter ${number} is not on the Chapters sheet.`);
    return `${site.id}-${slug(chapter.Name)}`;
  };
  const picture = (name: string, where: string): FilePicture => {
    if (!hasPicture(name)) throw new Error(`${where} names the picture ${name}, and it is not in the folder.`);
    return { file: name, alt: site.alt[name] ?? "" };
  };

  const leftOut = new Set(site.left_out);
  const fromExcel = questionRows
    .filter((row) => !leftOut.has(placeOf(row)))
    .map((row): BookQuestion => {
      const place = placeOf(row);
      const base = {
        chapter_id: chapterId(row.Chapter),
        number: Number(row.Number),
        steps: Object.keys(row).filter((column) => /^Solution step \d+$/.test(column)).map((column) => row[column]).filter(Boolean),
      };
      if (site.bank[place]) return { ...base, question_id: site.bank[place] };
      if (row.Passage) throw new Error(`Question ${place} has a passage, and a book's own question has no place for one yet.`);
      const hasChoices = LETTERS.some((letter) => row[letter]);
      return {
        ...base,
        own: {
          id: `book:${site.id}:${row.Chapter}:${row.Number}`,
          skill: row.Topic,
          difficulty: LEVELS[row.Level],
          question_type: hasChoices ? "mcq" : "spr",
          question: row.Question,
          picture: row.Picture ? picture(row.Picture, `Question ${place}`) : null,
          choices: hasChoices
            ? LETTERS.map((label) => {
                const isPicture = /\.(png|jpe?g|webp)$/i.test(row[label]);
                return {
                  label,
                  text: isPicture ? "" : row[label],
                  picture: isPicture ? picture(row[label], `Question ${place}, choice ${label}`) : null,
                };
              })
            : null,
          answer: row.Answer,
        },
      };
    });
  const added = site.added.map(({ at, steps }): BookQuestion => {
    const [chapter, number] = at.split(".");
    return { chapter_id: chapterId(chapter), number: Number(number), steps, question_id: site.bank[at] };
  });

  return {
    books: [
      { id: site.id, title: site.title, subject: "math", summary: site.summary, status: site.status, sort_order: site.sort_order },
    ],
    chapters: chapterRows.map((row) => ({
      id: chapterId(row.Chapter),
      book_id: site.id,
      slug: slug(row.Name),
      label: site.labels[row.Chapter] ?? "",
      title: row.Name,
      subtitle: row.Subtitle,
      rules: ruleRows.filter((rule) => rule.Chapter === row.Chapter).map((rule) => ({ title: rule["Rule name"], text: rule.Rule })),
      tip: row.Tip,
      sort_order: Number(row.Chapter),
    })),
    questions: [...fromExcel, ...added].sort((a, b) => a.chapter_id.localeCompare(b.chapter_id) || a.number - b.number),
    left_out: site.left_out.map((at) => {
      const [chapter, number] = at.split(".");
      return { chapter_id: chapterId(chapter), number: Number(number) };
    }),
  };
}

const placeOf = (row: Row) => `${row.Chapter}.${row.Number}`;

// "Geometry: Triangles and Must-Solve" is /geometry-triangles-and-must-solve.
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// ---------------------------------------------------------------------------
// An .xlsx file is a zip of XML files, and Node can open both without a package.
// ---------------------------------------------------------------------------

/** Every sheet as rows by column name. A cell with nothing in it is "". */
export function readWorkbook(bytes: Buffer): Record<string, Row[]> {
  const files = unzip(bytes);
  const part = (name: string) => files.get(name) ?? "";
  // Excel keeps every text once and lets the cells point at it.
  const shared = [...part("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const targets = new Map(
    [...part("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [
      attribute(tag, "Id"),
      attribute(tag, "Target").replace(/^\/?(xl\/)?/, "xl/"),
    ])
  );
  const book: Record<string, Row[]> = {};
  for (const [tag] of part("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)) {
    const lines = [...part(targets.get(attribute(tag, "r:id")) ?? "").matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)]
      .map(([, row]) => cellsOf(row, shared))
      .filter((cells) => cells.size > 0);
    const [head, ...rows] = lines;
    if (!head) continue;
    book[attribute(tag, "name")] = rows.map((cells) =>
      Object.fromEntries([...head].map(([column, name]) => [name, cells.get(column) ?? ""]))
    );
  }
  return book;
}

function cellsOf(row: string, shared: string[]): Map<string, string> {
  const cells = new Map<string, string>();
  for (const [, tag, inside = ""] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const kind = attribute(tag, "t");
    const value = inside.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "";
    const text = kind === "inlineStr" ? textOf(inside) : kind === "s" ? shared[Number(value)] : plain(value);
    if (text.trim()) cells.set(attribute(tag, "r").replace(/\d+$/, ""), text.trim());
  }
  return cells;
}

const attribute = (tag: string, name: string): string =>
  plain(tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? "");

// A text can be cut into runs, one for each colour or size in the cell. <rPh>
// is the reading aid Excel keeps beside Japanese text.
const textOf = (xml: string): string =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => plain(m[1])).join("");

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

const plain = (xml: string): string =>
  xml
    .replace(/_x000D_|\r/g, "")
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) =>
      name ? (ENTITIES[name] ?? whole) : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal))
    );

// The list of files stands at the end of a zip and says where each one begins.
function unzip(bytes: Buffer): Map<string, string> {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end === -1) throw new Error("This is not an Excel file.");
  const files = new Map<string, string>();
  let at = bytes.readUInt32LE(end + 16);
  for (let i = bytes.readUInt16LE(end + 10); i > 0; i -= 1) {
    const [name, extra, comment] = [28, 30, 32].map((offset) => bytes.readUInt16LE(at + offset));
    const start = bytes.readUInt32LE(at + 42);
    const data = start + 30 + bytes.readUInt16LE(start + 26) + bytes.readUInt16LE(start + 28);
    const packed = bytes.subarray(data, data + bytes.readUInt32LE(at + 20));
    const isPacked = bytes.readUInt16LE(at + 10) === 8;
    files.set(
      bytes.toString("utf8", at + 46, at + 46 + name),
      // A file that says it unpacks to more than this is not a book.
      (isPacked ? inflateRawSync(packed, { maxOutputLength: 64 * 1024 * 1024 }) : packed).toString("utf8")
    );
    at += 46 + name + extra + comment;
  }
  return files;
}
