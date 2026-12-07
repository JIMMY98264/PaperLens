import time
import webbrowser
from urllib.request import urlopen

API = "http://127.0.0.1:8000/api/papers"
FRONTEND = "http://127.0.0.1:5173/"

for attempt in range(30):
    try:
        for url in (API, FRONTEND):
            with urlopen(url, timeout=2) as response:
                if response.status != 200:
                    raise OSError("PaperLens is still starting.")
    except OSError:
        time.sleep(1)
    else:
        webbrowser.open(FRONTEND)
        break
else:
    raise SystemExit("PaperLens did not become ready on ports 8000 and 5173.")
