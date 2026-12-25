import "@/app/globals.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Motion, Shell } from "@/components/shell";
import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/primitives";
import { usePath } from "@/lib/nav";
import { AchievementsScreen } from "@/screens/achievements";
import { AdminScreen } from "@/screens/admin";
import { ArenaScreen } from "@/screens/arena";
import { DashboardScreen } from "@/screens/dashboard";
import { DuelScreen } from "@/screens/duel";
import { OlympiadScreen } from "@/screens/olympiad";
import { EraScreen, JourneyScreen } from "@/screens/journey";
import { LandingScreen } from "@/screens/landing";
import { LessonScreen } from "@/screens/lesson";
import { LibraryScreen } from "@/screens/library";
import { LoginScreen } from "@/screens/login";
import { DrillScreen } from "@/screens/drill";
import { NotFoundScreen } from "@/screens/not-found";
import { GameScreen, ModeScreen, PlayScreen } from "@/screens/play";
import { ProfileScreen } from "@/screens/profile";
import { RatingScreen } from "@/screens/rating";
import { ShopScreen } from "@/screens/shop";
import { ReviewRun, ReviewScreen } from "@/screens/review";
import { MaterialsScreen } from "@/screens/materials";
import { UbtRun } from "@/screens/ubt";

function page([a, b, c]: string[]) {
  switch (a) {
    case "app": return <DashboardScreen />;
    case "journey": return b ? <EraScreen id={b} /> : <JourneyScreen />;
    case "lesson": return b ? <LessonScreen key={b} id={b} /> : <NotFoundScreen />;
    case "play": return b === "drill" && c ? <DrillScreen key={c} id={c} /> : c ? <GameScreen key={b + c} mode={b} era={c} /> : b ? <ModeScreen key={b} mode={b} /> : <PlayScreen />;
    case "library": return <LibraryScreen tab={b} />;
    case "review": return b === "go" ? <ReviewRun /> : <ReviewScreen />;
    case "arena": return <ArenaScreen tab={b} />;
    case "duel": return <DuelScreen sub={b} id={c} />;
    case "olympiad": return <OlympiadScreen id={b} sub={c} />;
    case "rating": return <RatingScreen sub={b} />;
    case "ubt": return b ? <UbtRun key={b + (c ?? "")} section={b} topic={c} /> : <MaterialsScreen />;
    case "achievements": return <AchievementsScreen />;
    case "profile": return <ProfileScreen />;
    case "shop": return <ShopScreen />;
    // HiSi AI серверде ғана жұмыс істейді (Claude кілті, кітапхана, іздеу): демода тек түсіндірме
    case "hisi-ai": return <div className="page py-16"><Empty mood="book" title="HiSi AI сайтта жұмыс істейді" text="Тарих бойынша AI-көмекші жауапты оқулықтардан іздеп, әр фактіге кітаптың бетін көрсетеді. Ол серверде іске қосылады, сондықтан бұл демо нұсқада жоқ." action={<ButtonLink href="/app" size="lg">Басты бетке</ButtonLink>} /></div>;
    default: return <NotFoundScreen />;
  }
}

function App() {
  const path = usePath();
  const seg = path.split("/").filter(Boolean);
  if (!seg.length) return <LandingScreen />;
  if (seg[0] === "login") return <LoginScreen />;
  if (seg[0] === "admin") return <AdminScreen section={seg[1]} />;
  return <Shell>{page(seg)}</Shell>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Motion><App /></Motion></StrictMode>);
