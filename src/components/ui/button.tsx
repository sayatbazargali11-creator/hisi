"use client";
import { type VariantProps, cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { Link } from "@/lib/nav";
import { cn } from "@/lib/utils";

export const buttonStyles = cva(
  "inline-flex items-center justify-center gap-2 rounded-btn font-bold whitespace-nowrap select-none transition-[background-color,color,border-color,transform,box-shadow] duration-200 ease-apple active:scale-[0.975] disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary: "bg-ink text-white hover:bg-violet",
        play: "bg-sun text-ink hover:bg-[#ffd83f] disabled:bg-(--track) disabled:text-current disabled:opacity-100",
        dark: "bg-ink text-white hover:bg-[#2b2560]",
        outline: "bg-white text-ink ring-2 ring-inset ring-ink/14 hover:ring-ink",
        soft: "bg-soft text-brand-dark hover:bg-[#dcd0fb]",
        mist: "bg-ink/8 hover:bg-ink/14",
        ghost: "hover:bg-(--track)",
        danger: "bg-bad-soft text-bad hover:bg-[#ffd0d7]",
      },
      size: {
        sm: "h-11 px-4 text-[14.5px]",
        md: "h-12 px-6 text-[16px]",
        lg: "h-[58px] px-8 text-[18px]",
        icon: "size-12",
        iconSm: "size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Variants = VariantProps<typeof buttonStyles>;

export function Button({ className, variant, size, type = "button", ...p }: ComponentProps<"button"> & Variants) {
  return <button type={type} className={cn(buttonStyles({ variant, size }), className)} {...p} />;
}

export function ButtonLink({ className, variant, size, ...p }: ComponentProps<typeof Link> & Variants) {
  return <Link className={cn(buttonStyles({ variant, size }), className)} {...p} />;
}