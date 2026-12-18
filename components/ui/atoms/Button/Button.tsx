import styles from "./button.module.scss";

export type ButtonVariant =
  | "primary"
  | "elevated"
  | "ghost"
  | "outline"
  | "text";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  ref?: React.Ref<HTMLButtonElement>;
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  dashed?: boolean;
  colors?: {
    background?: string;
    foreground?: string;
    border?: string;
    accent?: string;
  };
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  textAlign?: "left" | "center" | "right";
}

export function Button({
  children,
  variant = "elevated",
  size = "md",
  full = false,
  dashed = false,
  colors,
  style,
  icon,
  iconRight,
  className,
  textAlign = "center",
  ...rest
}: ButtonProps) {
  const isIconOnly = (!!icon || !!iconRight) && !children;

  const buttonStyle = colors
    ? ({
        "--button-bg": colors.background,
        "--button-fg": colors.foreground,
        "--button-border": colors.border,
        "--button-accent": colors.accent,
        ...style,
      } as React.CSSProperties)
    : style;

  const cls = [
    styles.btn,
    styles[variant],
    styles[size],
    full && styles.full,
    variant === "outline" && dashed && styles.dashed,
    isIconOnly && styles.iconOnly,
    !isIconOnly && !!icon && styles.hasIcon,
    !isIconOnly && !!iconRight && styles.hasIconRight,
    textAlign && styles[`textAlign-${textAlign}`],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button className={cls} style={buttonStyle} {...rest}>
      {icon}
      {children}
      {iconRight}
    </button>
  );
}
