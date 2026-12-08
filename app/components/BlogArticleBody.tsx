import Link from "next/link";

const journalDestinations = new Map<string, { href: string; label: string }>([
  ["/services/real-estate-photography", { href: "/services/photography", label: "Explore photography services" }],
  ["/portfolio/cinematic-listings", { href: "/films", label: "Explore cinematic films" }],
  ["/portfolio/narrative-films", { href: "/films", label: "Explore cinematic films" }],
]);

function inline(value: string) {
  const parts = value.split(/(\[[^\]]+\]\(https?:\/\/[^)]+\)|\[[^\]]+\]\(\/[^)]+\)|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) {
      const [, label, href] = link;
      const path = href.replace(/^https?:\/\/(?:www\.)?heliosrealestatemedia\.com(?=\/)/i, "");
      const destination = journalDestinations.get(path);
      const linkLabel = destination && (label === path || label === href) ? destination.label : label;
      return <Link key={index} href={destination?.href ?? href} className="text-[var(--helios-orange)] underline decoration-white/15 underline-offset-4">{linkLabel}</Link>;
    }
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index} className="font-semibold text-white/80">{part.slice(2,-2)}</strong>;
    return part;
  });
}

export default function BlogArticleBody({ content }: { content: string }) {
  return <div className="blog-article-body">{content.split(/\n+/).map((line,index)=>{
    const value=line.trim();if(!value)return null;
    if(value.startsWith("### "))return <h3 key={index}>{inline(value.slice(4))}</h3>;
    if(value.startsWith("## "))return <h2 key={index}>{inline(value.slice(3))}</h2>;
    if(value.startsWith("# "))return <h2 key={index}>{inline(value.slice(2))}</h2>;
    if(/^[-*] /.test(value))return <p key={index} className="blog-list-item">• {inline(value.slice(2))}</p>;
    return <p key={index}>{inline(value)}</p>;
  })}</div>;
}
