import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";

import Footer from "@/app/components/Footer";
import Navbar from "@/app/components/Navbar";
import {
  getLocationPage,
  getPublishedLocationPages,
} from "@/lib/location-pages";
import { buildPageMetadata } from "@/lib/seo";
import { getCanonicalAbsoluteUrl } from "@/lib/site";
import { getSiteSettings } from "@/lib/site-settings";
import { splitParagraphs } from "@/lib/location-page-content";
import { prisma } from "@/lib/prisma";

type LocationPageProps = {
  params: Promise<{ city: string }>;
};

export async function generateMetadata({
  params,
}: LocationPageProps): Promise<Metadata> {
  const { city } = await params;
  const location = await getLocationPage(city);

  if (!location) {
    notFound();
  }

  const settings = await getSiteSettings();

  return buildPageMetadata({
    title: location.seoTitle,
    description: location.seoDescription,
    path: `/locations/${location.slug}`,
    settings,
  });
}

export default async function LocationLandingPage({
  params,
}: LocationPageProps) {
  const { city } = await params;
  const location = await getLocationPage(city);

  if (!location) {
    notFound();
  }

  const state = location.state?.trim();
  const stateNames = state && /^(co|colorado)$/i.test(state) ? ["CO", "Colorado"] : [state || ""];
  const [localProject, settings, locations, featuredServices] = await Promise.all([
    location.workspaceId && state ? prisma.project.findFirst({
      where: {
        workspaceId: location.workspaceId,
        city: { equals: location.city, mode: "insensitive" },
        state: { in: stateNames, mode: "insensitive" },
        status: "PUBLISHED",
        archivedAt: null,
      },
      orderBy: [{ displayOrder: "asc" }, { slug: "asc" }],
      select: { slug: true, title: true },
    }) : null,
    getSiteSettings(),
    getPublishedLocationPages(),
    prisma.service.findMany({ where: { ...(location.workspaceId ? { workspaceId: location.workspaceId } : {}), active: true, archivedAt: null }, orderBy: { displayOrder: "asc" }, take: 4, select: { name: true, slug: true, description: true } }),
  ]);
  const bookingHref = "/book";
  const introductionParagraphs = splitParagraphs(location.introduction);
  const marketStoryParagraphs = splitParagraphs(location.marketCopy);
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: settings.businessName,
    url: getCanonicalAbsoluteUrl(`/locations/${location.slug}`, settings.websiteUrl),
    telephone: settings.phoneE164,
    description: location.seoDescription,
    image: settings.heroPosterUrl || settings.brandLogoUrl
      ? getCanonicalAbsoluteUrl(settings.heroPosterUrl || settings.brandLogoUrl!, settings.websiteUrl)
      : undefined,
    areaServed: {
      "@type": "City",
      name: location.city,
      containedInPlace: {
        "@type": "State",
        name: location.state,
      },
    },
    serviceType: featuredServices.map((service) => service.name),
  };

  return (
    <main className="min-h-screen bg-[#090909] text-white">
      <Navbar variant="solid" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />

      <section className="relative min-h-[78svh] overflow-hidden border-b border-white/[0.08]">
        {settings.heroPosterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={settings.heroPosterUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-25"
          />
        ) : null}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#090909_10%,rgba(9,9,9,0.9)_46%,rgba(9,9,9,0.42)_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_22%,rgba(217,107,43,0.18),transparent_35%)]" />
        <div className="hero-grain pointer-events-none absolute inset-0 opacity-[0.035]" />

        <div className="container-shell relative flex min-h-[78svh] items-end py-20 sm:py-28 lg:py-32">
          <div className="max-w-5xl">
            <p className="eyebrow text-[var(--helios-orange)]">
              {settings.serviceArea} · {location.county}
            </p>
            <h1 className="mt-8 max-w-5xl font-display sm:mt-10 text-[clamp(3.6rem,8.5vw,8rem)] font-light leading-[0.84] tracking-[-0.06em]">
              Real Estate Media in{" "}
              <span className="text-[var(--helios-orange)]">
                {location.city}.
              </span>
            </h1>
            <p className="mt-10 max-w-2xl text-base leading-8 text-white/52 sm:mt-12 sm:text-lg lg:mt-14">
              {location.heroLead}
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href={bookingHref} className="admin-btn-primary">
                Book your shoot
              </Link>
              <Link href="/portfolio" className="admin-btn-secondary">
                Explore our work
              </Link>
            </div>
          </div>
        </div>
      </section>
      {localProject && (
        <section className="container-shell py-14">
          <p className="eyebrow mb-4">Selected work in {location.city}</p>
          <Link className="font-display text-4xl underline decoration-white/30 underline-offset-8" href={`/portfolio/${localProject.slug}`}>{localProject.title}</Link>
        </section>
      )}


      <section id="market-story" className="container-shell scroll-mt-40 grid gap-12 border-b border-white/[0.08] py-20 sm:py-28 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:gap-16 xl:gap-20">
        <div className="min-w-0">
          <p className="eyebrow text-[var(--helios-orange)]">
            Built for {location.city}
          </p>
          <h2 className="mt-6 font-display text-[clamp(2.8rem,5vw,5.2rem)] font-light leading-[0.92] tracking-[-0.05em]">
            {location.marketTitle}
          </h2>
          {location.featureImageUrl ? (
            <figure className="relative mt-10 aspect-[4/5] w-full overflow-hidden rounded-[0.35rem] bg-[#0d0d0d] shadow-[0_30px_80px_rgba(0,0,0,0.28)] lg:min-h-[48rem] lg:aspect-auto">
              <Image
                src={location.featureImageUrl}
                alt={location.featureImageAlt || ""}
                fill
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="object-cover"
                style={{ objectPosition: `${(location.featureImageFocalX ?? 0.5) * 100}% ${(location.featureImageFocalY ?? 0.5) * 100}%` }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_68%,rgba(9,9,9,0.72)_100%),linear-gradient(270deg,rgba(9,9,9,0.48)_0%,transparent_22%)]"
              />
            </figure>
          ) : null}
          {!location.featureImageUrl ? (
            <div className="mt-9 max-w-[34rem] space-y-6 border-l border-[var(--helios-orange)]/45 pl-6 text-base leading-8 text-white/58 sm:pl-8">
              {introductionParagraphs.map((paragraph, index) => (
                <p key={`intro-${index}`}>{paragraph}</p>
              ))}
            </div>
          ) : null}
        </div>
        <div className="min-w-0 lg:pt-10">
          {location.featureImageUrl ? (
            <div className="max-w-[42rem] space-y-6 text-base leading-8 text-white/58">
              {introductionParagraphs.map((paragraph, index) => (
                <p key={`intro-${index}`}>{paragraph}</p>
              ))}
            </div>
          ) : null}
          <div
            className={`${location.featureImageUrl ? "mt-8 border-t border-white/[0.08] pt-8" : ""} grid max-w-[42rem] gap-8 text-base leading-8 text-white/58`}
            style={{ rowGap: "2rem" }}
          >
            {marketStoryParagraphs.map((paragraph, index) => (
              <p key={`story-${index}`}>{paragraph}</p>
            ))}
          </div>
          <ul className="mt-9 grid gap-3 sm:grid-cols-2">
            {location.localDetails.map((detail) => (
              <li
                key={detail}
                className="flex items-start gap-3 border-t border-white/[0.08] pt-4 text-sm leading-6 text-white/42"
              >
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--helios-orange)]" />
                {detail}
              </li>
            ))}
          </ul>
          <div className="mt-10 border-t border-white/[0.1] pt-5">
            <p className="text-[0.56rem] font-semibold uppercase tracking-[0.18em] text-[var(--helios-orange)]">
              Serving {location.city} and nearby communities
            </p>
            <p className="mt-3 max-w-[42rem] text-sm leading-7 text-white/38">
              {location.serviceArea}
            </p>
          </div>
        </div>
      </section>

      <section className="container-shell py-20 sm:py-28">
        <div className="flex flex-col gap-5 border-b border-white/[0.08] pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow text-[var(--helios-orange)]">
              Complete listing presentation
            </p>
            <h2 className="mt-5 font-display text-4xl font-light tracking-[-0.04em] sm:text-6xl">
              Media designed to work together.
            </h2>
          </div>
          <Link
            href="/services"
            className="text-[0.58rem] font-semibold uppercase tracking-[0.16em] text-white/42 transition hover:text-white"
          >
            View every service →
          </Link>
        </div>

        <div className="grid border-x border-b border-white/[0.08] sm:grid-cols-2 xl:grid-cols-4">
          {featuredServices.map((service, index) => (
            <Link
              key={service.slug}
              href={`/services/${service.slug}`}
              className="group min-h-72 border-r border-t border-white/[0.08] p-6 transition hover:bg-white/[0.025] sm:p-7"
            >
              <p className="text-[0.55rem] font-semibold uppercase tracking-[0.18em] text-[var(--helios-orange)]">
                {String(index + 1).padStart(2, "0")}
              </p>
              <h3 className="mt-8 font-display text-3xl font-light tracking-[-0.035em] text-white">
                {service.name}
              </h3>
              <p className="mt-5 text-sm leading-7 text-white/36">
                {service.description || `Explore ${service.name} for this location.`}
              </p>
              <span className="mt-8 inline-block text-[0.55rem] font-semibold uppercase tracking-[0.16em] text-white/32 transition group-hover:text-white">
                Explore service →
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="border-y border-white/[0.08] bg-white/[0.015]">
        <div className="container-shell py-16 sm:py-20">
          <p className="text-[0.56rem] font-semibold uppercase tracking-[0.2em] text-white/28">
            {settings.businessName} across {settings.serviceArea}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {locations.map((item) => (
              <Link
                key={item.slug}
                href={`/locations/${item.slug}`}
                aria-current={
                  item.slug === location.slug ? "page" : undefined
                }
                className={`rounded-full border px-5 py-3 text-[0.58rem] font-semibold uppercase tracking-[0.14em] transition ${
                  item.slug === location.slug
                    ? "border-[var(--helios-orange)] bg-[var(--helios-orange)] text-black"
                    : "border-white/10 text-white/42 hover:border-white/25 hover:text-white"
                }`}
              >
                {item.city}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_50%,rgba(217,107,43,0.1),transparent_32%)]" />
        <div className="container-shell relative py-20 sm:py-24 lg:py-28">
          <div className="border-t border-white/[0.12] pt-8 sm:pt-10 lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)] lg:items-end lg:gap-16">
            <div>
              <p className="eyebrow text-[var(--helios-orange)]">
                Ready when you are
              </p>
              <h2 className="mt-6 max-w-[17ch] text-balance font-display text-[clamp(2.75rem,4.5vw,4.9rem)] font-light leading-[0.94] tracking-[-0.05em]">
                {location.ctaHeadline || `Let’s give your next ${location.city} listing the presentation it deserves.`}
              </h2>
            </div>

            <div className="mt-10 border-l border-[var(--helios-orange)]/50 pl-6 sm:pl-8 lg:mt-0">
              <p className="max-w-md text-sm leading-7 text-white/48 sm:text-base">
                Thoughtful media, built around the property and the way you want it to be seen.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={bookingHref} className="admin-btn-primary">
                  Book your shoot
                </Link>
                <Link href="/contact" className="admin-btn-secondary">
                  Talk with {settings.businessName.split(" ")[0]}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
