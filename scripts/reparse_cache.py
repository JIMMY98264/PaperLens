"""Rebuild native PDF extraction in place while retaining the original papers and notes."""
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.llm import offline_mindmap
from backend.main import DATA, PAPERS, atomic_text, read, save
from backend.parser import parse_pdf


def migrate():
    for path in sorted(PAPERS.glob("*/paper.json")):
        paper = read(path.parent.name)
        folder = path.parent
        if paper.parser_engine != "pymupdf" or not paper.has_pdf or paper.page_sizes:
            continue
        with tempfile.TemporaryDirectory(dir=DATA, ignore_cleanup_errors=True) as temporary:
            stage = Path(temporary)
            fresh = parse_pdf(folder / "original.pdf", paper.paper_id, stage, paper.source_filename)
            fresh.notes = paper.notes
            fresh.annotations = paper.annotations
            fresh.ai_summary = paper.ai_summary
            fresh.mindmap_markdown = offline_mindmap(fresh)
            previous = folder / "paper.v1.json"
            if not previous.exists():
                atomic_text(previous, path.read_text(encoding="utf-8"))
            assets = folder / "assets" / "v2"
            assets.mkdir(parents=True, exist_ok=True)
            for path_in_stage in (stage / "assets").iterdir():
                path_in_stage.replace(assets / path_in_stage.name)
            for anchor in fresh.anchors.values():
                anchor.image_url = anchor.image_url.replace("/assets/", "/assets/v2/")
            save(folder, fresh)
            print(f"Reparsed {paper.paper_id}: {fresh.page_count} pages, {len(fresh.sections)} sections")


if __name__ == "__main__":
    migrate()
