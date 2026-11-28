"use client";
import { useEffect, useRef, type ReactNode } from "react";
import {
  X,
  Sunrise,
  Sun,
  Moon,
  Apple,
  Mic,
  Camera,
  BookOpen,
  ChartNoAxesColumn,
  SlidersHorizontal,
  ScanBarcode,
  SquarePen,
} from "lucide-react";
import type { MealType } from "@/lib/diary";
export const mealIcons = {
  Breakfast: Sunrise,
  Lunch: Sun,
  Dinner: Moon,
  Snacks: Apple,
};
export const navItems = [
  { label: "Diary", icon: BookOpen },
  { label: "Trends", icon: ChartNoAxesColumn },
  { label: "Goals", icon: SlidersHorizontal },
] as const;
export type View = (typeof navItems)[number]["label"];
export type Mode = "search" | "voice" | "photo" | "manual";
export const captures = [
  {
    id: "voice",
    title: "Voice log",
    desc: "Describe what you ate",
    icon: Mic,
    css: "lilac",
  },
  {
    id: "photo",
    title: "Photo estimate",
    desc: "Snap or upload a meal",
    icon: Camera,
    css: "peach",
  },
  {
    id: "search",
    title: "Food lookup",
    desc: "Scan a barcode or search for food",
    icon: ScanBarcode,
    css: "mint",
  },
  {
    id: "manual",
    title: "Manual entry",
    desc: "Enter your own nutrition facts",
    icon: SquarePen,
    css: "sand",
  },
] as const;
export function MealIcon({ meal }: { meal: MealType }) {
  const Icon = mealIcons[meal];
  return (
    <span className={"meal-icon " + meal.toLowerCase()}>
      <Icon size={22} strokeWidth={1.7} />
    </span>
  );
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cb = useRef(close);
  cb.current = close;
  useEffect(() => {
    const dialog = ref.current;
    const prior = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      dialog?.close();
      prior?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"modal " + (wide ? "wide" : "")}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        cb.current();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            cb.current();
        }
      }}
    >
      <header>
        <h2 id="dialog-title">{title}</h2>
        <button aria-label="Close" className="circle-plain" onClick={close}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export async function call<T>(url: string, value?: unknown): Promise<T> {
  const response = await fetch(
    url,
    value === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(value),
          cache: "no-store",
        },
  );
  if (response.status === 401) {
    window.location.assign("/");
    throw new Error("Your session expired. Sign in again.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw Error("Your session may have expired. Reopen Fennel and sign in.");
  }
  if (!response.ok)
    throw Error(
      (data as { error?: string })?.error ||
        "Unable to complete the request. Please try again.",
    );
  return data as T;
}
export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}
