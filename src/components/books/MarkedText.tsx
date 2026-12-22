// The books' own text, with the two marks it may carry: **bold** and *italic*.
//
// Plain text in, elements out - never HTML. What a book says is typed by people
// and stored in the database, so nothing in it can ever become a tag on a
// student's screen, whatever somebody pastes in.

const MARKS = /\*\*(.+?)\*\*|\*(.+?)\*/g;

export function MarkedText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(MARKS)) {
    if (match.index > at) parts.push(text.slice(at, match.index));
    parts.push(
      match[1] !== undefined ? (
        <strong key={match.index} className="font-semibold text-text">
          {match[1]}
        </strong>
      ) : (
        // Brown and slanted, the way the books set the words they point at.
        <em key={match.index} className="text-book-brown">
          {match[2]}
        </em>
      )
    );
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}
