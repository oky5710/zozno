import type { Metadata } from "next";
import Dashboard from "../components/Dashboard";
import Unavailable from "../components/Unavailable";
import { loadDashboard } from "../lib/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ZOZNO Analytics · 언급량 분석" };

export default async function Page() {
  const data = await loadDashboard();
  return data ? <Dashboard view="mentions" data={{ rows: data.rows, events: [], igDefaults: data.igDefaults }} /> : <Unavailable />;
}
