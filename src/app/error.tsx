"use client";
import { Button, ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/primitives";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="page py-8"><Empty mood="cry" title="Бет ашылмай қалды" text="Прогресің сақталған. Қайталап көр." action={<><Button size="lg" onClick={reset}>Қайталау</Button><ButtonLink href="/app" size="lg" variant="outline">Басты бетке</ButtonLink></>} /></main>;
}
