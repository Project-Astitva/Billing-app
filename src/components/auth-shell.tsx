import Image from "next/image";
import { Calculator, FileCheck2, Hash } from "lucide-react";

const POINTS = [
  { icon: Hash, text: "Bill numbers given out in order, never repeated" },
  { icon: Calculator, text: "CGST, SGST and IGST worked out for you" },
  { icon: FileCheck2, text: "A clean PDF ready to send to the customer" },
];

/** Split screen for sign-in pages: brand panel on the left (large screens), the form on the right. */
export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="relative hidden overflow-hidden bg-panel p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="absolute -top-40 -left-32 size-[520px] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--pa-accent)_45%,transparent),transparent_68%)]"
        />
        <div
          aria-hidden
          className="absolute -right-24 -bottom-48 size-[460px] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--pa-accent)_30%,transparent),transparent_70%)]"
        />
        <p className="relative text-sm font-semibold text-white/70">
          Project Astitva
        </p>
        <div className="relative grid max-w-md gap-8">
          <h1 className="text-4xl leading-[1.1] font-bold tracking-tight">
            GST billing, done right every time.
          </h1>
          <ul className="grid gap-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-3 text-[0.95rem] text-white/80"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <Icon className="size-[18px] text-white" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/50">Bharuch, Gujarat</p>
      </section>

      <section className="flex items-center justify-center bg-card px-5 py-12 sm:px-10">
        <div className="grid w-full max-w-sm animate-enter gap-8">
          {/* The logo file has a white background, so in dark mode it sits on a small light card. */}
          <Image
            src="/logo.png"
            alt="Project Astitva"
            width={150}
            height={58}
            priority
            className="h-auto w-[150px] dark:box-content dark:rounded-lg dark:bg-white dark:px-2.5 dark:py-1.5"
          />
          <div className="grid gap-2">
            <h2 className="text-2xl font-bold tracking-tight text-ink">
              {title}
            </h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
