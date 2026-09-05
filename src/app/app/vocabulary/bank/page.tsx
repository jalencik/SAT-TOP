import { BankSearch } from "@/components/vocabulary/BankSearch";

export default function VocabularyBankPage() {
  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="font-heading text-2xl text-text">Vocab bank</h1>
      <p className="mt-1 text-sm text-text-2">
        Look up any word for its real definition and an example sentence, straight
        from a dictionary - then add it to My library.
      </p>
      <BankSearch />
    </div>
  );
}
