import Image, { type StaticImageData } from "next/image";
import { MountainMark } from "@/components/landing/MountainMark";
import english1 from "./covers/english-1.webp";
import english2 from "./covers/english-2.webp";
import hardbook from "./covers/hardbook.webp";
import mathBook1 from "./covers/math-book-1.webp";
import vocabook from "./covers/vocabook.webp";
import writingGuide from "./covers/writing-guide.webp";

// THE PRINTED COVERS, by book id. They are the same files the books are printed
// from with one word changed: the old site address on them no longer works.
//
// A book with no cover here yet gets one drawn in the same colours, so adding a
// book never needs a picture first.
const COVERS: Record<string, StaticImageData> = {
  "english-1": english1,
  "english-2": english2,
  hardbook,
  "math-book-1": mathBook1,
  "writing-guide": writingGuide,
  // Drawn from the printed Vocabook's cover (the notebook page), in the book's
  // Uzbek wording: the owner's picture of it was too small to use as it is.
  vocabook,
};

// Decorative on every page it is on: the title stands beside it in words.
export function BookCover({
  id,
  title,
  sizes,
  className = "",
}: {
  id: string;
  title: string;
  sizes: string;
  className?: string;
}) {
  const cover = COVERS[id];
  const box = `overflow-hidden rounded-control border border-divider ${className}`;
  if (cover) return <Image src={cover} alt="" sizes={sizes} className={`${box} h-auto`} />;

  // "SAT Math Book, Part 1" is a name and a part, and a cover sets them apart.
  const [name, part] = title.split(/,\s*(?=Part\b)/);
  return (
    <div
      aria-hidden="true"
      className={`${box} flex aspect-[720/1019] flex-col justify-between bg-book p-3 text-book-bar-ink`}
    >
      <MountainMark className="h-6 w-6" />
      <span className="font-heading text-sm leading-tight font-bold">
        {name}
        {part && <span className="mt-1 block text-xs">{part}</span>}
      </span>
    </div>
  );
}
