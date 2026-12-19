"""Daily local collection, runnable manually or via a macOS LaunchAgent."""
import argparse
from datetime import datetime
import fcntl
import os
from pathlib import Path
import plistlib
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
LABEL = "kr.zozno.analytics.daily"
LOGS = ROOT / "data" / "daily"


def run_jobs(day, folder):
    failed = []
    tasks = [("naver", "collect", "--pages", "2"),
             ("instagram", "instagram", "--pages", "2"),
             ("youtube", "youtube-views")]
    if day.weekday() == 0 or not (folder / "discovered.ok").exists():
        # Discovery also updates existing views. Fall back if search quota runs out.
        tasks.insert(-1, ("discovery", "youtube-search"))
    tasks.append(("snapshot", "snapshot"))
    for name, *args in tasks:
        marker = folder / f"{day}-{name}.ok"
        if marker.exists():
            continue
        print(datetime.now().isoformat(timespec="seconds"), name, "시작", flush=True)
        try:
            if name != "snapshot":
                (folder / f"{day}-snapshot.ok").unlink(missing_ok=True)
            result = subprocess.run([sys.executable, "-u", "main.py", *args],
                                    cwd=ROOT, env={**os.environ, "ZOZNO_DEFER_SNAPSHOT": "1"},
                                    timeout=1800, capture_output=True,
                                    text=True, encoding="utf-8", errors="replace")
            if result.returncode:
                # Do not log raw HTTP errors, request URLs, or secrets.
                reason = "실패"
                if "하위 코드 463" in result.stderr:
                    reason = "Instagram 토큰 만료"
                print(name, reason, result.returncode, flush=True)
                failed.append(name)
                continue
            if name == "discovery":
                (folder / "discovered.ok").touch()
                (folder / f"{day}-youtube.ok").touch()
            marker.touch()
            print(name, "완료", flush=True)
        except (subprocess.TimeoutExpired, OSError) as exc:
            print(name, type(exc).__name__, flush=True)
            failed.append(name)
    return failed


def run():
    LOGS.mkdir(parents=True, exist_ok=True)
    with (LOGS / "daily.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("이미 자동 수집이 실행 중입니다.")
            return 0
        day = datetime.now().date()
        failed = run_jobs(day, LOGS)
        print(day, "실패 " + ", ".join(failed) if failed else "일일 수집 완료")
        return int(bool(failed))


def agent(hour, minute):
    log = str(LOGS / "daily.log")
    return dict(Label=LABEL, WorkingDirectory=str(ROOT),
                ProgramArguments=[str(ROOT / ".venv/bin/python"), "-u", str(ROOT / "daily.py"), "run"],
                StartCalendarInterval=dict(Hour=hour, Minute=minute),
                StandardOutPath=log, StandardErrorPath=log)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["install", "remove", "status", "run"])
    parser.add_argument("--time", default="09:00", type=lambda s: datetime.strptime(s, "%H:%M"))
    args = parser.parse_args()
    if args.action == "run":
        return run()
    if sys.platform != "darwin":
        parser.error("예약 관리는 macOS 전용입니다. 직접 실행은 run을 사용하세요.")
    domain = f"gui/{os.getuid()}"
    target = f"{domain}/{LABEL}"
    path = Path.home() / "Library/LaunchAgents" / f"{LABEL}.plist"
    loaded = subprocess.run(["launchctl", "print", target], capture_output=True).returncode == 0
    if args.action == "status":
        print("등록됨" if loaded else "미등록")
        if path.exists():
            timer = plistlib.loads(path.read_bytes())["StartCalendarInterval"]
            print("매일 {Hour:02d}:{Minute:02d}".format(**timer))
        log = LOGS / "daily.log"
        if log.exists():
            print("\n".join(log.read_text().splitlines()[-12:]))
        return 0
    if loaded:
        subprocess.run(["launchctl", "bootout", target], check=True)
    if args.action == "remove":
        path.unlink(missing_ok=True)
        print("예약 해제 완료 · 기존 수집 데이터 유지")
        return 0
    LOGS.mkdir(parents=True, exist_ok=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(plistlib.dumps(agent(args.time.hour, args.time.minute)))
    subprocess.run(["launchctl", "bootstrap", domain, str(path)], check=True)
    print(f"매일 {args.time:%H:%M} Mac 현지 시간으로 등록했습니다. 로그 {LOGS / 'daily.log'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
