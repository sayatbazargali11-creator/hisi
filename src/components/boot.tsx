"use client";
import { useEffect } from "react";
import { boot } from "@/lib/remote";

/** Сервер режимінде профиль мен контентті жүктейді, өндірістік нұсқада офлайн кэшті қосады. */
export function Boot() {
  useEffect(() => {
    void boot();
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
