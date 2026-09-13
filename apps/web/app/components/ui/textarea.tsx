import * as React from "react";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  autoResize?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className = "", label, error, autoResize = true, onInput, ...props }, ref) => {
    
    const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
      if (autoResize) {
        const target = e.currentTarget;
        target.style.height = "auto";
        target.style.height = `${target.scrollHeight}px`;
      }
      if (onInput) onInput(e as any); // fallback cast
    };

    return (
      <label className={`ui-field ${className}`.trim()}>
        {label && <span className="ui-field__label">{label}</span>}
        <textarea
          className={`ui-textarea ${error ? "ui-textarea--error" : ""}`}
          ref={ref}
          onInput={handleInput}
          {...props}
        />
        {error && <span className="ui-field__error">{error}</span>}
      </label>
    );
  }
);

Textarea.displayName = "Textarea";
