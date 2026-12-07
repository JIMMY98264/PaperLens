import json
import re
from pathlib import Path

import pymupdf as fitz

from .models import Anchor, PaperBuilder, PaperDocument
from .parser import NAMED, NUMBERED
from .references import CAPTION, EQUATION_END, key_for, label_for, link_references


def caption_text(value) -> str:
    if isinstance(value, list):
        return " ".join(str(part) for part in value)
    return str(value or "")


def load_mineru(folder: Path, paper_id: str, output: Path, filename: str | None = None) -> PaperDocument:
    lists = sorted(folder.glob("*content_list.json"), key=lambda path: path.name != "content_list.json")
    if not lists:
        raise ValueError("Select a MinerU folder containing content_list.json and its images.")
    items = json.loads(lists[0].read_text(encoding="utf-8-sig"))
    if not isinstance(items, list) or not items or not all(isinstance(item, dict) for item in items):
        raise ValueError("MinerU content_list.json must contain a nonempty list of content objects.")
    folder = folder.resolve()
    assets = output / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    title_index = next((i for i, obj in enumerate(items) if obj.get("type") == "text"
                        and obj.get("text_level") == 1 and obj.get("text")
                        and not NAMED.fullmatch(obj["text"].strip()) and not NUMBERED.match(obj["text"])), None)
    if title_index is not None and (items[title_index].get("page_idx", 0) != 0 or title_index > 4):
        title_index = None
    title = items[title_index]["text"] if title_index is not None else (filename or folder.name)
    builder = PaperBuilder(title)
    anchors = {}
    counts = {"figure": 0, "table": 0, "equation": 0}
    reserved = set()
    for obj in items:
        value = caption_text(obj.get("img_caption") or obj.get("image_caption") or obj.get("table_caption"))
        match = CAPTION.match(value.strip())
        if match:
            reserved.add(key_for(match["kind"], match["number"]))
        equation = EQUATION_END.search(str(obj.get("text", "")).strip().rstrip("$").strip())
        latex_number = re.search(r"\\tag\{(\d+[a-z]?)\}", str(obj.get("text", "")))
        if obj.get("type") == "equation" and (equation or latex_number):
            reserved.add(key_for("eq", (latex_number or equation)[1]))
    page_count = 1
    for index, obj in enumerate(items):
        page = max(1, int(obj.get("page_idx", 0)) + 1)
        page_count = max(page_count, page)
        if index == title_index:
            continue
        kind = obj.get("type")
        text = caption_text(obj.get("text")).strip()
        if kind == "text" and text:
            if obj.get("text_level", 0) or NAMED.fullmatch(text):
                builder.heading(text, page)
            else:
                builder.paragraph(text, page)
            continue
        if kind == "list":
            for line in obj.get("list_items", []):
                builder.paragraph(caption_text(line), page)
            continue
        anchor_type = {"image": "figure", "table": "table", "equation": "equation"}.get(kind)
        if not anchor_type:
            continue
        counts[anchor_type] += 1
        caption = caption_text(obj.get("img_caption") or obj.get("image_caption") or obj.get("table_caption") or text)
        footer = caption_text(obj.get("img_footnote") or obj.get("table_footnote"))
        match = CAPTION.match(caption.strip())
        equation = EQUATION_END.search(text.rstrip("$").strip()) if kind == "equation" else None
        latex_number = re.search(r"\\tag\{(\d+[a-z]?)\}", text) if kind == "equation" else None
        prefix = {"figure": "fig", "table": "table", "equation": "eq"}[anchor_type]
        if match:
            key = key_for(match["kind"], match["number"])
        elif latex_number or equation:
            key = key_for("Eq", (latex_number or equation)[1])
        else:
            key = f"{prefix}:{counts[anchor_type]}"
            while key in reserved or key in anchors:
                counts[anchor_type] += 1
                key = f"{prefix}:{counts[anchor_type]}"
        if key in anchors:
            continue
        label = label_for(key)
        for raw_path in (obj.get("img_path"), obj.get("image_path")):
            if not raw_path:
                continue
            image = (folder / str(raw_path).replace("\\", "/")).resolve()
            if not image.is_relative_to(folder) or not image.is_file():
                continue
            image_name = key.replace(":", "_") + ".png"
            try:
                pixmap = fitz.Pixmap(str(image))
                if pixmap.colorspace and pixmap.colorspace.n > 3:
                    pixmap = fitz.Pixmap(fitz.csRGB, pixmap)
                pixmap.save(assets / image_name)
            except (RuntimeError, ValueError):
                continue
            anchors[key] = Anchor(type=anchor_type, label=label, caption="\n".join(filter(None, [caption, footer])) or label,
                                  page=page, image_url=f"/static/papers/{paper_id}/assets/{image_name}")
            break
        else:
            # Preserve authored formula/table text when the export does not include a crop.
            body = caption_text(obj.get("table_body"))
            if match:
                caption = match["caption"]
            if kind == "equation" and text:
                formula = text.removeprefix("$$").removesuffix("$$").strip()
                anchors[key] = Anchor(type="equation", label=label, caption=label, page=page, latex=formula)
                builder.paragraph(text, page, latex=formula)
            elif caption or body:
                builder.paragraph("\n".join(filter(None, [caption, body])), page)
    if not builder.sections and not anchors:
        raise ValueError("No supported text or images were found in this MinerU export.")
    paper = PaperDocument(paper_id=paper_id, title=title, source_filename=filename or lists[0].name,
                          page_count=page_count, parser_engine="mineru", sections=builder.sections, anchors=anchors)
    link_references(paper)
    return paper
