import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { problemsIn } from "../scripts/book-file";
import { bookFrom, readWorkbook, type SiteNotes } from "../scripts/excel-book";

// A BOOK SOMEBODY TYPED INTO EXCEL.
//
// The people who type the books do not write code, so everything that can go
// wrong in their file has to be said in words that name the place. And a
// question that quietly went missing, or lost a letter on the way in, would be
// found by a student.

// ---------------------------------------------------------------------------
// The Excel file itself.

function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const title = Buffer.from(name);
    const packed = deflateRawSync(Buffer.from(text));
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt16LE(title.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt16LE(title.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(head, title, packed);
    list.push(entry, title);
    at += head.length + title.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(list.length / 2, 8);
  end.writeUInt16LE(list.length / 2, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...list, end]);
}

const excel = (rows: string, shared = "") =>
  zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Questions" sheetId="1" r:id="rId3"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId3" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/sharedStrings.xml": `<sst>${shared}</sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${rows}</sheetData></worksheet>`,
  });

describe("an Excel file is read cell by cell", () => {
  test("shared texts, texts in the cell, numbers, and a cell nobody filled in", () => {
    const book = readWorkbook(
      excel(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
          '<row r="2"><c r="A2"><v>7</v></c><c r="C2" t="inlineStr"><is><t>typed in the cell</t></is></c></row>' +
          '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" s="4"/><c r="C3"><v>0.5</v></c></row>',
        "<si><t>Number</t></si><si><t>Level</t></si><si><t>Question</t></si>" +
          '<si><r><rPr><b/></rPr><t xml:space="preserve">two </t></r><r><t>runs</t></r></si>'
      )
    );
    assert.deepEqual(book.Questions, [
      { Number: "7", Level: "", Question: "typed in the cell" },
      { Number: "two runs", Level: "", Question: "0.5" },
    ]);
  });

  test("signs that XML writes in its own way arrive as the signs", () => {
    const book = readWorkbook(
      excel('<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c></row>',
        "<si><t>Rule</t></si><si><t>5 &lt; 6 &amp; o&#8216;ng_x000D_\nyana &#x221A;3</t></si>")
    );
    assert.equal(book.Questions[0].Rule, "5 < 6 & o‘ng\nyana √3");
  });

  test("a file that is not an Excel file says so", () => {
    assert.throws(() => readWorkbook(Buffer.from("%PDF-1.7 not this one")), /This is not an Excel file/);
  });
});

// ---------------------------------------------------------------------------
// The sheets, as a book.

type Sheets = Record<string, Record<string, string>[]>;
const question = (Chapter: string, Number: string, more: Record<string, string> = {}) => ({
  Chapter, Number, Topic: "Circles", Level: "Hard", Passage: "", Question: "What is $x$?", Picture: "",
  A: "1", B: "2", C: "3", D: "4", Answer: "B", "Solution step 1": "$x = 2$", "Solution step 2": "", ...more,
});
const sheets = (): Sheets => ({
  Chapters: [
    { Chapter: "1", Name: "Practice 1", Subtitle: "Aralash", Tip: "" },
    { Chapter: "2", Name: "Lines & Angles", Subtitle: "Chiziqlar", Tip: "Calculator." },
  ],
  Rules: [{ Chapter: "2", "Rule name": "Qoida", Rule: "180 gradus" }],
  Questions: [
    question("1", "1"),
    question("1", "2", { A: "", B: "", C: "", D: "", Answer: "5/8", "Solution step 2": "Javob $\\frac{5}{8}$" }),
    question("1", "3"),
    question("2", "1", { Picture: "h-2-1.png", A: "a.png", B: "b.png", C: "c.png", D: "d.png" }),
  ],
});
const notes = (more: Partial<SiteNotes> = {}): SiteNotes => ({
  id: "hardbook", sort_order: 3, status: "draft", title: "HardBook", summary: "", labels: { "1": "Advanced" },
  left_out: [], bank: {}, added: [], corrections: [],
  alt: { "h-2-1.png": "Two lines.", "a.png": "Line a.", "b.png": "Line b.", "c.png": "Line c.", "d.png": "Line d." },
  ...more,
});
const make = (more: Partial<SiteNotes> = {}, change: (s: Sheets) => void = () => {}, has = () => true) => {
  const all = sheets();
  change(all);
  return bookFrom(all, notes(more), has);
};
const at = (book: ReturnType<typeof make>, chapter: string, number: number) =>
  book.questions.find((q) => q.chapter_id === chapter && q.number === number);

describe("the sheets become a book the loader accepts", () => {
  test("every question arrives, at its printed number, with nothing to complain about", () => {
    const book = make();
    assert.deepEqual(problemsIn(book), []);
    assert.deepEqual(book.questions.map((q) => `${q.chapter_id} ${q.number}`), [
      "hardbook-lines-angles 1", "hardbook-practice-1 1", "hardbook-practice-1 2", "hardbook-practice-1 3",
    ]);
    assert.deepEqual(book.chapters.map((c) => [c.slug, c.label, c.rules.length, c.tip]), [
      ["practice-1", "Advanced", 0, ""],
      ["lines-angles", "", 1, "Calculator."],
    ]);
    assert.equal(at(book, "hardbook-practice-1", 1)?.own?.id, "book:hardbook:1:1");
  });

  test("no choices means the student types the answer", () => {
    const typed = at(make(), "hardbook-practice-1", 2);
    assert.equal(typed?.own?.question_type, "spr");
    assert.equal(typed?.own?.choices, null);
    assert.deepEqual(typed?.steps, ["$x = 2$", "Javob $\\frac{5}{8}$"]);
  });

  test("a choice can be a picture, and every picture says what it shows", () => {
    const own = at(make(), "hardbook-lines-angles", 1)?.own;
    assert.deepEqual(own?.picture, { file: "h-2-1.png", alt: "Two lines." });
    assert.deepEqual(own?.choices?.[1], { label: "B", text: "", picture: { file: "b.png", alt: "Line b." } });
    assert.match(problemsIn(make({ alt: {} })).join("\n"), /no words say what h-2-1\.png shows/);
  });

  test("a question the bank has too is the bank's, and keeps the book's solution", () => {
    const shared = at(make({ bank: { "1.1": "abc" } }), "hardbook-practice-1", 1);
    assert.deepEqual(shared, { chapter_id: "hardbook-practice-1", number: 1, steps: ["$x = 2$"], question_id: "abc" });
  });

  test("a question that is left out is named, so its number is not a hole", () => {
    const book = make({ left_out: ["1.2"] });
    assert.equal(at(book, "hardbook-practice-1", 2), undefined);
    assert.deepEqual(book.left_out, [{ chapter_id: "hardbook-practice-1", number: 2 }]);
    assert.deepEqual(problemsIn(book), []);
    // The same question gone without a word is one somebody lost.
    const lost = make({}, (s) => void s.Questions.splice(1, 1));
    assert.match(problemsIn(lost).join("\n"), /question 2 is missing or is there twice/);
  });

  test("a question that is not in the Excel comes from the bank, with our solution", () => {
    const book = make({ bank: { "1.4": "abc" }, added: [{ at: "1.4", steps: ["Javob: 7"] }] });
    assert.deepEqual(problemsIn(book), []);
    assert.equal(at(book, "hardbook-practice-1", 4)?.question_id, "abc");
  });
});

describe("a slip in the Excel is corrected once, and never twice", () => {
  const fix = { sheet: "Questions", at: "1.2", column: "Answer", from: "5/8", to: "5/9" };

  test("the correction is made", () => {
    assert.equal(at(make({ corrections: [fix] }), "hardbook-practice-1", 2)?.own?.answer, "5/9");
  });

  test("a dollar sign in it is a dollar sign", () => {
    const money = { sheet: "Questions", at: "1.1", column: "Question", from: "$x$", to: "$x$ in \\$&" };
    assert.equal(at(make({ corrections: [money] }), "hardbook-practice-1", 1)?.own?.question, "What is $x$ in \\$&?");
  });

  test("an Excel somebody has corrected since stops the loader", () => {
    assert.throws(
      () => make({ corrections: [fix] }, (s) => void (s.Questions[1].Answer = "5/9")),
      /site\.json corrects Questions 1\.2, Answer, and "5\/8" is not there exactly once/
    );
  });
});

describe("what is wrong with a file is said in words", () => {
  const cases: [RegExp, () => unknown][] = [
    [/no rows on a sheet called Rules/, () => make({}, (s) => void delete s.Rules)],
    [/The Questions sheet has no column called Level/, () => make({}, (s) => s.Questions.forEach((q) => void delete q.Level))],
    [/Chapter 3 is not on the Chapters sheet/, () => make({}, (s) => void (s.Questions[0].Chapter = "3"))],
    [/Question 2\.1 names the picture h-2-1\.png, and it is not in the folder/, () => make({}, () => {}, () => false)],
    [/Question 1\.1 has a passage/, () => make({}, (s) => void (s.Questions[0].Passage = "Long ago"))],
  ];
  for (const [says, load] of cases) test(String(says), () => assert.throws(load, says));
});
