"""Build a portable copy of the cached paper library, omitting personal notes."""
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.demo import make_demo
from backend.llm import offline_mindmap
from backend.models import PaperDocument
from backend.parser import parse_pdf
from backend.research import locate_ideas, offline_digest, offline_summary


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def export_paper(paper, folder, output):
    target = output / paper.paper_id
    target.mkdir()
    paper.notes = ""
    paper.annotations = []
    paper.ai_summary = paper.ai_summary or offline_summary(paper)
    fallback = offline_digest(paper)
    paper.digests = {"zh:offline:v2": fallback, "en:offline:v2": fallback}
    for anchor in paper.anchors.values():
        if not anchor.image_url:
            continue
        relative = anchor.image_url.removeprefix(f"/static/papers/{paper.paper_id}/")
        source = (folder / relative).resolve()
        if not source.is_relative_to(folder.resolve()) or not source.is_file():
            raise ValueError(f"Missing demo asset: {paper.paper_id}/{relative}")
        asset = target / relative
        asset.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, asset)
        anchor.image_url = relative
    original = folder / "original.pdf"
    if paper.ai_summary.idea_highlights is None:
        paper.ai_summary.idea_highlights = locate_ideas(paper, original)
    if paper.has_pdf and original.exists():
        pages = target / "pages"
        pages.mkdir()
        with fitz.open(original) as pdf:
            paper.page_sizes = [(page.rect.width, page.rect.height) for page in pdf]
            for page in pdf:
                cached = folder / "pages-180" / f"{page.number + 1}.png"
                image = pages / f"{page.number + 1}.png"
                if cached.is_file():
                    shutil.copyfile(cached, image)
                else:
                    page.get_pixmap(dpi=180, alpha=False).save(image)
    else:
        paper.has_pdf = False
    write_json(target / "paper.json", paper.model_dump())
    fields = ("paper_id", "title", "source_filename", "page_count", "parser_engine")
    return {name: getattr(paper, name) for name in fields}


def build():
    data = Path(os.environ.get("PAPERLENS_DATA_DIR", ROOT / "data")).resolve()
    public = ROOT / "frontend" / "public"
    public.mkdir(exist_ok=True)
    target = public / "demo"
    if target.is_symlink():
        raise ValueError("The generated demo folder must be owned by this checkout.")
    selected = {x.strip() for x in os.environ.get("PAPERLENS_DEMO_IDS", "").split(",") if x.strip()}
    with tempfile.TemporaryDirectory(dir=ROOT, ignore_cleanup_errors=True) as temporary:
        staging = Path(temporary)
        output = staging / "demo"
        output.mkdir()
        items = []
        for path in sorted((data / "papers").glob("*/paper.json"), key=lambda value: value.parent.name != "paperlens-demo"):
            if selected and path.parent.name not in selected:
                continue
            paper = PaperDocument.model_validate_json(path.read_bytes())
            if paper.paper_id != path.parent.name:
                raise ValueError(f"Mismatched paper ID in {path}")
            items.append(export_paper(paper, path.parent, output))
        missing = selected - {item["paper_id"] for item in items} - {"paperlens-demo"}
        if missing:
            raise ValueError(f"Unknown cached paper IDs: {sorted(missing)}")
        if not items:
            demo = staging / "sample"
            demo.mkdir()
            make_demo(demo / "original.pdf")
            sample = parse_pdf(demo / "original.pdf", "paperlens-demo", demo, "paperlens-demo.pdf")
            sample.mindmap_markdown = offline_mindmap(sample)
            items.append(export_paper(sample, demo, output))
        write_json(output / "index.json", items)
        previous = staging / "previous"
        if target.exists():
            target.rename(previous)
        try:
            output.rename(target)
        except OSError:
            if previous.exists():
                previous.rename(target)
            raise
    print(f"Exported {len(items)} paper(s) to {target}")


if __name__ == "__main__":
    build()
