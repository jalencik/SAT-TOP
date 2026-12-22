// How far through the book a student is: a bar, and the same thing in words
// above it. The bar is hidden from screen readers because the words say it.
export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div>
      <p className="text-text-2 tabular-nums">{label}</p>
      <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-divider">
        <div className="h-full rounded-full bg-book" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
