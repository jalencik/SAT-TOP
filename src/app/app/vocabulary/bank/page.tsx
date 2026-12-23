import { BankSearch } from "@/components/vocabulary/BankSearch";
import { getDailyWords } from "@/lib/daily-words";

export const metadata = { title: "Word bank" };

export default function VocabularyBankPage() {
  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">Word bank</h1>
      <p className="mt-1 text-text-2">
        Look up any word to see what it means, then keep it in My library.
      </p>
      {/* Not awaited: the search box is there at once, and today's words follow. */}
      <BankSearch daily={getDailyWords()} />
    </div>
  );
}
