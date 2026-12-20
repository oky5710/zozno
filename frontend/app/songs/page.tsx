import type { Metadata } from "next";
import Songs from "../components/Songs";
import Unavailable from "../components/Unavailable";
import { loadDashboard } from "../lib/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ZOZNO Analytics · 곡별 반응" };

export default async function Page() {
  const data = await loadDashboard();
  if (!data) return <Unavailable />;
  return (
    <div className="dash">
      <main className="songsPage">
        <h1>곡별 반응</h1>
        <Songs rows={data.rows.filter(row => row.terms)} music={data.music} defaults={data.igDefaults} />
      </main>
    </div>
  );
}
