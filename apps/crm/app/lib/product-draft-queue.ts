import type { CrmProductDraft, ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { safeRandomUUID } from "./safe-uuid";
export interface DraftWrite {
  values: ProductEditorValues;
  revision: string | null;
  mutationId: string;
  productPublicId: string | null;
}
// One request at a time. A failed request retains its idempotency key for retry.
export class ProductDraftQueue {
  saved: CrmProductDraft | null;
  error: string | null = null;
  private pending: ProductEditorValues | null = null;
  private failed: DraftWrite | null = null;
  private running: Promise<void> | null = null;
  constructor(
    saved: CrmProductDraft | null,
    private origin: string | null,
    private write: (input: DraftWrite) => Promise<CrmProductDraft>,
    private changed: () => void,
    private uuid: () => string = () => safeRandomUUID()
  ) {
    this.saved = saved;
  }
  get busy() {
    return this.running !== null;
  }
  get dirty() {
    return this.pending !== null || this.failed !== null || this.busy;
  }
  enqueue(values: ProductEditorValues) {
    this.pending = values;
    if (!this.error) void this.start().catch(() => {});
    this.changed();
  }
  async flush() {
    this.error = null;
    await this.start();
    if (this.pending || this.failed) await this.flush();
    return this.saved;
  }
  private start(): Promise<void> {
    if (this.running) return this.running;
    // Defer until running is assigned, including synchronously resolved test requests.
    const run = Promise.resolve()
      .then(async () => {
        while (this.failed || this.pending) {
          const input = this.failed ?? {
            values: this.pending!,
            revision: this.saved?.revision ?? null,
            productPublicId: this.saved?.productPublicId ?? this.origin,
            mutationId: this.uuid()
          };
          if (!this.failed) this.pending = null;
          this.failed = input;
          try {
            this.saved = await this.write(input);
            this.failed = null;
            this.error = null;
            this.changed();
          } catch (error) {
            this.error = error instanceof Error ? error.message : "Не удалось сохранить черновик.";
            throw error;
          }
        }
      })
      .finally(() => {
        this.running = null;
        this.changed();
      });
    this.running = run;
    return run;
  }
}
