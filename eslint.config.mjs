import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [
  ...next,
  ...ts,
  { ignores: [".next/**", "artifact/dist/**", "node_modules/**", "next-env.d.ts", "drizzle/**"] },
  { settings: { react: { version: "19" } } },
];

export default config;
