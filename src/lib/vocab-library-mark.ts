// THE "MY LIBRARY CHANGED" MARK, IN A FILE OF ITS OWN.
//
// A word collected on the practice screen cannot refresh the vocabulary tabs
// from there - that would re-render the question page - so it leaves this
// mark, and the Word bank or My library, whichever the student opens first,
// spends it on one router.refresh(). Flashcards and Activate do not read it.
// AddVocabWordModal.tsx explains the whole arrangement.
//
// WHY IT IS NOT IN THE MODAL ANY MORE. The Word bank (BankSearch.tsx) has to
// read the mark, and reading it out of AddVocabWordModal.tsx put the whole
// practice-screen sheet into the Word bank's download, on a page that never
// opens it. So this file holds the mark and nothing else, and imports
// nothing: whatever reads it pays for these few lines only.
// tests/vocabulary-smooth-taps.test.ts fails if the Word bank reaches the
// modal again.
//
// MODULE SCOPE, like the chrome lock in AppShellClient.tsx: it has to outlive
// the practice screen that set it. Only client components import this file,
// and the browser keeps one copy of a module however many screens import it,
// so the modal and the Word bank write and read the same switch. It is a
// switch, not a count: three words collected in a row still cost one refresh.
//
// NOT "use server". A server action's module state lives in the server's
// memory, shared by every student that instance serves, so one student's word
// would refresh another student's tabs.

let libraryChangedElsewhere = false;

/** Called once a word has been saved outside the vocabulary tabs. */
export function markLibraryChangedElsewhere(): void {
  libraryChangedElsewhere = true;
}

/**
 * True if a word was saved outside the vocabulary tabs since the last read.
 * Reading it clears it, so only the first screen to ask pays for a refresh.
 */
export function takeLibraryChangedElsewhere(): boolean {
  const changed = libraryChangedElsewhere;
  libraryChangedElsewhere = false;
  return changed;
}
