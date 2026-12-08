import Image from "next/image";
import Link from "next/link";
import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import TrustedBy from "./components/TrustedBy";
import InTheirWords from "./components/InTheirWords";
import PrimaryConversion from "./components/PrimaryConversion";
import Footer from "./components/Footer";
import { prisma } from "@/lib/prisma";
import { featuredTestimonialWhere } from "@/lib/testimonials";
import { getPublicAssetUrl } from "@/lib/r2-upload";
import { defaultHomeCta, getCtaForSlot } from "@/lib/ctas";
import { getSiteSettings } from "@/lib/site-settings";
import { buildPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";

import { getPublicWorkspaceId } from "@/lib/public-workspace";
import { normalizeGoogleReviewDisplayMode, publicGoogleReviewWhere } from "@/lib/google-business-public";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return buildPageMetadata({
    title: settings.defaultSeoTitle,
    description: settings.defaultSeoDescription,
    path: "/",
    settings,
  });
}

export default async function Home() {
  const publicWorkspaceId = await getPublicWorkspaceId();
  const settings = await getSiteSettings();
  const googleReviewDisplayMode = normalizeGoogleReviewDisplayMode(settings.googleReviewDisplayMode);
  const [testimonials, googleReviews, googleReviewAggregate, trustedLogos, homepageProjects, homepageCta] = await Promise.all([
    prisma.testimonial.findMany({
      where: featuredTestimonialWhere,
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, agentName: true, jobTitle: true, brokerage: true,
        testimonial: true, photoUrl: true, photoAlt: true, focalX: true,
        focalY: true, rating: true, sourceUrl: true,
      },
    }),
    prisma.googleBusinessReview.findMany({
      where: { ...publicGoogleReviewWhere(publicWorkspaceId, googleReviewDisplayMode), testimonialId: null },
      orderBy: [{ reviewUpdatedAt: "desc" }, { reviewCreatedAt: "desc" }, { createdAt: "desc" }],
      take: 20,
      select: { id: true, reviewerName: true, reviewText: true, starRating: true, reviewCreatedAt: true },
    }),
    prisma.googleBusinessReview.aggregate({ where: { workspaceId: publicWorkspaceId, syncStatus: "CURRENT" }, _count: { _all: true }, _avg: { starRating: true } }),
    prisma.trustedLogo.findMany({
      where: { published: true, logoUrl: { not: null } },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, organizationName: true, logoUrl: true, logoAlt: true, websiteUrl: true, monochrome: true, displayColor: true, displayOpacity: true, displayScale: true },
    }),
    prisma.homepageProject.findMany({
      where: { active: true, project: { status: "PUBLISHED", archivedAt: null, workspaceId: publicWorkspaceId, heroMedia: { storageKey: { not: null }, visibility: "VISIBLE" } } },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      take: 1,
      select: { titleOverride: true, project: { select: { title: true, slug: true, locationLabel: true, city: true, state: true, heroMedia: { select: { storageKey: true, altText: true, focalX: true, focalY: true } } } } },
    }),
    getCtaForSlot("HOME_PRIMARY"),
  ]);
  const featuredProject = homepageProjects
    .filter((item) => item.project.heroMedia?.storageKey)
    .map((item) => ({
      title: item.titleOverride || item.project.title,
      href: `/portfolio/${item.project.slug}`,
      image: getPublicAssetUrl(item.project.heroMedia!.storageKey!),
      imageAlt: item.project.heroMedia?.altText || item.project.title,
      location: item.project.locationLabel || [item.project.city, item.project.state].filter(Boolean).join(", "),
      position: `${(item.project.heroMedia?.focalX ?? 0.5) * 100}% ${(item.project.heroMedia?.focalY ?? 0.5) * 100}%`,
    }))[0] ?? null;
  return (
    <main>
      <Navbar />
      <Hero settings={settings} hasSignature={Boolean(featuredProject)} />
      {featuredProject && (
        <section id="signature-project" aria-labelledby="signature-title" className="scroll-mt-20 pt-6 md:pt-10">
          <figure>
            <div className="relative aspect-[5/4] sm:aspect-[2.2/1]">
              <Image src={featuredProject.image} alt={featuredProject.imageAlt} fill sizes="100vw" className="object-cover" style={{ objectPosition: featuredProject.position }} />
            </div>
            <figcaption className="flex items-baseline justify-between gap-4 px-6 py-5 sm:px-10 md:px-[6vw]">
              <div>
                <h2 id="signature-title" className="font-display text-2xl font-normal leading-tight md:text-3xl">{featuredProject.title}</h2>
                {featuredProject.location && <p className="mt-1 text-sm text-white/65">{featuredProject.location}</p>}
              </div>
              <Link href={featuredProject.href} className="inline-flex min-h-11 shrink-0 items-center text-sm underline decoration-white/45 underline-offset-[6px]">View the story</Link>
            </figcaption>
          </figure>
          <div className="px-6 pb-8 sm:px-10 md:px-[6vw]">
            <Link href={settings.portfolioButtonDestination || "/portfolio"} className="inline-flex min-h-11 items-center text-sm text-white/65 hover:text-white focus-visible:text-white">{settings.portfolioButtonLabel || "View portfolio"}</Link>
          </div>
        </section>
      )}
      <TrustedBy logos={trustedLogos.map((logo) => ({
        id: logo.id,
        organizationName: logo.organizationName,
        src: logo.logoUrl!,
        alt: logo.logoAlt || logo.organizationName,
        websiteUrl: logo.websiteUrl,
        monochrome: logo.monochrome,
        displayColor: logo.displayColor,
        displayOpacity: logo.displayOpacity,
        displayScale: logo.displayScale,
      }))} />
      <InTheirWords googleReviewSummary={{ average: googleReviewAggregate._avg.starRating ?? 0, total: googleReviewAggregate._count._all }} googleReviews={googleReviews.map((item) => ({ id: item.id, agentName: item.reviewerName, testimonial: item.reviewText!, rating: item.starRating, sourceUrl: process.env.GOOGLE_BUSINESS_REVIEWS_URL || null, reviewedAt: item.reviewCreatedAt?.toISOString() ?? null }))} testimonials={testimonials.map((item) => ({
        id: item.id,
        quote: item.testimonial,
        name: item.agentName,
        jobTitle: item.jobTitle,
        brokerage: item.brokerage,
        image: item.photoUrl,
        imageAlt: item.photoAlt || item.agentName,
        focalX: item.focalX,
        focalY: item.focalY,
        rating: item.rating,
        sourceUrl: item.sourceUrl,
      }))} />
      <PrimaryConversion cta={homepageCta ?? defaultHomeCta} imageUrl={settings.primaryConversionImageUrl} imageAlt={settings.primaryConversionImageAlt} imageCaption={settings.conversionImageCaption} />
      <Footer />
    </main>
  );
}
