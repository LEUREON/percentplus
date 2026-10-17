"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SystemIcon } from "./system-icon";

interface FilterPanel {
  id: string;
  label: string;
  count: number;
  content: ReactNode;
}

export function DepositFilterDialog({
  isOpen,
  onClose,
  panels,
  footer,
  search,
  searchResults,
  extras,
  onPanelChange
}: {
  isOpen: boolean;
  onClose: () => void;
  panels: FilterPanel[];
  footer: ReactNode;
  search?: ReactNode;
  searchResults?: ReactNode;
  extras?: ReactNode;
  onPanelChange?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [activePanel, setActivePanel] = useState("features");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  function activate(id: string) {
    onPanelChange?.();
    setActivePanel(id);
    contentRef.current?.scrollTo({ top: 0 });
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? panels.length - 1
          : step
            ? (index + step + panels.length) % panels.length
            : null;
    if (next === null) return;
    event.preventDefault();
    const panel = panels[next]!;
    activate(panel.id);
    dialogRef.current?.querySelector<HTMLButtonElement>(`#filter-tab-${panel.id}`)?.focus();
  }

  return (
    <dialog
      ref={dialogRef}
      id="deposit-finder-advanced"
      className="deposit-filter-dialog"
      aria-labelledby="deposit-filters-dialog-title"
      aria-describedby="deposit-filters-dialog-description"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="deposit-filter-dialog__header">
        <div>
          <h2 id="deposit-filters-dialog-title">Настроить подбор</h2>
          <p id="deposit-filters-dialog-description">Выберите только то, что важно для вас</p>
        </div>
        <button aria-label="Закрыть фильтры" onClick={onClose} type="button" autoFocus>
          <SystemIcon name="close" />
        </button>
      </header>
      <div className="deposit-filter-dialog__body">
        <div className="deposit-filter-dialog__sidebar">
          <div className="deposit-filter-dialog__tabs" role="tablist" aria-label="Разделы фильтров">
            {panels.map((panel, index) => (
              <button
                key={panel.id}
                id={`filter-tab-${panel.id}`}
                role="tab"
                aria-controls={`filter-panel-${panel.id}`}
                aria-selected={activePanel === panel.id}
                tabIndex={activePanel === panel.id ? 0 : -1}
                onClick={() => activate(panel.id)}
                onKeyDown={(event) => navigate(event, index)}
                type="button"
              >
                <span className="deposit-filter-dialog__tab-label">{panel.label}</span>
                {panel.count > 0 && (
                  <span
                    className="deposit-filter-dialog__tab-count"
                    aria-label={`Выбрано: ${panel.count}`}
                  >
                    {panel.count}
                  </span>
                )}
              </button>
            ))}
          </div>
          <p>Все условия необязательны</p>
        </div>
        <div className="deposit-filter-dialog__content" ref={contentRef}>
          {activePanel !== "banks" && search}
          {extras}
          {searchResults && <section aria-label="Найденные параметры">{searchResults}</section>}
          {panels.map((panel) => (
            <div
              key={panel.id}
              id={`filter-panel-${panel.id}`}
              role="tabpanel"
              aria-labelledby={`filter-tab-${panel.id}`}
              hidden={Boolean(searchResults) || activePanel !== panel.id}
              tabIndex={0}
            >
              {panel.content}
            </div>
          ))}
        </div>
      </div>
      {footer}
    </dialog>
  );
}
