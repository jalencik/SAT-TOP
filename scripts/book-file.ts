// THE FILE A BOOK IS LOADED FROM, AND WHAT MAKES ONE FIT TO LOAD.
//
// The file itself stays out of git: the repository is public, and the Uzbek
// solutions are what a student joins the course for. It lives in /questions,
// which .gitignore covers. scripts/load-books.ts reads it, and
// scripts/excel-book.ts makes one out of a book somebody typed into Excel.

import { unreadableAnswerForms } from "@/lib/answer-check";
import { bookBlocks } from "@/lib/book-text";

export type BookFile = {
  books: {
    id: string;
    title: string;
    subject: "math" | "english";
    summary: string;
    status: "draft" | "published";
    sort_order: number;
  }[];
  chapters: {
    id: string;
    book_id: string;
    slug: string;
    label: string;
    title: string;
    subtitle: string;
    rules: { title: string; text: string }[];
    tip: string;
    sort_order: number;
  }[];
  questions: BookQuestion[];
  // Numbers the book prints and the site leaves out. Without them a hole in the
  // numbers is a question somebody lost.
  left_out?: { chapter_id: string; number: number }[];
};

// What stands at a printed number: a question our bank has, or one that only
// the book has. Never both, and never neither.
export type BookQuestion = {
  chapter_id: string;
  number: number;
  steps: string[];
  question_id?: string;
  own?: OwnQuestion;
};

export type OwnQuestion = {
  id: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  question_type: "mcq" | "spr";
  question: string;
  picture: FilePicture | null;
  choices: { label: string; text: string; picture: FilePicture | null }[] | null;
  answer: string;
};

// The file's name in the book's own "pictures" folder.
export type FilePicture = { file: string; alt: string };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Text a student reads, with the marks src/lib/book-text.ts knows and nothing
// else. A tag would be printed as a tag, a mark with no partner as a star, and
// a formula that cannot be drawn would stop the whole page.
function textProblem(text: string): string | null {
  if (text.trim() === "") return "is empty";
  const words = text.replace(/\\[*$]/g, "").replace(/\$[^$]+\$/g, "");
  if (/<\/?[a-z][^>]*>/i.test(words)) return "has an HTML tag in it";
  if (words.replace(/\*\*(.+?)\*\*|\*(.+?)\*/g, "").includes("*")) return "has a * with no partner";
  // "$350 million" is money. "$x + 5" is a formula that somebody did not close.
  if (/\$(?!\d[\d.,]*(?:\s|$))/.test(words)) return "has a $ with no partner";
  try {
    bookBlocks(text);
    return null;
  } catch (error) {
    return `has a formula that cannot be drawn: ${error instanceof Error ? error.message : error}`;
  }
}

const repeated = (values: string[]) => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];

/** Everything wrong with a file, in words. Empty means it is fit to load. */
export function problemsIn(file: BookFile): string[] {
  const problems: string[] = [];
  const bad = (text: string) => void problems.push(text);

  const bookIds = new Set(file.books.map((b) => b.id));
  for (const id of repeated(file.books.map((b) => b.id))) bad(`book ${id} is in the file twice`);
  for (const book of file.books) {
    if (!SLUG.test(book.id)) bad(`book ${book.id}: the id is not a plain address`);
    if (!file.chapters.some((c) => c.book_id === book.id)) bad(`book ${book.id} has no chapters`);
  }

  for (const id of repeated(file.chapters.map((c) => c.id))) bad(`chapter ${id} is in the file twice`);
  for (const address of repeated(file.chapters.map((c) => `${c.book_id}/${c.slug}`))) {
    bad(`two chapters share the address ${address}`);
  }
  const chapterIds = new Set(file.chapters.map((c) => c.id));
  for (const chapter of file.chapters) {
    const where = `chapter ${chapter.id}`;
    if (!bookIds.has(chapter.book_id)) bad(`${where} belongs to no book in the file`);
    if (!SLUG.test(chapter.slug)) bad(`${where}: the slug is not a plain address`);
    const texts = [
      ["the subtitle", chapter.subtitle],
      ...(chapter.tip ? [["the tip", chapter.tip]] : []),
      ...chapter.rules.flatMap((r, i) => [
        [`rule ${i + 1}'s title`, r.title],
        [`rule ${i + 1}`, r.text],
      ]),
    ];
    for (const [what, text] of texts) {
      const problem = textProblem(text);
      if (problem) bad(`${where}: ${what} ${problem}`);
    }

    // 1, 2, 3 with no hole and nothing twice: the number is the one printed in
    // the book, and it is what a teacher says out loud in class. A number that
    // is left out on purpose is named in left_out, and nothing else is a hole.
    const questions = file.questions.filter((q) => q.chapter_id === chapter.id);
    const leftOut = (file.left_out ?? []).filter((q) => q.chapter_id === chapter.id);
    const numbers = [...questions, ...leftOut].map((q) => q.number).sort((a, b) => a - b);
    if (questions.length === 0) bad(`${where} has no questions`);
    const wrong = numbers.findIndex((n, i) => n !== i + 1);
    if (wrong !== -1) bad(`${where}: question ${wrong + 1} is missing or is there twice`);
    for (const id of repeated(questions.flatMap((q) => q.question_id ?? []))) {
      bad(`${where} prints bank question ${id} twice`);
    }
  }

  for (const q of file.questions) {
    const where = `${q.chapter_id} question ${q.number}`;
    if (!chapterIds.has(q.chapter_id)) bad(`${where} belongs to no chapter in the file`);
    if (q.steps.length === 0) bad(`${where} has no solution`);
    for (const step of q.steps) {
      const problem = textProblem(step);
      if (problem) bad(`${where}: a step of the solution ${problem}`);
    }
    if (!q.question_id === !q.own) bad(`${where} has to be a bank question or the book's own, one of the two`);
    if (q.own) for (const problem of ownProblems(q.own)) bad(`${where}: ${problem}`);
  }
  for (const id of repeated(file.questions.flatMap((q) => q.own?.id ?? []))) bad(`${id} is in the file twice`);
  return problems;
}

function ownProblems(own: OwnQuestion): string[] {
  const problems: string[] = [];
  const check = (what: string, text: string) => {
    const problem = textProblem(text);
    if (problem) problems.push(`${what} ${problem}`);
  };
  if (!/^book:[a-z0-9-]+:\d+:\d+$/.test(own.id)) problems.push(`${own.id} is not an id for a book's own question`);
  if (!own.skill) problems.push("the topic is empty");
  if (!["E", "M", "H"].includes(own.difficulty)) problems.push("the level is not Easy, Medium or Hard");
  check("the question", own.question);

  const pictures = [own.picture, ...(own.choices ?? []).map((c) => c.picture)].filter((p) => p !== null);
  for (const picture of pictures) if (!picture.alt) problems.push(`no words say what ${picture.file} shows`);

  if (!own.choices) {
    if (!own.answer.trim()) problems.push("the answer is empty");
    // A word is an answer too ("Equal", "I and II"). "x > 5" is not a word, a
    // number or an expression, and only that exact text would ever match it.
    const unreadable = unreadableAnswerForms(own.answer).filter((form) => /[^\p{L}\s]/u.test(form));
    for (const form of unreadable) problems.push(`the answer "${form}" cannot be compared with what a student types`);
    return problems;
  }
  for (const choice of own.choices) if (!choice.picture) check(`choice ${choice.label}`, choice.text);
  if (own.choices.map((c) => c.label).join("") !== "ABCD") problems.push("the choices are not A, B, C and D");
  if (!own.choices.some((c) => c.label === own.answer)) problems.push(`the answer "${own.answer}" is not one of the choices`);
  for (const text of repeated(own.choices.map((c) => c.text || c.picture!.file))) problems.push(`two choices are "${text}"`);
  return problems;
}
