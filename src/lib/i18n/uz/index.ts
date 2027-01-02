// The Uzbek table, one file per part of the app so each part can be read
// (and checked by the teacher) on its own. Keys are the English lines exactly
// as the app writes them; see ../translate.ts and ../GLOSSARY.md.
import { common } from "./common";
import { shared } from "./shared";
import { practiceScreen } from "./practice-screen";
import { practiceLists } from "./practice-lists";
import { pastPapers } from "./past-papers";
import { mock } from "./mock";
import { dashboard } from "./dashboard";
import { vocabCommunity } from "./vocab-community";
import { pro } from "./pro";

export const UZ_PARTS: Record<string, Record<string, string>> = {
  common,
  shared,
  practiceScreen,
  practiceLists,
  pastPapers,
  mock,
  dashboard,
  vocabCommunity,
  pro,
};

export const UZ: Record<string, string> = Object.assign({}, ...Object.values(UZ_PARTS));
