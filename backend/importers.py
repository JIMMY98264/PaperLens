import io
import re
import shutil
import subprocess
import time
import zipfile
from pathlib import Path, PurePosixPath

import httpx

ARXIV_ID = r"(?:\d{2}(?:0[1-9]|1[0-2])\.\d{4,5}|[a-z][a-z.-]*/\d{7})(?:v[1-9]\d*)?"
MINERU = "https://mineru.net/api/v4"


def arxiv_id(value: str) -> str:
    text = value.strip()
    direct = re.fullmatch(ARXIV_ID, text, re.ASCII)
    url = re.fullmatch(rf"https?://(?:www\.)?arxiv\.org/(?:abs|pdf)/({ARXIV_ID})(?:\.pdf)?/?", text, re.ASCII)
    if url:
        return url[1]
    if direct:
        return direct[0]
    raise ValueError("Enter an arXiv ID or arxiv.org abstract/PDF URL.")


def download(client, url, limit, deadline=None):
    with client.stream("GET", url) as response:
        response.raise_for_status()
        if response.headers.get("content-length", "").isdigit() and int(response.headers["content-length"]) > limit:
            raise OverflowError("Download exceeds the size limit.")
        buffer = bytearray()
        for chunk in response.iter_bytes():
            if deadline is not None and time.monotonic() > deadline:
                raise httpx.ReadTimeout("The PDF download exceeded 30 seconds.")
            buffer.extend(chunk)
            if len(buffer) > limit:
                raise OverflowError("Download exceeds the size limit.")
        return bytes(buffer)


def fetch_arxiv(identifier: str) -> bytes:
    canonical = f"https://arxiv.org/pdf/{identifier}"
    limit = 50 * 1024 * 1024
    deadline = time.monotonic() + 30
    with httpx.Client(timeout=30, follow_redirects=False) as client:
        try:
            return download(client, canonical + ".pdf", limit, deadline)
        except httpx.HTTPStatusError as exc:
            response = exc.response
            if not response.is_redirect or response.headers.get("location") not in (canonical, f"/pdf/{identifier}"):
                raise
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise httpx.ReadTimeout("The PDF download exceeded 30 seconds.") from exc
            client.timeout = httpx.Timeout(remaining)
            return download(client, canonical, limit, deadline)


def mineru_output(source: Path, destination: Path, mode: str, token: str = "") -> Path:
    destination.mkdir()
    if mode == "local":
        executable = shutil.which("mineru")
        if not executable:
            raise ValueError("MinerU CLI was not found on the backend PATH.")
        try:
            subprocess.run([executable, "-p", str(source), "-o", str(destination)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=900)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            raise ValueError("The local MinerU CLI failed or timed out.") from exc
    else:
        if not token:
            raise ValueError("Configure a MinerU API token.")
        cloud_mineru(source, destination, token)
    files = sorted(destination.rglob("*content_list.json"), key=lambda path: len(path.parts))
    if not files:
        raise ValueError("MinerU did not produce content_list.json. Use a compatible MinerU export.")
    return files[0].parent


def cloud_mineru(source: Path, destination: Path, token: str):
    headers = {"Authorization": f"Bearer {token}"}
    with httpx.Client(timeout=45, follow_redirects=False) as client:
        response = client.post(MINERU + "/file-urls/batch", headers=headers, json={
            "files": [{"name": "paper.pdf", "is_ocr": True}], "model_version": "vlm",
            "enable_formula": True, "enable_table": True,
        })
        response.raise_for_status()
        payload = response.json()
        if payload.get("code") != 0:
            raise ValueError("MinerU rejected the task. Check the configured token and quota.")
        batch = payload["data"]["batch_id"]
        upload_url = payload["data"]["file_urls"][0]
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", batch) or not upload_url.startswith("https://"):
            raise ValueError("MinerU returned an invalid upload task.")
        with source.open("rb") as pdf:
            length = source.stat().st_size
            client.put(upload_url, content=iter(lambda: pdf.read(1024 * 1024), b""),
                       headers={"Content-Length": str(length)}).raise_for_status()
        deadline = time.monotonic() + 600
        while time.monotonic() < deadline:
            response = client.get(f"{MINERU}/extract-results/batch/{batch}", headers=headers)
            response.raise_for_status()
            tasks = response.json().get("data", {}).get("extract_result", [])
            if tasks and tasks[0].get("state") == "failed":
                raise ValueError("MinerU could not parse this PDF.")
            if tasks and tasks[0].get("state") == "done":
                url = tasks[0]["full_zip_url"]
                if not url.startswith("https://"):
                    raise ValueError("MinerU returned an invalid result URL.")
                archive = download(client, url, 200 * 1024 * 1024)
                break
            time.sleep(3)
        else:
            raise ValueError("MinerU did not finish within 10 minutes.")
    with zipfile.ZipFile(io.BytesIO(archive)) as result:
        if sum(info.file_size for info in result.infolist()) > 400 * 1024 * 1024:
            raise ValueError("The extracted MinerU result exceeds the size limit.")
        for info in result.infolist():
            path = PurePosixPath(info.filename)
            if info.is_dir() or path.is_absolute() or any(part == ".." or ":" in part or "\\" in part for part in path.parts):
                continue
            output = destination.joinpath(*path.parts)
            output.parent.mkdir(parents=True, exist_ok=True)
            with result.open(info) as raw, output.open("wb") as file:
                shutil.copyfileobj(raw, file)
