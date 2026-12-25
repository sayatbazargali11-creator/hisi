import "server-only";
import type { Consent } from "@/lib/consent";

/** Деректер қай елде сақталады. Қазіргі Vercel мен Neon Франкфуртте тұр. KZ сайт пен дерекқор Қазақстандағы серверге көшкенде ғана жазылады. */
export const dataPlace = (): Consent["place"] => (process.env.DATA_PLACE === "KZ" ? "KZ" : "DE");

/** Саясатта көрсетілетін сайт иесі. ID — ЖСН не БСН. Толтырылмаған жол саясатта жазылмайды, ойдан ештеңе қосылмайды. */
export const owner = () => ({ name: process.env.OWNER_NAME?.trim(), id: process.env.OWNER_ID?.trim(), contact: process.env.OWNER_CONTACT?.trim() });


