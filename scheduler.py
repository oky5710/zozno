"""Start the daily collector at 09:00 local time, catching up on late starts."""
from datetime import datetime
import time

import daily


def serve():
    last = None
    print("매일 09:00 수집 대기", flush=True)
    while True:
        now = datetime.now()
        if now.hour >= 9 and last != now.date():
            last = now.date()
            daily.run()
        time.sleep(30)


if __name__ == "__main__":
    serve()
