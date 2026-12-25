"use client";
import { useEffect } from "react";
import { startPresence } from "@/lib/online";

/** Әр бетте: «қазір онлайн» санағышына белгі береді (тек сервер режимінде). */
export function Presence() {
  useEffect(startPresence, []);
  return null;
}
