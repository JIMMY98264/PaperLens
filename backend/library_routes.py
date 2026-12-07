from typing import Literal
from urllib.parse import quote

import httpx
from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from . import library, research
from .models import PaperDocument, PaperLink, PaperMetadata

router = APIRouter(prefix="/api/papers")


def _all_papers() -> list[PaperDocument]:
    from .main import LOCK, PAPERS, read

    items: list[PaperDocument] = []
    with LOCK:
        for folder in PAPERS.iterdir():
            try:
                items.append(read(folder.name))
            except HTTPException:
                continue
    return items


class LibrarySearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    tags: list[str] = Field(default_factory=list)
    limit: int = Field(default=12, ge=1, le=30)
    semantic: bool = True
    settings: research.LLMSettings = Field(default_factory=research.LLMSettings)


class LibraryUpdateRequest(BaseModel):
    tags: list[str] | None = None
    folder: str | None = None
    links: list[PaperLink] | None = None
    metadata: PaperMetadata | None = None


class PaperLinkRequest(BaseModel):
    target_id: str = Field(min_length=1, max_length=40)
    label: str = Field(default="", max_length=40)


class BibtexImportRequest(BaseModel):
    bibtex: str = Field(min_length=5, max_length=500000)


class ZoteroSyncRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=40)
    api_key: str = Field(min_length=1, max_length=200)
    library_type: Literal["users", "groups"] = "users"
    direction: Literal["both", "pull", "push"] = "both"
    paper_id: str | None = None


@router.get("/graph")
def paper_graph():
    return library.build_paper_graph(_all_papers())


@router.post("/search")
async def search_library(request: LibrarySearchRequest):
    papers = _all_papers()
    return await library.cross_paper_search(
        papers,
        request.query,
        tags=request.tags,
        limit=request.limit,
        semantic=request.semantic,
        settings=request.settings,
    )


@router.get("/export/bibtex")
def export_library_bibtex(tag: str | None = None):
    papers = _all_papers()
    if tag and tag.strip():
        wanted = tag.strip().casefold()
        papers = [p for p in papers if any(t.casefold() == wanted for t in p.tags)]
    papers.sort(key=lambda p: p.title.casefold())
    content = "\n\n".join(library.format_bibtex(p) for p in papers)
    filename = "PaperLens_library.bib"
    return Response(
        content,
        media_type="application/x-bibtex; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename=\"{filename}\""},
    )


@router.post("/import/bibtex")
def import_bibtex(request: BibtexImportRequest):
    from .main import LOCK, PAPERS, atomic_text

    entries = library.parse_bibtex_entries(request.bibtex)
    if not entries:
        raise HTTPException(422, "No valid BibTeX entries found.")
    papers = _all_papers()
    matched_ids: list[str] = []
    unmatched_titles: list[str] = []
    with LOCK:
        for entry in entries:
            hit = library.match_paper(
                papers,
                doi=entry["doi"],
                arxiv_id=entry["arxiv_id"],
                title=entry["title"],
            )
            if hit is None:
                unmatched_titles.append(entry["title"])
                continue
            meta = library.infer_metadata(hit)
            if entry["authors"]:
                meta.authors = entry["authors"]
            if entry["year"]:
                meta.year = entry["year"]
            if entry["venue"]:
                meta.venue = entry["venue"]
            if entry["doi"]:
                meta.doi = entry["doi"]
            if entry["arxiv_id"]:
                meta.arxiv_id = entry["arxiv_id"]
            if entry["url"]:
                meta.url = entry["url"]
            if entry["bibtex_key"]:
                meta.bibtex_key = entry["bibtex_key"]
            hit.metadata = meta
            if entry["tags"]:
                hit.tags = library.normalize_tags([*hit.tags, *entry["tags"]])
            atomic_text(PAPERS / hit.paper_id / "paper.json", hit.model_dump_json(indent=2))
            if hit.paper_id not in matched_ids:
                matched_ids.append(hit.paper_id)
    return {
        "parsed": len(entries),
        "updated": len(matched_ids),
        "matched_ids": matched_ids,
        "unmatched_titles": unmatched_titles[:20],
    }


@router.post("/zotero/sync")
async def zotero_sync(request: ZoteroSyncRequest):
    from .main import LOCK, PAPERS, atomic_text

    papers = _all_papers()
    try:
        result = await library.sync_with_zotero(
            papers,
            user_id=request.user_id,
            api_key=request.api_key,
            library_type=request.library_type,
            direction=request.direction,
            paper_id=request.paper_id,
        )
    except PermissionError as exc:
        raise HTTPException(401, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(502, f"Zotero API request failed: {exc}") from exc

    updated_ids: list[str] = []
    with LOCK:
        for paper in result.pop("updated_papers", []):
            atomic_text(PAPERS / paper.paper_id / "paper.json", paper.model_dump_json(indent=2))
            updated_ids.append(paper.paper_id)
    result["updated_ids"] = updated_ids
    return result


@router.patch("/{paper_id}/library")
def update_paper_library(paper_id: str, request: LibraryUpdateRequest):
    from .main import LOCK, PAPERS, atomic_text, read

    valid_ids = {p.paper_id for p in _all_papers()}
    with LOCK:
        paper = read(paper_id)
        if request.tags is not None:
            paper.tags = library.normalize_tags(request.tags)
        if request.folder is not None:
            paper.folder = library.normalize_folder(request.folder)
        if request.links is not None:
            paper.links = library.normalize_links(request.links, paper_id, valid_ids)
        if request.metadata is not None:
            paper.metadata = request.metadata
        atomic_text(PAPERS / paper_id / "paper.json", paper.model_dump_json(indent=2))
        return {
            "paper_id": paper.paper_id,
            "tags": paper.tags,
            "folder": paper.folder,
            "links": [link.model_dump() for link in paper.links],
            "metadata": library.infer_metadata(paper).model_dump(),
        }


@router.post("/{paper_id}/links")
def upsert_paper_link(paper_id: str, request: PaperLinkRequest):
    from .main import LOCK, PAPERS, atomic_text, read

    valid_ids = {p.paper_id for p in _all_papers()}
    if request.target_id not in valid_ids or request.target_id == paper_id:
        raise HTTPException(422, "Choose another valid paper in the library.")
    with LOCK:
        paper = read(paper_id)
        updated = [link for link in paper.links if link.target_id != request.target_id]
        updated.append(PaperLink(target_id=request.target_id, label=" ".join(request.label.split()).strip()[:40]))
        paper.links = library.normalize_links(updated, paper_id, valid_ids)
        atomic_text(PAPERS / paper_id / "paper.json", paper.model_dump_json(indent=2))
        return {"paper_id": paper.paper_id, "links": [link.model_dump() for link in paper.links]}


@router.delete("/{paper_id}/links/{target_id}")
def delete_paper_link(paper_id: str, target_id: str):
    from .main import LOCK, PAPERS, atomic_text, read

    with LOCK:
        paper = read(paper_id)
        paper.links = [link for link in paper.links if link.target_id != target_id]
        atomic_text(PAPERS / paper_id / "paper.json", paper.model_dump_json(indent=2))
        return {"paper_id": paper.paper_id, "links": [link.model_dump() for link in paper.links]}


@router.get("/{paper_id}/export/bibtex")
def export_paper_bibtex(paper_id: str):
    from .main import export_filename, read

    paper = read(paper_id)
    content = library.format_bibtex(paper)
    filename = quote(export_filename(paper.title) + ".bib", safe="")
    return Response(
        content,
        media_type="application/x-bibtex; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}"},
    )
