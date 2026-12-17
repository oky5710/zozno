import type { ReactNode } from "react";

export const metadata = { title: "ZOZNO Analytics · 수집 결과" };

export default function Layout({children}: {children: ReactNode}) {
  return <html lang="ko"><body style={{margin: 0}}>{children}</body></html>;
}
