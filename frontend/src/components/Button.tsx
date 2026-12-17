import { VariantProps, cva } from "class-variance-authority";
import { ComponentProps } from "react";
import { twMerge } from "tailwind-merge";

export const buttonStyles = cva(["transition-colors"], {
  variants: {
    variant: {
      default: ["bg-[#272727]", "hover:bg-[#3f3f3f]", "text-[#f1f1f1]"],
      ghost: ["hover:bg-[#272727]", "text-[#f1f1f1]"],
      dark: ["bg-[#f1f1f1]", "hover:bg-white", "text-[#0f0f0f]", "font-medium"],
      accent: ["bg-red-600", "hover:bg-red-500", "text-white", "font-medium"],
    },
    size: {
      default: ["rounded-lg", "p-2"],
      icon: ["rounded-full", "w-10", "h-10", "flex", "items-center", "justify-center", "p-2"],
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

type ButtonProps = VariantProps<typeof buttonStyles> & ComponentProps<"button">;

export function Button({ variant, size, className, ...props }: ButtonProps) {
  return <button {...props} className={twMerge(buttonStyles({ variant, size }), className)} />;
}
