import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import PortfolioAnalytics from "@/app/components/PortfolioAnalytics";
import {
  CompactFilterLink,
  compactFilterGroupClass,
  compactFilterItemClass,
  compactFilterLeadClass,
  compactFilterSectionClass,
} from "@/app/components/CompactFilter";

import Footer from "@/app/components/Footer";
import ManagedCtaSection from "@/app/components/ManagedCtaSection";
import Navbar from "@/app/components/Navbar";
import { tryResolveExternalMedia } from "@/lib/external-media";
import { getServiceMediaCategories } from "@/lib/portfolio-services";
import { isActivelyFeatured } from "@/lib/featured-project";
import { prisma } from "@/lib/prisma";
import { getPublicWorkspaceId } from "@/lib/public-workspace";
import { getPublicAssetUrl } from "@/lib/r2-upload";
import { defaultPageCtas } from "@/lib/ctas";
import { buildPageMetadata } from "@/lib/seo";
import { getSiteSettings } from "@/lib/site-settings";
import { mediaIntentAnchor } from "@/lib/portfolio-discovery-core";
import { getFeaturedProjectOrder, getPortfolioDiscoverySettings } from "@/lib/portfolio-discovery-settings";

import PortfolioFilmLibrary from "./PortfolioFilmLibrary";
import type { FeaturedProjectCard } from "./FeaturedProjectCarousel";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> { const settings = await getSiteSettings(); return buildPageMetadata({ title: "Portfolio | Helios Real Estate Media", description: "Explore photography, cinematic films, aerial media, agent branding, and social content created by Helios Real Estate Media.", path: "/portfolio", settings }); }

type PortfolioPageProps = {
  searchParams: Promise<{
    service?: string | string[];
    page?: string | string[];
  }>;
};

function getServiceParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function PortfolioPage({
  searchParams,
}: PortfolioPageProps) {
  const { service: requestedService, page: requestedPage } = await searchParams;
  const serviceSlug = getServiceParam(requestedService);
  const pageNumber = Math.max(1, Number.parseInt(getServiceParam(requestedPage), 10) || 1);

  const workspaceId = await getPublicWorkspaceId();
  const [portfolioSettings, configuredFeaturedOrder] = await Promise.all([getPortfolioDiscoverySettings(workspaceId), getFeaturedProjectOrder(workspaceId)]);
  const services = await prisma.service.findMany({
    where: {
      workspaceId,
      active: true,
      archivedAt: null,
      media: {
        some: {
          visibility: "VISIBLE",
          project: { status: "PUBLISHED" },
        },
      },
    },
    orderBy: [
      {
        displayOrder: "asc",
      },
      {
        name: "asc",
      },
    ],
    select: {
      id: true,
      name: true,
      slug: true,
    },
  });
  const selectedService = services.find(
    (service) => service.slug === serviceSlug,
  );
  const selectedMediaCategories = getServiceMediaCategories(selectedService);
  const showFilmLibrary = selectedMediaCategories.includes("CINEMATIC_FILM");
  const showSocialComparison = selectedMediaCategories.some((category) => ["VERTICAL_REEL", "SOCIAL_CONTENT"].includes(category));
  const showPhotoComparison = selectedMediaCategories.includes("PHOTOGRAPHY");

  const [projects, filmMedia] = await Promise.all([
    prisma.project.findMany({
      where: {
        workspaceId,
        status: "PUBLISHED",
        ...(selectedService
          ? {
              services: {
                some: {
                  serviceId: selectedService.id,
                  service: { active: true, archivedAt: null },
                },
              },
              media: {
                some: {
                  serviceId: selectedService.id,
                  visibility: "VISIBLE" as const,
                },
              },
            }
          : {}),
      },
      orderBy: [
        {
          featured: "desc",
        },
        {
          displayOrder: "asc",
        },
        {
          publishedAt: "desc",
        },
      ],
      select: {
        id: true,
        title: true,
        slug: true,
        shortDescription: true,
        city: true,
        state: true,
        locationLabel: true,
        propertyType: true,
        featured: true,
        featuredExpiresAt: true,
        thumbnailMedia: {
          select: {
            storageKey: true,
            originalFilename: true,
            altText: true,
          },
        },
        heroMedia: {
          select: {
            storageKey: true,
            originalFilename: true,
            altText: true,
          },
        },
        collectionHeroes: {
          where: {
            media: {
              visibility: "VISIBLE",
              storageKey: { not: null },
              sourceType: "UPLOADED_IMAGE",
            },
          },
          select: {
            mediaCategory: true,
            media: {
              select: {
                storageKey: true,
                originalFilename: true,
                altText: true,
              },
            },
          },
        },
        details: {
          select: {
            propertyWebsiteUrl: true,
          },
        },
        media: {
          where: {
            visibility: "VISIBLE",
          },
          orderBy: [
            { displayOrder: "asc" },
            { createdAt: "asc" },
          ],
          select: {
            externalUrl: true,
            sourceType: true,
            mediaCategory: true,
            originalFilename: true,
            altText: true,
            aspectRatio: true,
            width: true,
            height: true,
          },
        },
        services: {
          orderBy: {
            service: {
              displayOrder: "asc",
            },
          },
          select: {
            service: {
              select: {
                id: true,
                name: true,
                slug: true,
                active: true,
              },
            },
          },
        },
      },
    }),
    showFilmLibrary
      ? prisma.media.findMany({
          where: {
            project: { workspaceId, status: "PUBLISHED" },
            visibility: "VISIBLE",
            sourceType: { in: ["VIDEO_EMBED", "UPLOADED_VIDEO"] },
            mediaCategory: "CINEMATIC_FILM",
            externalUrl: {
              not: null,
            },
          },
          orderBy: [
            { project: { featured: "desc" } },
            { project: { displayOrder: "asc" } },
            { displayOrder: "asc" },
            { createdAt: "desc" },
          ],
          select: {
            id: true,
            originalFilename: true,
            externalUrl: true,
            project: {
              select: {
                title: true,
                slug: true,
                locationLabel: true,
                city: true,
                state: true,
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);
  const films = filmMedia.flatMap((media) =>
    media.externalUrl
      ? [
          {
            id: media.id,
            title: media.originalFilename || media.project.title,
            externalUrl: media.externalUrl,
            project: {
              title: media.project.title,
              slug: media.project.slug,
              location:
                media.project.locationLabel ||
                [media.project.city, media.project.state]
                  .filter(Boolean)
                  .join(", ") ||
                null,
            },
          },
        ]
      : [],
  );
  const sortedProjects = [...projects].sort((a, b) => {
    const featuredDifference = Number(isActivelyFeatured(b)) - Number(isActivelyFeatured(a));
    if (featuredDifference) return featuredDifference;
    if (isActivelyFeatured(a) && isActivelyFeatured(b)) {
      const aOrder = configuredFeaturedOrder.indexOf(a.id);
      const bOrder = configuredFeaturedOrder.indexOf(b.id);
      if (aOrder >= 0 || bOrder >= 0) return (aOrder < 0 ? Number.MAX_SAFE_INTEGER : aOrder) - (bOrder < 0 ? Number.MAX_SAFE_INTEGER : bOrder);
    }
    return 0;
  });
  const featuredProjects = sortedProjects.filter((project) => isActivelyFeatured(project)).slice(0, 6);
  const pageSize = 18;
  const totalPages = Math.max(1, Math.ceil(sortedProjects.length / pageSize));
  const currentPage = Math.min(pageNumber, totalPages);
  const displayedProjects = sortedProjects.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageProjects = displayedProjects;
  const carouselProjects: FeaturedProjectCard[] = featuredProjects.map((project) => {
    const badges = project.services
      .filter(({ service }) => service.active)
      .map(({ service: { id, name } }) => ({ id, name }));
    const firstVideo =
      project.media.find(
        (media) =>
          ["VIDEO_EMBED", "UPLOADED_VIDEO"].includes(media.sourceType) &&
          media.externalUrl &&
          selectedMediaCategories.includes(media.mediaCategory),
      ) ||
      project.media.find(
        (media) =>
          ["VIDEO_EMBED", "UPLOADED_VIDEO"].includes(media.sourceType) &&
          media.externalUrl,
      );
    const videoMedia = tryResolveExternalMedia(firstVideo?.externalUrl);
    const collectionHero = project.collectionHeroes.find((hero) => selectedMediaCategories.includes(hero.mediaCategory))?.media;
    const image = selectedService && collectionHero?.storageKey
      ? collectionHero
      : project.thumbnailMedia?.storageKey
        ? project.thumbnailMedia
        : project.heroMedia;
    const imageStorageKey = image?.storageKey;
    return {
      id: project.id,
      title: project.title,
      slug: project.slug,
      href: selectedService ? `/portfolio/${project.slug}?from=${encodeURIComponent(selectedService.slug)}#${mediaIntentAnchor(selectedService.slug)}` : `/portfolio/${project.slug}`,
      location: project.locationLabel || [project.city, project.state].filter(Boolean).join(", ") || project.propertyType || "Helios project",
      imageUrl: imageStorageKey ? getPublicAssetUrl(imageStorageKey) : videoMedia?.thumbnailUrl || "",
      imageAlt: image?.altText || image?.originalFilename || firstVideo?.altText || firstVideo?.originalFilename || project.title,
      badges,
    };
  });
  const lead = currentPage === 1 && !selectedService ? carouselProjects.find((project) => project.imageUrl) : null;
  const collectionAnchor = selectedService?.slug || "selected-work";
  const pageHref = (page: number) => `/portfolio?${new URLSearchParams({ ...(selectedService ? { service: selectedService.slug } : {}), ...(page > 1 ? { page: String(page) } : {}) }).toString()}#${collectionAnchor}`;

  return (
    <main className="min-h-screen bg-[var(--background)] text-white">
      <Navbar variant="solid" />
      <PortfolioAnalytics page="portfolio"/>

      {lead ? (
        <section className="relative isolate overflow-hidden">
          <Image src={lead.imageUrl} alt={lead.imageAlt} fill preload sizes="100vw" className="-z-20 object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/15 to-transparent" />
          <div className="container-shell flex min-h-[64svh] flex-col items-start justify-end pb-12 pt-28">
            <h1 className="eyebrow text-white/85">The Helios portfolio</h1>
            <Link href={lead.href} className="mt-4 font-display text-[clamp(3rem,7vw,7rem)] leading-none text-white">{lead.title}</Link>
            <Link href={lead.href} className="mt-5 inline-flex min-h-11 items-center border-b border-white/50 text-sm">Explore project →</Link>
          </div>
        </section>
      ) : (
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_78%_20%,rgba(217,107,43,0.14),transparent_34%)]" />
        <div className="hero-grain pointer-events-none absolute inset-0 opacity-[0.025] mix-blend-soft-light" />

        <div className="container-shell relative py-20 sm:py-28 lg:py-32">
          <p className="eyebrow text-[var(--helios-orange)]">
            The Helios portfolio
          </p>

          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-end">
            <h1 className="max-w-4xl font-display text-[clamp(3.3rem,8vw,7.5rem)] font-light leading-[0.86] tracking-[-0.055em] text-white">
              Work designed to move people.
            </h1>

            <p className="max-w-xl text-sm leading-7 text-white/42 sm:text-base">
              Explore property stories, agent brands, and marketing experiences
              built with intention across Northern Colorado.
            </p>
          </div>
        </div>
      </section>
      )}

      {(portfolioSettings.photoEnabled || portfolioSettings.filmEnabled) ? <section className="container-shell border-b border-white/[0.08] py-8 sm:py-10"><p className="eyebrow text-[var(--helios-orange)]">Quick Browse</p><div className="mt-5 flex flex-wrap gap-x-8 gap-y-4">{portfolioSettings.photoEnabled ? <Link href="/portfolio/gallery" data-analytics-event="CTA_CLICK" data-analytics-channel="gallery" data-analytics-label={portfolioSettings.photoButtonLabel} className="inline-flex min-h-11 items-center border-b border-white/20 text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-white/65 transition hover:border-[var(--helios-orange)] hover:text-white">{portfolioSettings.photoButtonLabel} →</Link> : null}{portfolioSettings.filmEnabled ? <Link href="/portfolio/films" data-analytics-event="CTA_CLICK" data-analytics-channel="video" data-analytics-label={portfolioSettings.filmButtonLabel} className="inline-flex min-h-11 items-center border-b border-white/20 text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-white/65 transition hover:border-[var(--helios-orange)] hover:text-white">{portfolioSettings.filmButtonLabel} →</Link> : null}</div></section> : null}

      <section id="portfolio-filters" className="container-shell scroll-mt-24 pb-5 pt-8 sm:pb-6 sm:pt-10">
        <div className={compactFilterSectionClass}>
          <p className="eyebrow text-left text-[var(--helios-orange)]">
            Explore by media type
          </p>

          <div
            className={compactFilterGroupClass}
            aria-label="Filter portfolio"
          >
            <CompactFilterLink
              href="/portfolio#selected-work"
              active={!selectedService}
              analyticsLabel="all-work"
              className={compactFilterLeadClass}
            >
              All work
            </CompactFilterLink>

            {services.map((service) => (
              <CompactFilterLink
                key={service.id}
                href={`/portfolio?service=${service.slug}#${service.slug}`}
                active={selectedService?.id === service.id}
                analyticsLabel={service.slug}
                className={compactFilterItemClass}
              >
                {service.name}
              </CompactFilterLink>
            ))}
          </div>
        </div>
      </section>

      <section id={collectionAnchor} className="container-shell scroll-mt-28 pb-24 sm:pb-32">
        <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-white/30">
              {selectedService ? "Filtered collection" : "Curated collections"}
            </p>

            <h2 className="mt-2 font-display text-3xl font-light text-white sm:text-4xl">
              {selectedService?.name || "Selected work"}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4"><p className="text-xs text-white/30">{projects.length} {projects.length === 1 ? "project" : "projects"}</p>{showPhotoComparison && <Link href="/photo-finishes#compare" className="text-[.58rem] font-semibold uppercase tracking-[.15em] text-[var(--helios-orange)] hover:text-white">Compare Photo Finishes</Link>}{showFilmLibrary && <Link href="/films#cinematic-films" className="text-[.58rem] font-semibold uppercase tracking-[.15em] text-[var(--helios-orange)] hover:text-white">Compare Film Options</Link>}{showSocialComparison && <Link href="/films#social-reels" className="text-[.58rem] font-semibold uppercase tracking-[.15em] text-[var(--helios-orange)] hover:text-white">Compare Social Reels</Link>}</div>
        </div>



        {pageProjects.length > 0 ? (
          <div className={`${currentPage === 1 && carouselProjects.length > 0 ? "mt-6" : "mt-8"} grid items-start gap-6 md:grid-cols-2 ${
            selectedMediaCategories.some((category) =>
              ["VERTICAL_REEL", "AGENT_BRANDING"].includes(category),
            )
              ? "xl:grid-cols-4"
              : "xl:grid-cols-3"
          }`}>
            {pageProjects.map((project) => {
              const badgeServices = project.services
                .filter(({ service }) => service.active)
                .map(({ service }) => service);
              const firstVideo =
                project.media.find(
                  (media) =>
                    ["VIDEO_EMBED", "UPLOADED_VIDEO"].includes(
                      media.sourceType,
                    ) &&
                    media.externalUrl &&
                    selectedMediaCategories.includes(media.mediaCategory),
                ) ||
                project.media.find(
                  (media) =>
                    ["VIDEO_EMBED", "UPLOADED_VIDEO"].includes(
                      media.sourceType,
                    ) && media.externalUrl,
                );
              const videoMedia = tryResolveExternalMedia(
                firstVideo?.externalUrl,
              );
              const collectionHero = project.collectionHeroes.find((hero) =>
                selectedMediaCategories.includes(hero.mediaCategory),
              )?.media;
              const image = selectedService && collectionHero?.storageKey
                ? collectionHero
                : project.thumbnailMedia?.storageKey
                  ? project.thumbnailMedia
                  : project.heroMedia;
              const imageStorageKey = image?.storageKey;
              const imageUrl = imageStorageKey
                ? getPublicAssetUrl(imageStorageKey)
                : videoMedia?.thumbnailUrl || "";
              const location =
                project.locationLabel ||
                [project.city, project.state].filter(Boolean).join(", ");
              const videoAspectRatio =
                firstVideo?.aspectRatio ||
                (firstVideo?.width && firstVideo?.height
                  ? firstVideo.width / firstVideo.height
                  : null);
              const isPortraitVideo =
                !imageStorageKey &&
                Boolean(videoMedia) &&
                (videoAspectRatio
                  ? videoAspectRatio < 1
                  : firstVideo?.mediaCategory === "VERTICAL_REEL");
              const imageAlt =
                image?.altText ||
                image?.originalFilename ||
                firstVideo?.altText ||
                firstVideo?.originalFilename ||
                project.title;

              return (
                <article
                  key={project.id}
                  className={`group relative overflow-hidden border border-white/[0.08] bg-black ${
                    !isPortraitVideo &&
                    selectedMediaCategories.some((category) =>
                      ["VERTICAL_REEL", "AGENT_BRANDING"].includes(category),
                    )
                      ? "xl:col-span-2"
                      : ""
                  }`}
                >
                  <Link
                    href={selectedService ? `/portfolio/${project.slug}?from=${encodeURIComponent(selectedService.slug)}#${mediaIntentAnchor(selectedService.slug)}` : `/portfolio/${project.slug}`}
                    data-analytics-event="PORTFOLIO_CARD_CLICK"
                    data-analytics-project={project.id}
                    data-analytics-channel="portfolio"
                    data-analytics-label={selectedService?.name || project.title}
                    aria-label={`View ${project.title}`}
                    className="absolute inset-0 z-20"
                  />

                  <div
                    className={`relative overflow-hidden bg-white/[0.03] ${
                      isPortraitVideo ? "aspect-[9/16]" : "aspect-[4/3]"
                    }`}
                  >
                    {imageUrl ? (
                      <Image
                        src={imageUrl}
                        alt={imageAlt}
                        fill
                        sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                        className="object-cover transition duration-1000 ease-[var(--ease-luxury)] group-hover:scale-[1.045]"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_25%,rgba(217,107,43,0.18),transparent_34%),#111]" />
                    )}

                    <div
                      className={`absolute inset-0 ${
                        isPortraitVideo
                          ? "bg-gradient-to-t from-black/55 via-transparent to-black/15"
                          : "bg-gradient-to-t from-black via-black/10 to-transparent opacity-90"
                      }`}
                    />

                    {!imageStorageKey && videoMedia && (
                      <span className="absolute right-5 top-5 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/80 backdrop-blur-md">
                        <svg viewBox="0 0 24 24" fill="none" className="ml-0.5 h-4 w-4" aria-hidden="true">
                          <path d="m9 7 8 5-8 5V7Z" fill="currentColor" />
                        </svg>
                      </span>
                    )}

                    {!isPortraitVideo ? (
                    <div className="absolute inset-x-0 bottom-0 p-6 sm:p-7">
                      <p className="text-[0.55rem] font-semibold uppercase tracking-[0.18em] text-white/50">
                        {location || project.propertyType || "Helios project"}
                      </p>

                      <h3 className="mt-3 font-display text-3xl font-light leading-none tracking-[-0.035em] text-white sm:text-4xl">
                        {project.title}
                      </h3>

                      <div className="mt-5 flex flex-wrap gap-2">
                        {badgeServices.map((service) => (
                          <span
                            key={service.id}
                            className="rounded-full border border-white/15 bg-black/25 px-3 py-1.5 text-[0.5rem] font-semibold uppercase tracking-[0.13em] text-white/65 backdrop-blur-md"
                          >
                            {service.name}
                          </span>
                        ))}
                      </div>
                    </div>
                    ) : null}
                  </div>
                  {isPortraitVideo ? (
                    <div className="border-t border-white/[0.08] px-5 py-5">
                      <p className="text-[0.52rem] font-semibold uppercase tracking-[0.18em] text-white/38">
                        {location || project.propertyType || "Helios project"}
                      </p>
                      <h3 className="mt-2 font-display text-2xl font-light leading-tight tracking-[-0.025em] text-white">
                        {project.title}
                      </h3>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {badgeServices.map((service) => (
                          <span
                            key={service.id}
                            className="rounded-full border border-white/12 px-3 py-1.5 text-[0.48rem] font-semibold uppercase tracking-[0.12em] text-white/48"
                          >
                            {service.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : currentPage === 1 && carouselProjects.length > 0 ? null : (
          <div className="mt-8 border border-white/[0.08] bg-white/[0.02] px-6 py-20 text-center">
            <h3 className="font-display text-3xl font-light text-white">
              This collection is being curated.
            </h3>

            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-white/35">
              Published projects assigned to this service will appear here
              automatically.
            </p>

            {selectedService && (
              <Link
                href="/portfolio#portfolio-filters"
                className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full border border-white/15 px-6 text-[0.58rem] font-semibold uppercase tracking-[0.15em] text-white/60 transition hover:border-white/30 hover:text-white"
              >
                View all work
              </Link>
            )}
          </div>
        )}
        {totalPages > 1 && <nav aria-label="Portfolio pages" className="mt-14 flex flex-wrap items-center justify-center gap-2">
          {currentPage > 1 && <Link href={pageHref(currentPage - 1)} className="rounded-full border border-white/12 px-5 py-3 text-[0.58rem] font-semibold uppercase tracking-[0.15em] text-white/55 hover:border-white/30 hover:text-white">Previous</Link>}
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => <Link key={page} href={pageHref(page)} aria-current={page === currentPage ? "page" : undefined} className={`flex h-11 w-11 items-center justify-center rounded-full border text-xs transition ${page === currentPage ? "border-[var(--helios-orange)] bg-[var(--helios-orange)] text-black" : "border-white/12 text-white/45 hover:border-white/30 hover:text-white"}`}>{page}</Link>)}
          {currentPage < totalPages && <Link href={pageHref(currentPage + 1)} className="rounded-full border border-white/12 px-5 py-3 text-[0.58rem] font-semibold uppercase tracking-[0.15em] text-white/55 hover:border-white/30 hover:text-white">Next</Link>}
        </nav>}
      </section>

      {showFilmLibrary && <PortfolioFilmLibrary films={films} />}

      <ManagedCtaSection slot="PORTFOLIO_FOOTER" fallback={defaultPageCtas.PORTFOLIO_FOOTER} />
      <Footer />
    </main>
  );
}
