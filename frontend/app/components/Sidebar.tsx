"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { currentFilters, saveFilters } from "../lib/filters";

const ICONS = {
  results: <path d="M3 20h18M6 16V9m6 7V4m6 12v-5" />,
  mentions: <path d="M4 5h16M4 12h16M4 19h10" />,
  songs: <path d="M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4" />,
  lyrics: <><path d="M9 17V6l12-3v11" /><ellipse cx="6" cy="17" rx="3" ry="2.5" /><ellipse cx="18" cy="14" rx="3" ry="2.5" /></>,
};
const ITEMS: [keyof typeof ICONS, string, string][] = [
  ["results", "/", "메인"],
  ["mentions", "/mentions", "언급량 분석"],
  ["songs", "/songs", "곡별 반응"],
  ["lyrics", "/lyrics", "가사 분석"],
];

export default function Sidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const media = matchMedia("(max-width:960px)");
    const close = () => setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        document.querySelector<HTMLElement>("#menuToggle")?.focus();
      }
    };
    const click = (e: MouseEvent) => {
      if (!document.querySelector("#menuToggle")?.contains(e.target as Node)) setOpen(false);
    };
    media.addEventListener("change", close);
    document.addEventListener("keydown", key);
    document.addEventListener("click", click);
    return () => {
      media.removeEventListener("change", close);
      document.removeEventListener("keydown", key);
      document.removeEventListener("click", click);
    };
  }, []);

  return (
    <aside className="side">
      <div className="brand">
        <svg className="zw" viewBox="0 0 3613 1000" role="img" aria-label="ZOZNO">
          <path d="M95 880Q63 880 41 859Q19 837 19 803Q19 791 22 781Q25 771 30 765L338 327H99Q80 327 62 324Q43 321 31 305Q19 290 19 255Q19 217 30 201Q41 186 59 182Q77 178 96 178H482Q514 178 536 201Q557 223 557 255Q557 268 554 279Q551 289 545 297L239 732H496Q516 732 533 735Q550 739 560 755Q571 770 571 804Q571 841 560 857Q549 873 532 877Q515 880 494 880ZM1017 888Q945 888 882 861Q818 833 770 785Q723 736 696 672Q668 608 668 534Q668 459 694 393Q721 328 768 278Q814 228 876 200Q938 172 1009 172Q1081 172 1144 199Q1208 227 1255 276Q1302 325 1330 390Q1357 455 1357 531Q1357 604 1330 669Q1304 733 1257 783Q1210 832 1148 860Q1087 888 1017 888ZM1012 736Q1052 736 1087 720Q1122 704 1148 677Q1175 649 1190 611Q1204 574 1204 530Q1204 488 1189 451Q1174 413 1148 385Q1121 356 1086 340Q1052 324 1012 324Q973 324 938 340Q904 356 878 385Q851 413 836 451Q820 488 820 531Q820 573 836 611Q851 648 878 676Q904 704 938 720Q972 736 1012 736ZM1530 880Q1498 880 1476 859Q1454 837 1454 803Q1454 791 1457 781Q1460 771 1465 765L1773 327H1534Q1515 327 1497 324Q1478 321 1466 305Q1454 290 1454 255Q1454 217 1465 201Q1476 186 1494 182Q1512 178 1531 178H1917Q1949 178 1971 201Q1992 223 1992 255Q1992 268 1989 279Q1986 289 1980 297L1674 732H1931Q1951 732 1968 735Q1985 739 1995 755Q2006 770 2006 804Q2006 841 1995 857Q1984 873 1967 877Q1950 880 1929 880ZM2200 878Q2165 878 2149 867Q2133 856 2129 839Q2125 821 2125 801V252Q2125 233 2129 217Q2133 201 2149 191Q2166 180 2203 180Q2239 180 2253 189Q2267 197 2278 212L2570 613V252Q2570 233 2575 217Q2579 201 2595 191Q2611 180 2647 180Q2684 180 2699 191Q2715 202 2719 219Q2722 237 2722 256V802Q2722 821 2718 839Q2714 856 2698 867Q2682 878 2645 878Q2617 878 2601 873Q2586 868 2575 854L2277 450V802Q2277 821 2273 839Q2269 856 2253 867Q2237 878 2200 878ZM3195 888Q3123 888 3060 861Q2996 833 2948 785Q2901 736 2874 672Q2846 608 2846 534Q2846 459 2872 393Q2899 328 2946 278Q2992 228 3054 200Q3116 172 3187 172Q3259 172 3322 199Q3386 227 3433 276Q3480 325 3508 390Q3535 455 3535 531Q3535 604 3508 669Q3482 733 3435 783Q3388 832 3326 860Q3265 888 3195 888ZM3190 736Q3230 736 3265 720Q3300 704 3326 677Q3353 649 3368 611Q3382 574 3382 530Q3382 488 3367 451Q3352 413 3326 385Q3299 356 3264 340Q3230 324 3190 324Q3151 324 3116 340Q3082 356 3056 385Q3029 413 3014 451Q2998 488 2998 531Q2998 573 3014 611Q3029 648 3056 676Q3082 704 3116 720Q3150 736 3190 736Z" />
        </svg>
        <span>Analytics</span>
      </div>
      <button type="button" id="menuToggle" aria-controls="sideMenu" aria-expanded={open}
        aria-label={open ? "메뉴 닫기" : "메뉴 열기"} onClick={() => setOpen(o => !o)}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d={open ? "M5 5l14 14M19 5L5 19" : "M3 5h18M3 12h18M3 19h18"} />
        </svg>
      </button>
      <div id="sideMenu" role="navigation" aria-label="분석 메뉴">
        {ITEMS.map(([page, href, label]) => {
          const current = pathname === href || (page === "results" && pathname === "/results");
          return (
            <Link key={page} href={href} data-page={page} aria-current={current ? "page" : undefined}
              onClick={e => {
                if (current) { e.preventDefault(); return; }
                if ((page === "mentions" || page === "songs") && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                  const filters = currentFilters();
                  if (filters) saveFilters(page, filters);
                }
              }}>
              <svg aria-hidden="true" viewBox="0 0 24 24">{ICONS[page]}</svg>{label}
            </Link>
          );
        })}
      </div>
    </aside>
  );
}
