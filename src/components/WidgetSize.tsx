"use client";

import { createContext, useContext } from "react";

/** A widget's size as its content sees it: columns (as designed for on a phone), rows, and its form. */
export type WidgetSize = { w: number; h: number; form: string[] };

/** Set by `WidgetGrid` around each widget; null in the classic layout. */
export const WidgetSizeContext = createContext<WidgetSize | null>(null);

export function useWidgetSize(): WidgetSize | null {
  return useContext(WidgetSizeContext);
}

/** Whether the widget's form includes `token` (false outside the widget grid). */
export function useForm(token: string): boolean {
  return useContext(WidgetSizeContext)?.form.includes(token) ?? false;
}
