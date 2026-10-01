import { describe, expect, it } from "vitest";
import { ProductDraftQueue, type DraftWrite } from "./product-draft-queue";
import { initialProductEditorValues } from "./product-editor-values";
import type { CrmProductDraft } from "@bank-scanner/contracts/product-editor";
const empty = initialProductEditorValues();
const saved = (input: DraftWrite, revision: string): CrmProductDraft => ({
  publicId: "draft",
  productPublicId: null,
  revision,
  status: "draft",
  values: input.values,
  updatedAt: "2026-09-27T00:00:00Z"
});
describe("draft write queue", () => {
  it("serializes rapid edits using the latest returned revision and retains the last edit", async () => {
    const writes: DraftWrite[] = [];
    const releases: (() => void)[] = [];
    const queue = new ProductDraftQueue(
      null,
      null,
      async (input) => {
        writes.push(input);
        await new Promise<void>((resolve) => releases.push(resolve));
        return saved(input, String(writes.length));
      },
      () => {},
      () => String(writes.length)
    );
    queue.enqueue({ ...empty, name: "a" });
    await Promise.resolve();
    queue.enqueue({ ...empty, name: "ab" });
    queue.enqueue({ ...empty, name: "abc" });
    expect(writes).toHaveLength(1);
    releases.shift()!();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writes).toHaveLength(2);
    expect(writes[1]?.values.name).toBe("abc");
    expect(writes[1]?.revision).toBe("1");
    releases.shift()!();
    await queue.flush();
    expect(queue.saved?.values.name).toBe("abc");
    expect(queue.dirty).toBe(false);
  });
  it("retries an ambiguous failure with the same mutation ID before saving newer edits", async () => {
    const writes: DraftWrite[] = [];
    let fail = true;
    let id = 0;
    const queue = new ProductDraftQueue(
      null,
      null,
      async (input) => {
        writes.push(input);
        if (fail) {
          fail = false;
          throw new Error("offline");
        }
        return saved(input, String(writes.length));
      },
      () => {},
      () => String(++id)
    );
    queue.enqueue({ ...empty, name: "first" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queue.error).toBe("offline");
    queue.enqueue({ ...empty, name: "last" });
    expect(writes).toHaveLength(1);
    await queue.flush();
    expect(writes[1]).toEqual(writes[0]);
    expect(writes[2]?.values.name).toBe("last");
    expect(writes[2]?.revision).toBe("2");
    expect(queue.dirty).toBe(false);
  });
  it("keeps the new product link on edits after first publication", async () => {
    const writes: DraftWrite[] = [];
    const queue = new ProductDraftQueue(
      null,
      null,
      async (input) => {
        writes.push(input);
        return { ...saved(input, "3"), productPublicId: "published-product" };
      },
      () => {}
    );
    queue.saved = {
      ...saved({ values: empty, revision: "1", mutationId: "a", productPublicId: null }, "2"),
      productPublicId: "published-product",
      publishedRevision: "2"
    };
    queue.enqueue({ ...empty, name: "Edited after publication" });
    await queue.flush();
    expect(writes[0]?.productPublicId).toBe("published-product");
    expect(writes[0]?.revision).toBe("2");
  });
});
