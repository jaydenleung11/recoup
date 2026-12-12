"use client";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const questions = [
  {
    question: "Is this legal advice?",
    answer: "No. Recoup helps you review housing charges against your lease. It is not legal advice.",
  },
  {
    question: "Do you email my property manager?",
    answer: "Only after you approve an inquiry. Nothing is sent without your explicit approval.",
  },
  {
    question: "What data do you use?",
    answer: "Your lease, invoices, and payments from Bilt or your uploads.",
  },
  {
    question: "How does Bilt connect?",
    answer: "With read-only sign-in using your own Bilt account.",
  },
];

export function FaqSection() {
  return (
    <section id="faq" className="relative py-24 lg:py-32">
      <div className="mx-auto grid max-w-[1400px] gap-12 px-6 lg:grid-cols-12 lg:gap-20 lg:px-12">
        <div className="lg:col-span-5">
          <span className="mb-6 inline-flex items-center gap-3 text-sm font-mono text-muted-foreground">
            <span className="h-px w-12 bg-foreground/30" />
            FAQ
          </span>
          <h2 className="text-balance text-5xl font-display tracking-tight leading-[0.95] md:text-6xl lg:text-7xl">
            Good to
            <br />
            <span className="text-muted-foreground">know.</span>
          </h2>
        </div>
        <div className="lg:col-span-7">
          <Accordion className="w-full">
            {questions.map((item) => (
              <AccordionItem key={item.question} value={item.question}>
                <AccordionTrigger className="py-6 text-left text-base sm:text-lg hover:no-underline">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  );
}
