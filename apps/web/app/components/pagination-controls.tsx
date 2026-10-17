import { DepositCatalogLink as Link } from "./deposit-catalog-link";
import { paginationWindow } from "../../lib/deposit-product-groups";
import { DEPOSIT_MODAL_PARAMETERS } from "../../lib/deposit-filter-navigation";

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
      {paginationWindow(currentPage, totalPages).map((page, index) => {
        if (page === "gap")
          return (
            <span className="catalog-pagination-gap" key={`gap-${index}`}>
              …
            </span>
          );
        const query = new URLSearchParams();
        for (const [key, rawValue] of Object.entries(params)) {
          if (DEPOSIT_MODAL_PARAMETERS.includes(key)) continue;
          for (const value of Array.isArray(rawValue) ? rawValue : [rawValue]) {
            if (value !== undefined) query.append(key, value);
          }
        }
        const baseQuery = query.toString();
        query.delete("cursor");
        query.delete("p");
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
            baseQuery={baseQuery}
            replaceKeys={["p", "cursor"]}
          >
            {page}
          </Link>
        );
      })}
    </nav>
  );
}
