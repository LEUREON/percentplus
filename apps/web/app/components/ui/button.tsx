import * as React from "react";
import Link from "next/link";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost";
  size?: "sm" | "md" | "lg";
  href?: string;
  target?: string;
  rel?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = "", variant = "primary", size = "md", href, target, rel, children, disabled, ...props }, ref) => {
    
    const variantClass = {
      ghost: "button-tertiary",
      outline: "button-secondary",
      primary: "button-primary",
      secondary: "button-secondary"
    }[variant];
    const sizeClass = size === "sm" ? "button-size-s" : size === "lg" ? "button-size-l" : "";
    const combinedClassName = `ui-button ${variantClass} ${sizeClass} ${className}`.trim();

    if (href) {
      return (
        <Link href={href} target={target} rel={rel} className={combinedClassName}>
          {children}
        </Link>
      );
    }

    return (
      <button
        ref={ref}
        className={combinedClassName}
        disabled={disabled}
        {...props}
      >
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
