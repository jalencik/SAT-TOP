// A question that stands only in a book has "book:" in front of its id, in every
// table that names one. Apart from book-own-questions.ts because the mocks ask
// this too, and have no use for who is signed in.
export const isBookOwnId = (id: string): boolean => id.startsWith("book:");
