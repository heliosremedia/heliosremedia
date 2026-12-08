import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import HeliosStandard from "./components/HeliosStandard";
import WorkCard from "./components/work/WorkCard";
import WorkShowcase from "./components/work/WorkShowcase";
import OurApproach from "./components/OurApproach";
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

function portfolioCollectionHref(destination: string | null, serviceSlug: string) {
  const fallback = `/portfolio?service=${serviceSlug}`;
  const href = destination || fallback;

  if (href.startsWith("/portfolio?") && !href.includes("#")) {
    return `${href}#${serviceSlug}`;
  }

  return href;
}
import { getHomepageCardVideo } from "@/lib/homepage-work-cards";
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
  const [testimonials, googleReviews, googleReviewAggregate, trustedLogos, homepageProjects, homepageWorkCards, homepageCta] = await Promise.all([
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
      where: { active: true, project: { status: "PUBLISHED", archivedAt: null, workspaceId: publicWorkspaceId } },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      take: 1,
      select: { titleOverride: true, project: { select: { title: true, slug: true, heroMedia: { select: { storageKey: true, altText: true } } } } },
    }),
    prisma.homepageWorkCard.findMany({
      where: { active: true, service: { active: true } },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      take: 5,
      select: {
        titleOverride: true, destinationOverride: true, imageUrl: true, imageAlt: true,
        mediaMode: true, videoUrl: true,
        service: { select: { name: true, slug: true } },
        featuredMedia: { select: { sourceType: true, provider: true, storageKey: true, externalUrl: true, externalId: true, project: { select: { status: true } } } },
      },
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
      size: "hero" as const,
    }))[0] ?? null;
  const configuredWorkItems = homepageWorkCards
    .filter((card) => !card.featuredMedia || card.featuredMedia.project.status === "PUBLISHED")
    .map((card, index) => {
      const video = getHomepageCardVideo(card);
      return {
        title: card.titleOverride || card.service.name,
        href: portfolioCollectionHref(card.destinationOverride, card.service.slug),
        image: card.imageUrl || video.thumbnailUrl || "/work/cards/cinematicfilms-workcard.jpg",
        imageAlt: card.imageAlt || `${card.service.name} by Helios Real Estate Media`,
        size: index === 0 ? ("hero" as const) : ("supporting" as const),
        videoSrc: video.videoSrc,
        embedSrc: video.embedSrc,
      };
    });

  return (
    <main>
      <Navbar />
      <Hero settings={settings} scrollHref={featuredProject ? "#signature-project" : "#work"} />
      {featuredProject && (
        <section id="signature-project" className="container-shell py-16 md:py-24">
          <h2 className="eyebrow mb-5 text-[var(--helios-orange)]">{settings.featuredProjectEyebrow || "Featured Project"}</h2>
          <WorkCard {...featuredProject} className="h-[clamp(24rem,56vw,42rem)] rounded-[4px]" />
        </section>
      )}
      <WorkShowcase
        settings={settings}
        items={configuredWorkItems.length > 0 ? configuredWorkItems : undefined}
        featuredFilm={{ enabled: configuredWorkItems.length === 0 && settings.featuredFilmEnabled, videoSrc: settings.featuredFilmVideoUrl, poster: settings.featuredFilmPosterUrl, href: settings.featuredFilmDestination }}
      />
      <HeliosStandard
        imageUrl={settings.heliosStandardImageUrl}
        imageAlt={settings.heliosStandardImageAlt}
        eyebrow={settings.standardEyebrow}
        headingLineOne={settings.standardHeadingLineOne}
        headingLineTwo={settings.standardHeadingLineTwo}
        heading={settings.standardHeading}
        accent={settings.standardHeadingAccent}
        body={settings.standardBody}
        principles={settings.standardPrinciples}
      />
      <OurApproach settings={settings} />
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
