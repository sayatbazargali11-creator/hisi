"use client";
/**
 * Бұрыштағы бүркітке белгі беру: ойын біткенде, дүкеннен зат алғанда т.б.
 * Бүркіт ол кезде экранда болмаса (ойын беті), белгі сақталып, келесі бетте көрсетіледі.
 */
import { useSyncExternalStore } from "react";

export type Emote = "heart" | "like" | "laugh" | "sleep" | "fire" | "sad" | "wink" | "wow" | "think" | "cry" | "angry" | "cool" | "dance" | "shy";
export interface Cue { id: number; emote: Emote; text?: string; at: number }

let cue: Cue | null = null;
let n = 0;
const subs = new Set<() => void>();

export function emote(e: Emote, text?: string) {
  cue = { id: ++n, emote: e, text, at: Date.now() };
  subs.forEach((f) => f());
}

/** Соңғы белгінің нөмірі: бүркіт өз әрекетімен оны жауып тастағанда керек. */
export const lastCue = () => cue?.id ?? 0;

export const useCue = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cue, () => null);

/** Ойын нәтижесіне қарай бүркіттің жауабы. */
export function cheer(o: { correct: number; total: number; levelUp: boolean }) {
  const pct = o.total ? o.correct / o.total : 0;
  if (o.levelUp) return emote("laugh", "Жаңа деңгей! Құттықтаймын!");
  if (!o.total) return;
  if (pct === 1) return emote("cool", "Мінсіз! Бәрі дұрыс!");
  if (pct >= 0.8) return emote("like", "Керемет нәтиже!");
  if (pct >= 0.5) return emote("heart", "Жақсы! Тағы бір ойын ойнаймыз ба?");
  emote("sad", "Ештеңе етпейді, қателермен жұмыс жасайық.");
}
