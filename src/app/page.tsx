import { Hero } from "@/components/landing/Hero";
import { Results } from "@/components/landing/Results";
import { Comparison } from "@/components/landing/Comparison";
import { Features } from "@/components/landing/Features";
import { Teachers } from "@/components/landing/Teachers";
import { Courses } from "@/components/landing/Courses";
import { Footer } from "@/components/landing/Footer";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col divide-y divide-divider">
      <Hero />
      <Results />
      <Comparison />
      <Features />
      <Teachers />
      <Courses />
      <Footer />
    </div>
  );
}
