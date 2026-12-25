import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import type { Role } from "@/lib/progress";
import { MOVED } from "@/lib/device";
import { type Db, getDb } from "./db";
import { claimDevice, isMoved } from "./device";
import { HttpError } from "./http";
import { MEMBER_SECTIONS, type SectionId } from "@/lib/sections";
import { needMember } from "./access";
import { needSection } from "./settings";
import { type Me, authenticate, clientKey, findUser, limit, nameKey, trace, touch } from "./users";

const credentials = z.object({ login: z.string().min(1).max(64), password: z.string().min(1).max(128), device: z.string().regex(/^[\w-]{16,40}$/).optional().catch(undefined) });

/** Auth.js: логин мен құпиясөз, JWT сессия, HttpOnly + SameSite cookie. AUTH_SECRET тек серверде сақталады. */
export const { handlers, auth } = NextAuth({
  session: { strategy: "jwt", maxAge: 30 * 24 * 3600 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { login: {}, password: {}, device: {} },
      async authorize(raw, req) {
        const x = credentials.safeParse(raw);
        if (!x.success) return null;
        const db = await getDb();
        try {
          // Мектепте бүкіл сынып бір IP арқылы кіруі мүмкін
          await limit(db, `in:ip:${clientKey(req.headers)}`, 200, 900);
          await limit(db, `in:user:${trace(nameKey(x.data.login))}`, 20, 900);
        } catch (e) { if (e instanceof HttpError) return null; throw e; }
        const me = await authenticate(db, x.data.login, x.data.password);
        // Оқушының алдыңғы құрылғысы осы сәттен бастап шығарылады
        return me && { id: me.id, stamp: me.stamp, sid: await claimDevice(db, me, x.data.device, req.headers.get("user-agent")) };
      },
    }),
  ],
  callbacks: {
    // Құпиясөз белгісі кірген сәтте жазылады: құпиясөз ауысқан соң бұл токен жарамай қалады
    // Құрылғы белгісі (sid) де сол сәтте: оқушы басқа құрылғыдан кірсе, бұл токен жарамай қалады
    jwt({ token, user }) { if (user?.id) { const u = user as { stamp?: string; sid?: string }; token.sub = user.id; token.pw = u.stamp; token.sid = u.sid; } return token; },
    session({ session, token }) { if (token.sub) session.user = { ...session.user, id: token.sub, ...(typeof token.pw === "string" && { pw: token.pw }), ...(typeof token.sid === "string" && { sid: token.sid }) }; return session; },
  },
});

/** Қай рөл қай талапқа жетеді. Менеджер контентті, мұғалім өтінімді көрмейді: бұлар бір баспалдақ емес, екі бөлек құқық. */
const ALLOW: Record<Role, readonly Role[]> = { student: ["student", "teacher", "manager", "admin"], teacher: ["teacher", "admin"], manager: ["manager", "admin"], admin: ["admin"] };

/** Токен иесі. moved — оқушы бұл аккаунтқа басқа құрылғыдан кірген: мұндағы кіру жабық, me бос. */
async function holder(): Promise<{ db: Db; me: Me | null; moved: boolean }> {
  const user = (await auth())?.user as { id?: string; pw?: string; sid?: string } | undefined;
  const db = await getDb();
  const me = user?.id ? await findUser(db, user.id, user.pw) : null;
  const moved = isMoved(me, user?.sid);
  return { db, me: moved ? null : me, moved };
}

/** Кірген адам не null (қонақ). Рөл токеннен емес, дерекқордан алынады. */
export async function maybe(): Promise<{ db: Db; me: Me | null; moved: boolean }> {
  const x = await holder();
  if (x.me) await touch(x.db, x.me);
  return x;
}

/** Ашық тұрған беттің жарты минут сайынғы сұрағы: бұл құрылғыдағы кіру жабылды ма. «Соңғы белсенділікті» өзгертпейді. */
export const movedAway = async () => (await holder()).moved;

/** Кірген пайдаланушыны және рөлін талап етеді. */
export async function need(min: Role = "student"): Promise<{ db: Db; me: Me }> {
  const { db, me, moved } = await maybe();
  if (!me) throw new HttpError(401, moved ? MOVED : "Алдымен кір.");
  if (!ALLOW[min].includes(me.role)) throw new HttpError(403, "Бұл бөлімге рұқсат жоқ.");
  return { db, me };
}

/** Қосып-өшірілетін бөлімнің API-і: бөлім жабық болса, кірген оқушыға да жабық. Ойын бөліміне менеджердің рұқсаты да керек. keep — әкімшіге бөлім жабық кезде де ашық (HiSi AI кітапханасын басқару). */
export async function needIn(section: SectionId, keep = false): Promise<{ db: Db; me: Me }> {
  const x = await need();
  if (!(keep && x.me.role === "admin")) await needSection(x.db, section);
  if (MEMBER_SECTIONS.includes(section)) await needMember(x.db, x.me);
  return x;
}
