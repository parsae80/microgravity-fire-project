import Link from 'next/link'
import OpenChatButton from '@/components/chat/OpenChatButton'

export default function ClosingScene() {
  return (
    <section aria-labelledby="closing-title" className="relative overflow-hidden py-40">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%]"
        style={{ background: 'radial-gradient(60% 80% at 50% 100%, rgb(var(--color-accent) / 0.18), transparent 70%)' }}
      />
      <div className="section-shell relative text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- static logo; no optimization needed */}
        <img
          src="/images/prometheus-banner-lg.webp"
          alt="Prometheus: fire safety insights for NASA"
          width={1168}
          height={784}
          loading="lazy"
          className="mx-auto h-auto w-full max-w-[22rem] [mask-image:linear-gradient(to_right,transparent,black_18%,black_82%,transparent)] sm:max-w-xl lg:max-w-2xl"
        />
        <h2 id="closing-title" className="display-lg mx-auto mt-6 max-w-4xl">
          Make the next giant leap a safer one.
        </h2>
        <p className="lede mx-auto mt-6">
          Rank investigations for your habitat, test conditions against real NASA results, and ask an AI agent that
          shows its evidence.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard" className="btn-primary">
            Open the dashboard
          </Link>
          <OpenChatButton className="btn-ghost">Ask the AI agent</OpenChatButton>
        </div>
      </div>

      <footer className="section-shell relative mt-32 border-t border-line/60 pt-8 text-xs text-muted">
        <p>
          Data: NASA Physical Sciences Informatics (PSI) and NASA Technical Reports Server (NTRS). Built for NASA Space
          Apps Challenge 2026, Challenge #8. Flame visuals are illustrative unless marked as NASA footage. Research
          decision support, not a certified safety rating.
        </p>
      </footer>
    </section>
  )
}
