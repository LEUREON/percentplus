import Link from "next/link";

export function PaginationControls({
  currentPage,
  params,
  totalPages
}: {
  currentPage: number;
  params: Record<string, string | string[] | undefined>;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;

  return (
    <nav aria-label="Страницы каталога" className="catalog-pagination-numbers">
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
        const query = new URLSearchParams();
        for (const [key, rawValue] of Object.entries(params)) {
          if (key === "cursor" || key === "p") continue;
          for (const value of Array.isArray(rawValue) ? rawValue : [rawValue]) {
            if (value !== undefined) query.append(key, value);
          }
        }
        if (page > 1) {
          query.set("p", page.toString());
        }

        const isCurrent = page === currentPage;
        const href = `?${query.toString()}#catalog`;

        return (
          <Link
            aria-current={isCurrent ? "page" : undefined}
            className="catalog-pagination-number"
            data-current={isCurrent}
            key={page}
            href={href}
          >
            {page}
          </Link>
        );
      })}
    </nav>
  );
}
