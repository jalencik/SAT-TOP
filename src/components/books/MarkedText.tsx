import { bookLine } from "@/lib/book-text";

// A line of the books' own text, with its formulas, **bold** and *italic*.
// src/lib/book-text.ts is the one place that knows the marks, and it escapes
// everything that was typed first, so nothing in it can become a tag here.
export function MarkedText({ text }: { text: string }) {
  return <span dangerouslySetInnerHTML={{ __html: bookLine(text) }} />;
}
