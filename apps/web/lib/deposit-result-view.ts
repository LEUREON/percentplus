export type DepositResultView = "rates" | "products";

export function depositResultView(value?: string): DepositResultView {
  return value === "products" ? "products" : "rates";
}

export function depositResultCountLabel(count: number, view: DepositResultView): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  const form =
    mod100 >= 11 && mod100 <= 14 ? 2 : mod10 === 1 ? 0 : mod10 >= 2 && mod10 <= 4 ? 1 : 2;
  return (
    view === "rates"
      ? ["предложение", "предложения", "предложений"]
      : ["продукт", "продукта", "продуктов"]
  )[form]!;
}
