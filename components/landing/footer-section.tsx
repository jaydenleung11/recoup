export function FooterSection() {
  return (
    <footer className="relative bg-black text-white">
      <div className="mx-auto max-w-[1400px] px-6 lg:px-12">
        <div className="flex flex-col gap-8 py-12 sm:flex-row sm:items-end sm:justify-between lg:py-16">
          <div>
            <a href="#top" className="mb-4 inline-flex text-2xl font-display text-white" aria-label="Recoup home">
              Recoup
            </a>
            <p className="max-w-xl text-sm leading-relaxed text-white/60">
              Recoup flags potential discrepancies. It is not legal advice.
            </p>
          </div>
          <p className="text-sm text-white/40">Built at eeg/hack @ Bilt</p>
        </div>
      </div>
    </footer>
  );
}
