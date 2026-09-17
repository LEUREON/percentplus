import * as React from "react";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: React.ReactNode;
  error?: string | false | null | undefined;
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
        {label && (
          <span className="ui-field__label">
            {label}
            {props.required && <span style={{ color: "var(--critical, #e53935)", marginLeft: "4px" }}>*</span>}
          </span>
        )}
        <textarea
          className={`ui-textarea ${error ? "ui-textarea--error" : ""}`}
          ref={ref}
          onInput={handleInput}
          {...props}
        />
        {error && <span className="ui-field__error" style={{ color: "var(--critical, #e53935)", fontSize: "12px", marginTop: "4px" }}>{error}</span>}
      </label>
    );
  }
);

Textarea.displayName = "Textarea";
