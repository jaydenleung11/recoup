import { Navigation } from "@/components/landing/navigation";
import { HeroSection } from "@/components/landing/hero-section";
import { AuditDemo } from "@/components/landing/audit-demo";
import { ScrollProgress } from "@/components/landing/scroll-progress";
import { TrustSection } from "@/components/landing/trust-section";
import { FeaturesSection } from "@/components/landing/features-section";
import { HowItWorksSection } from "@/components/landing/how-it-works-section";
import { TestimonialsSection } from "@/components/landing/testimonials-section";
import { PricingSection } from "@/components/landing/pricing-section";
import { FaqSection } from "@/components/landing/faq-section";
import { FooterSection } from "@/components/landing/footer-section";
import { instrumentSans, jetbrainsMono } from "@/components/landing/fonts";

export const metadata = {
  title: "Recoup — Check your rent against your lease",
  description:
    "Review housing charges against your lease, with evidence for potential discrepancies. Nothing is sent without your approval.",
};

export default function Home() {
  return (
    <main
      className={`${instrumentSans.variable} ${jetbrainsMono.variable} landing-theme relative min-h-screen overflow-x-hidden`}
    >
      <ScrollProgress />
      <Navigation />
      <HeroSection />
      <TrustSection />
      <AuditDemo />
      <FeaturesSection />
      <HowItWorksSection />
      <TestimonialsSection />
      <PricingSection />
      <FaqSection />
      <FooterSection />
    </main>
  );
}
