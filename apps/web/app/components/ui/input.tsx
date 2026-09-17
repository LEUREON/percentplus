import * as React from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
  error?: string | false | null | undefined;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", label, error, ...props }, ref) => {
    return (
      <label className={`form-field${error ? " has-error" : ""} ${className}`.trim()}>
        {label ? (
          <span>
            {label}
            {props.required && <span style={{ color: "var(--critical, #e53935)", marginLeft: "4px" }}>*</span>}
          </span>
        ) : null}
        <span className="selection-control selection-control-field field-shell" data-selected="false">
          <input ref={ref} {...props} />
        </span>
        {error ? <small>{error}</small> : null}
      </label>
    );
  }
);

Input.displayName = "Input";
