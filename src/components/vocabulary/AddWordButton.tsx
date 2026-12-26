"use client";

import { useState } from "react";
import { AddVocabWordModal } from "@/components/practice/AddVocabWordModal";
// The same glyph the practice screen's add-vocab control uses, so the two
// entry points read as one feature rather than two unrelated buttons.
import { VocabIcon } from "@/components/app/icons";
import { useT } from "@/lib/i18n/client";

// The visible way to add a word to My library.
//
// The owner asked for "adding vocab to the my library in vocab section as
// well" - and he was right that it was missing, even though the underlying
// feature has existed all along. There were only two ways to add a word:
//
//   1. the Bank tab, but its Add button only appears AFTER a successful
//      dictionary search, below the definition card;
//   2. a collapsed <details> at the very BOTTOM of this page, underneath the
//      entire word list - on a 375px phone with thirty saved words that is
//      thousands of pixels down.
//
// Neither is an "Add a word" button, so from the student's side there wasn't
// one. This is that button, at the top of the list where it is looked for.
//
// It opens the SAME modal the practice screen uses, which means it goes
// through quickAddWord and fills the definition and example from the
// dictionary automatically. That matters beyond convenience: Flashcards and
// Activate both skip words with a blank definition, so a word added through
// the manual form at the bottom of this page is only practisable if the
// student writes the meaning themselves. This path produces a word that is
// immediately practisable, which is the whole point of adding it.
//
// A client component only because my-words/page.tsx is an async server
// component and something has to hold the modal's open state.
export function AddWordButton() {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 items-center gap-2 self-start rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110"
      >
        <VocabIcon className="h-5 w-5" />
        {t("Add a word")}
      </button>
      <AddVocabWordModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
