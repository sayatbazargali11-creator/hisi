/** Кілт сұрайтын командаларға ортақ бөлік: жасырын енгізу және Vercel айнымалысына жазу. */
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

let hidden = false;
const out = new Writable({ write(x, _, done) { if (!hidden) process.stdout.write(x); done(); } });
const rl = createInterface({ input: process.stdin, output: out, terminal: true });
rl.on("SIGINT", () => { console.log("\nТоқтатылды, Vercel-ге ештеңе жазылған жоқ."); process.exit(1); });

/** secret болса, терілген мәтін экранда көрінбейді. */
export const ask = (q: string, secret = false) => new Promise<string>((ok) => {
  rl.question(q, (a) => { hidden = false; if (secret) console.log(); ok(a.trim()); });
  hidden = secret;
});

export const stop = (text: string): never => { console.error(text); process.exit(1); };

/** Мән команда жолына емес, stdin арқылы беріледі. Құпиясын Vercel-де де кейін ашып көруге болмайды. */
export function toVercel(vars: Record<string, { value: string; secret?: boolean }>) {
  console.log("\nVercel-ге жазылып жатыр…");
  for (const [name, { value, secret }] of Object.entries(vars)) {
    const r = spawnSync(`npx --yes vercel@latest env add ${name} production --force ${secret ? "--sensitive" : "--no-sensitive"}`, { input: value, encoding: "utf8", shell: true });
    if (r.status !== 0) stop(`${name} жазылмады:\n${`${r.stdout}${r.stderr}`.replaceAll(value, "***").slice(0, 600)}`);
    console.log(`  ${name}: жазылды`);
  }
}
