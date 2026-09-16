import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# 1. Add isEditing and handle methods
state_vars_old = """  const [slugTouched, setSlugTouched] = useState(context.product !== null);
  const [pending, setPending] = useState(false);
  const [publicationPending, setPublicationPending] = useState(false);
  const [error, setError] = useState<string | null>(null);"""

state_vars_new = """  const [slugTouched, setSlugTouched] = useState(context.product !== null);
  const [pending, setPending] = useState(false);
  const [publicationPending, setPublicationPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(context.product === null);

  async function handleDelete() {
    setPending(true);
    try {
      await onDelete(context.product!);
    } finally {
      setPending(false);
    }
  }

  function handleCancelEdit() {
    if (context.product === null) {
      onCancel();
    } else {
      setValues(initialValues(banks, context.product, context.version, context.templateProduct));
      setIsEditing(false);
      setError(null);
    }
  }"""
content = content.replace(state_vars_old, state_vars_new)

# 2. Update the header actions
header_actions_old = """        <div className="catalog-editor__actions">
          {context.product === null ? (
            <label className="catalog-template-select">
              Взять за основу
              <select
                disabled={pending}
                onChange={(event) => void onTemplateSelect(event.target.value)}
                value={context.templateProduct?.publicId ?? ""}
              >
                <option value="">Пустая карточка</option>
                {products.map((product) => (
                  <option key={product.publicId} value={product.publicId}>
                    {product.bank.name} — {product.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {context.publishedVersion !== null &&
            currentUser.permissions.includes("catalog.version.archive") ? (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void unpublish()}
              type="button"
            >
              Снять с публикации
            </button>
          ) : null}
          {context.product === null ? null : (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void onDelete(context.product!)}
              type="button"
            >
              Удалить навсегда
            </button>
          )}
          <button className="secondary-button" disabled={pending} onClick={onCancel} type="button">
            Отмена
          </button>
          <button
            className="secondary-button"
            data-intent="draft"
            disabled={pending || publicationPending}
            type="submit"
          >
            Сохранить черновик
          </button>
          <button className="primary-button" disabled={pending} type="submit">
            {pending
              ? "Сохраняем…"
              : publicationPending
                ? "Завершить публикацию"
                : canApprove && canPublish
                  ? "Сохранить и опубликовать"
                  : "Отправить на проверку"}
          </button>
        </div>"""

header_actions_new = """        <div className="catalog-editor__actions">
          {context.product === null && isEditing ? (
            <label className="catalog-template-select">
              Взять за основу
              <select
                disabled={pending}
                onChange={(event) => void onTemplateSelect(event.target.value)}
                value={context.templateProduct?.publicId ?? ""}
              >
                <option value="">Пустая карточка</option>
                {products.map((product) => (
                  <option key={product.publicId} value={product.publicId}>
                    {product.bank.name} — {product.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {!isEditing && context.publishedVersion !== null && currentUser.permissions.includes("catalog.version.archive") ? (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void unpublish()}
              type="button"
            >
              Снять с публикации
            </button>
          ) : null}

          {!isEditing && context.product !== null ? (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void handleDelete()}
              type="button"
            >
              Удалить навсегда
            </button>
          ) : null}

          {!isEditing ? (
            <button 
              className="primary-button" 
              disabled={pending} 
              onClick={() => setIsEditing(true)} 
              type="button"
            >
              Редактировать
            </button>
          ) : null}

          {isEditing ? (
            <button className="secondary-button" disabled={pending} onClick={handleCancelEdit} type="button">
              Отмена
            </button>
          ) : null}

          {isEditing ? (
            <button
              className="secondary-button"
              data-intent="draft"
              disabled={pending || publicationPending}
              type="submit"
            >
              Сохранить черновик
            </button>
          ) : null}

          {isEditing ? (
            <button className="primary-button" disabled={pending} type="submit">
              {pending
                ? "Сохраняем…"
                : publicationPending
                  ? "Завершить публикацию"
                  : canApprove && canPublish
                    ? "Сохранить и опубликовать"
                    : "Отправить на проверку"}
            </button>
          ) : null}
        </div>"""
content = content.replace(header_actions_old, header_actions_new)

# 3. Modify fieldset
fieldset_old = '<fieldset className="catalog-editor-fields" disabled={pending || publicationPending}>'
fieldset_new = '<fieldset className="catalog-editor-fields" disabled={pending || publicationPending || !isEditing}>'
content = content.replace(fieldset_old, fieldset_new)

# 4. Modify 'onCancel' on the back button to just close without resetting editing mode?
# Actually onCancel is good for back button.
back_button_old = """          <button className="catalog-editor__back" onClick={onCancel} type="button">
            ← К продуктам
          </button>"""
# Let's keep it as is, or maybe prompt if they have unsaved changes. But for now keep it as is.

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
