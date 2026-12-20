import { useEffect, useState } from "react";
import { browserSettings, type useSearchRules, targets, type Target, type SearchRules } from "../lib/searchRules";
import type { IGRule, IGSettings } from "../lib/types";

export default function SearchEditor({search, active, defaults, apply, matched, total}: {
  search: ReturnType<typeof useSearchRules>;
  active: SearchRules; defaults: SearchRules;
  apply: (next: SearchRules, persist: boolean, restore?: boolean) => Promise<string>;
  matched: number; total: number;
}) {
  const [target, setTarget] = useState<Target>("all");
  const [draft, setDraft] = useState(active);
  const [status, setStatus] = useState("");
  useEffect(() => setDraft(active), [active]);
  const group = draft[target];
  function edit(patch: Partial<IGSettings>) {
    setDraft({ ...draft, [target]: { ...group, ...patch } });
    setStatus("조건 적용을 눌러 반영하세요.");
  }
  function update(index: number, field: number, value: string) {
    const rule: IGRule = [...group.rules[index]];
    rule[field] = value;
    edit({rules: group.rules.map((r,i) => i === index ? rule : r)});
  }
  async function migrate(file?: File) {
    try {
      const data = file ? JSON.parse(await file.text()) : browserSettings();
      if (await search.importSettings(data)) setStatus("서버로 이전 완료");
    } catch (e) { setStatus(e instanceof Error ? e.message : "이전 실패"); }
  }
  function download() {
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(browserSettings())], {type:"application/json"}));
      const link = document.createElement("a");
      link.href = url;
      link.download = "zozno-settings.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setStatus("이 브라우저에 내보낼 기존 설정이 없습니다."); }
  }
  return <details id="igPanel">
    <summary>검색 조건 편집　<span id="igCount">조건 일치 {matched} / 수집 {total}건</span></summary>
    <section>
      {search.admin ? <>
        <button disabled={search.busy} onClick={() => { search.logout(); setStatus(""); }}>관리자 로그아웃</button>
        <button disabled={search.busy} onClick={() => migrate()}>기존 브라우저 설정 이전</button>
        <label>설정 파일 가져오기 <input type="file" accept=".json" disabled={search.busy} onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void migrate(file);
        }}/></label>
      </> : <form onSubmit={e => {
        e.preventDefault();
        const field = e.currentTarget.elements.namedItem("password") as HTMLInputElement;
        if (field.value) void search.login(field.value);
        field.value = "";
      }}>
        <input type="password" name="password" placeholder="관리자 비밀번호" aria-label="관리자 비밀번호" autoComplete="current-password" required/>
        <button disabled={search.busy}>관리자 로그인</button>
      </form>}
      <button onClick={download}>기존 브라우저 설정 내보내기</button>
    </section>
    {search.error && <p role="alert">{search.error}</p>}
    <p>공통 조건은 네이버와 인스타그램에 함께 적용됩니다. 플랫폼별 추가 조건이 있으면 그 조건도 만족해야 합니다. 제외 조건은 하나만 맞아도 제외합니다.</p>
    <section>
      <label>적용 대상 <select aria-label="적용 대상" value={target} onChange={e => setTarget(e.target.value as Target)}>
        {Object.entries(targets).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>포함 조건끼리 <select id="join" value={group.join} onChange={e => edit({join:e.target.value})}>
        <option value="OR">OR · 하나 이상</option><option value="AND">AND · 모두</option>
      </select></label>
    </section>
    <small>네이버 제목·요약과 인스타그램 캡션·수집 태그에서 찾습니다. 쉼표로 단어를 구분하며 띄어쓰기와 대소문자는 무시합니다.</small>
    <div id="rules" key={target}>
      {group.rules.map(([kind,op,value],i) => <section key={i}>
        <select aria-label="포함 또는 제외" value={kind} onChange={e=>update(i,0,e.target.value)}>
          <option value="include">포함</option><option value="exclude">제외</option>
        </select>
        <select aria-label="단어 연결" value={op} onChange={e=>update(i,1,e.target.value)}>
          <option value="OR">OR · 하나 이상</option><option value="AND">AND · 모두</option>
        </select>
        <input placeholder="예: 공연, 라이브" aria-label="조건 단어" value={value} onChange={e=>update(i,2,e.target.value)}/>
        <button onClick={()=>edit({rules:group.rules.filter((_,j)=>j!==i)})}>삭제</button>
      </section>)}
    </div>
    <section>
      <button id="plus" onClick={()=>edit({rules:[...group.rules,["include","OR",""]]})}>＋ 조건 추가</button>
      <button id="apply" disabled={search.busy} onClick={async()=>setStatus(await apply(draft,false))}>조건 적용</button>
      {search.admin && <button id="save" disabled={search.busy} onClick={async()=>setStatus(await apply(draft,true))}>서버 기본값 저장</button>}
      {search.admin && <button id="restore" disabled={search.busy} onClick={async()=>{
        if (confirm("모든 사용자의 검색 조건을 프로젝트 기본값으로 복원할까요?")) {
          const message = await apply(defaults,true,true);
          if (message) setDraft(defaults);
          setStatus(message);
        }
      }}>프로젝트 기본값 복원</button>}
      <small id="status" role="status">{status}</small>
    </section>
    <small>모든 대상의 조건이 함께 적용됩니다. 수집된 데이터만 필터링하며 원본과 API 검색어는 유지됩니다.</small>
  </details>;
}
