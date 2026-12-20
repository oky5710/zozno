import type { Metadata } from "next";
import Dashboard from "./components/Dashboard";
import Unavailable from "./components/Unavailable";
import { loadDashboard } from "./lib/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ZOZNO Analytics · 수집 결과" };

export default async function Page() {
  const data = await loadDashboard();
  return data ? <Dashboard view="home" data={{ rows: data.rows, events: data.events, igDefaults: data.igDefaults }} /> : <Unavailable />;
}
