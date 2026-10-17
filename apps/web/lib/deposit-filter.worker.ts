import { DepositFilterIndex } from "./deposit-filter-index";
import type { DepositFacetCatalog, FacetSelection } from "./deposit-facets";
import type { DepositResultView } from "./deposit-result-view";
let index: DepositFilterIndex | null = null;
const scope = self as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (value: unknown) => void;
};
scope.onmessage = (
  event: MessageEvent<{
    catalog?: DepositFacetCatalog;
    selection: FacetSelection;
    requestId: number;
    resultView: DepositResultView;
  }>
) => {
  const { catalog, selection, requestId, resultView } = event.data;
  if (catalog) index = new DepositFilterIndex(catalog, resultView);
  if (index) scope.postMessage({ requestId, result: index.insights(selection) });
};
