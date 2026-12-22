// THE FILE A BOOK IS LOADED FROM, AND WHAT MAKES ONE FIT TO LOAD.
//
// The file itself stays out of git: the repository is public, and the Uzbek
// solutions are what a student joins the course for. It lives in /questions,
// which .gitignore covers. scripts/load-books.ts reads it.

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
  questions: { chapter_id: string; number: number; question_id: string; steps: string[] }[];
};

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Text a student reads: plain, with **bold** and *italic* and nothing else. A
// tag would be printed as a tag, and a mark with no partner as a star.
function textProblem(text: string): string | null {
  if (text.trim() === "") return "is empty";
  if (/<\/?[a-z][^>]*>/i.test(text)) return "has an HTML tag in it";
  if (text.replace(/\*\*(.+?)\*\*|\*(.+?)\*/g, "").includes("*")) return "has a * with no partner";
  return null;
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
    // the book, and it is what a teacher says out loud in class.
    const questions = file.questions.filter((q) => q.chapter_id === chapter.id);
    const numbers = questions.map((q) => q.number).sort((a, b) => a - b);
    if (numbers.length === 0) bad(`${where} has no questions`);
    const wrong = numbers.findIndex((n, i) => n !== i + 1);
    if (wrong !== -1) bad(`${where}: question ${wrong + 1} is missing or is there twice`);
    for (const id of repeated(questions.map((q) => q.question_id))) {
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
  }
  return problems;
}
