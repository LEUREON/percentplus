import Link from "next/link";

export interface BreadcrumbItem {
  href?: string;
  label: string;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  siteUrl?: string;
  className?: string;
}

export function Breadcrumbs({ items, siteUrl = "https://procentplus.ru", className = "" }: BreadcrumbsProps) {
  const normalizedSiteUrl = siteUrl.replace(/\/$/, "");

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => {
      const fullUrl = item.href
        ? (item.href.startsWith("http") ? item.href : `${normalizedSiteUrl}${item.href === "/" ? "" : item.href}`)
        : undefined;

      return {
        "@type": "ListItem",
        position: index + 1,
        name: item.label,
        ...(fullUrl ? { item: fullUrl } : {})
      };
    })
  };

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c")
        }}
        type="application/ld+json"
      />
      <nav aria-label="Хлебные крошки" className={`site-breadcrumbs ${className}`.trim()}>
        <div className="site-breadcrumbs__inner">
          <ol className="site-breadcrumbs__list" itemScope itemType="https://schema.org/BreadcrumbList">
            {items.map((item, index) => {
              const isLast = index === items.length - 1;
              const fullUrl = item.href
                ? (item.href.startsWith("http") ? item.href : `${normalizedSiteUrl}${item.href === "/" ? "" : item.href}`)
                : undefined;

              return (
                <li
                  className="site-breadcrumbs__item"
                  itemProp="itemListElement"
                  itemScope
                  itemType="https://schema.org/ListItem"
                  key={item.href ?? item.label}
                >
                  {item.href && !isLast ? (
                    <Link className="site-breadcrumbs__link" href={item.href} itemProp="item">
                      <span itemProp="name">{item.label}</span>
                    </Link>
                  ) : (
                    <span className="site-breadcrumbs__current" aria-current="page" itemProp="name">
                      {item.label}
                    </span>
                  )}
                  {fullUrl && !isLast ? (
                    <meta content={fullUrl} itemProp="item" />
                  ) : null}
                  <meta content={String(index + 1)} itemProp="position" />
                  {!isLast && (
                    <span aria-hidden="true" className="site-breadcrumbs__separator">
                      /
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </nav>
    </>
  );
}
