import Image from "next/image";
import Link from "next/link";
import type { PublicSiteSettings } from "@/lib/site-settings";

export default function Hero({ settings, hasSignature }: { settings: PublicSiteSettings; hasSignature: boolean }) {
  return (
    <section aria-labelledby="home-title" className="relative isolate flex min-h-[62svh] items-end overflow-hidden bg-[#141414] md:min-h-[72svh]">
      {settings.heroPosterUrl && (
        <Image src={settings.heroPosterUrl} alt={settings.heroPosterAlt || ""} fill preload sizes="100vw" className="-z-20 object-cover object-center" />
      )}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/10 to-black/20" />
      <div className="w-full px-6 pb-8 pt-32 sm:px-10 md:px-[6vw] md:pb-14">
        <h1 id="home-title" className="max-w-[22ch] font-display text-[clamp(2.4rem,10.4vw,3.6rem)] md:text-[clamp(3.6rem,5.5vw,5.8rem)] font-light leading-[0.98] tracking-[-0.04em] text-[var(--foreground)]">
          <span className="block">{settings.heroHeadlineLineOne || "Luxury Marketing"}</span>
          <span className="block">{settings.heroHeadlineLineTwo || "for Exceptional Homes"}</span>
        </h1>
        <Link href={hasSignature ? "#signature-project" : settings.heroSecondaryDestination || "/portfolio"} className="mt-3 inline-flex min-h-11 items-center text-sm text-[var(--foreground)] underline decoration-white/55 underline-offset-[6px] focus-visible:outline-offset-4">
          {hasSignature ? "Selected work" : settings.heroSecondaryLabel || "View portfolio"}
        </Link>
      </div>
    </section>
  );
}
