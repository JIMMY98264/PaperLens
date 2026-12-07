import html
import json
import math
import re
from collections import Counter
from typing import Any

import httpx

from . import research
from .models import PaperDocument, PaperLink, PaperMetadata

ARXIV_RE = re.compile(r"\b(?:arXiv:\s*)?(\d{4}\.\d{4,5}(?:v\d+)?)\b", re.I)
DOI_RE = re.compile(r"\b(10\.\d{4,9}/[-._;()/:A-Z0-9]+)\b", re.I)
YEAR_RE = re.compile(r"\b(19[89]\d|20[0-3]\d)\b")
ZOTERO_API = "https://api.zotero.org"


def normalize_tags(tags: list[str]) -> list[str]:
    seen = set()
    cleaned: list[str] = []
    for raw in tags:
        value = " ".join(str(raw).split()).strip()[:32]
        if not value:
            continue
        key = value.casefold()
        if key not in seen:
            seen.add(key)
            cleaned.append(value)
        if len(cleaned) >= 20:
            break
    return cleaned


def normalize_folder(folder: str) -> str:
    raw = (folder or "").replace("\\", "/").strip()
    parts = [
        " ".join(seg.split()).strip()[:28]
        for seg in raw.split("/")
        if seg.strip() and seg.strip() not in (".", "..")
    ]
    return "/".join(parts[:3])


def normalize_links(links: list[PaperLink], self_id: str, valid_ids: set[str]) -> list[PaperLink]:
    seen = set()
    out: list[PaperLink] = []
    for item in links:
        tid = (item.target_id or "").strip()
        if not tid or tid == self_id or tid not in valid_ids or tid in seen:
            continue
        seen.add(tid)
        out.append(PaperLink(target_id=tid, label=" ".join((item.label or "").split()).strip()[:40]))
    return out


WIKILINK_RE = re.compile(r"\[\[([^\[\]]{2,160})\]\]")


def build_paper_graph(papers: list[PaperDocument]) -> dict[str, Any]:
    """Build an Obsidian-style directed knowledge graph (manual links + [[wikilinks]] + auto-citations)."""
    by_id = {p.paper_id: p for p in papers}
    edge_map: dict[tuple[str, str], dict[str, Any]] = {}
    degree: Counter[str] = Counter()

    def add_edge(src: str, dst: str, label: str, kind: str):
        if src == dst or src not in by_id or dst not in by_id:
            return
        key = (src, dst)
        existing = edge_map.get(key)
        # Priority: manual > wikilink > citation
        rank = {"manual": 3, "wikilink": 2, "citation": 1}
        if existing and rank[existing["kind"]] >= rank[kind]:
            return
        edge_map[key] = {"source": src, "target": dst, "label": label, "kind": kind}

    # 1. Explicit manual directed links
    for p in papers:
        for link in p.links:
            add_edge(p.paper_id, link.target_id, link.label or "关联", "manual")

    # 2. Obsidian-style [[Title]] wikilinks in notes & annotation comments
    for p in papers:
        note_blob = p.notes + "\n" + "\n".join(a.comment for a in p.annotations if a.comment)
        for ref in WIKILINK_RE.findall(note_blob):
            target = match_paper(papers, title=ref, arxiv_id=ref)
            if target and target.paper_id != p.paper_id:
                add_edge(p.paper_id, target.paper_id, "笔记引用", "wikilink")

    # 3. Auto-detected cross-paper citations (title or arXiv ID mentioned in body/references)
    meta_map = {p.paper_id: infer_metadata(p) for p in papers}
    for src in papers:
        body = " ".join(par.text for sec in src.sections for par in sec.paragraphs).casefold()
        if not body:
            continue
        for dst in papers:
            if dst.paper_id == src.paper_id:
                continue
            aid = meta_map[dst.paper_id].arxiv_id.strip().casefold()
            aid_base = re.sub(r"v\d+$", "", aid)
            title_lc = " ".join(dst.title.split()).casefold()
            if (aid_base and len(aid_base) >= 9 and aid_base in body) or (len(title_lc) >= 18 and title_lc in body):
                add_edge(src.paper_id, dst.paper_id, "引用", "citation")

    edges = list(edge_map.values())
    for e in edges:
        degree[e["source"]] += 1
        degree[e["target"]] += 1

    folders = sorted({p.folder for p in papers if p.folder})
    nodes = [
        {
            "id": p.paper_id,
            "title": p.title,
            "folder": p.folder,
            "tags": p.tags,
            "page_count": p.page_count,
            "annotation_count": len(p.annotations),
            "degree": degree[p.paper_id],
        }
        for p in sorted(papers, key=lambda item: item.title.casefold())
    ]
    return {"nodes": nodes, "edges": edges, "folders": folders}


def infer_metadata(paper: PaperDocument) -> PaperMetadata:
    """Fill blank bibliographic fields deterministically from filename and first-page text."""
    meta = paper.metadata.model_copy(deep=True)
    front_text = " ".join(
        p.text for section in paper.sections[:3] for p in section.paragraphs if p.page <= 2
    )[:4000]
    if not meta.arxiv_id:
        for source in (paper.source_filename, front_text):
            match = ARXIV_RE.search(source)
            if match:
                meta.arxiv_id = match.group(1)
                break
    if not meta.doi:
        match = DOI_RE.search(front_text)
        if match:
            meta.doi = match.group(1).rstrip(".,;)")
    if not meta.year:
        if meta.arxiv_id and len(meta.arxiv_id) >= 4 and meta.arxiv_id[:2].isdigit():
            meta.year = "20" + meta.arxiv_id[:2]
        else:
            match = YEAR_RE.search(front_text)
            if match:
                meta.year = match.group(1)
    if not meta.url and meta.arxiv_id:
        meta.url = f"https://arxiv.org/abs/{meta.arxiv_id}"
    if not meta.bibtex_key:
        meta.bibtex_key = make_bibtex_key(paper.title, meta)
    return meta


def make_bibtex_key(title: str, meta: PaperMetadata) -> str:
    first_author = ""
    if meta.authors:
        tokens = re.findall(r"[A-Za-z]+", meta.authors[0])
        first_author = (tokens[-1] if tokens else "paper").lower()
    else:
        first_author = "paper"
    year = meta.year if re.fullmatch(r"\d{4}", meta.year or "") else ""
    words = [w.lower() for w in re.findall(r"[A-Za-z]{3,}", title) if w.lower() not in {"the", "and", "for", "with", "from", "using"}]
    slug = words[0] if words else "work"
    key = re.sub(r"[^a-z0-9]", "", f"{first_author}{year}{slug}")
    return key or "paperlens2026"


def _bib_escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").strip()


def format_bibtex(paper: PaperDocument) -> str:
    meta = infer_metadata(paper)
    key = re.sub(r"[^A-Za-z0-9_:-]", "", meta.bibtex_key or make_bibtex_key(paper.title, meta)) or "paperlens"
    venue = meta.venue.strip()
    if venue and re.search(r"proc|conf|symp|workshop|neurips|icml|iclr|cvpr|acl|emnlp|aaai|rtss|dac|rtas|emsoft", venue, re.I):
        entry_type = "inproceedings"
        venue_field = "booktitle"
    elif venue:
        entry_type = "article"
        venue_field = "journal"
    else:
        entry_type = "misc"
        venue_field = ""

    fields: list[tuple[str, str]] = [("title", "{" + _bib_escape(paper.title) + "}")]
    if meta.authors:
        fields.append(("author", " and ".join(_bib_escape(a) for a in meta.authors if a.strip())))
    if meta.year:
        fields.append(("year", _bib_escape(meta.year)))
    if venue_field and venue:
        fields.append((venue_field, _bib_escape(venue)))
    if meta.doi:
        fields.append(("doi", _bib_escape(meta.doi)))
    if meta.arxiv_id:
        fields.append(("eprint", _bib_escape(meta.arxiv_id)))
        fields.append(("archivePrefix", "arXiv"))
    if meta.url:
        fields.append(("url", _bib_escape(meta.url)))
    if paper.tags:
        fields.append(("keywords", ", ".join(_bib_escape(t) for t in paper.tags)))
    if paper.ai_summary and paper.ai_summary.tldr:
        fields.append(("note", _bib_escape(paper.ai_summary.tldr[:280])))

    body = ",\n".join(f"  {name} = {{{value}}}" for name, value in fields)
    return f"@{entry_type}{{{key},\n{body}\n}}"


def parse_bibtex_entries(bibtex_text: str) -> list[dict[str, Any]]:
    """Lightweight, dependency-free BibTeX parser for importing metadata and tags."""
    entries: list[dict[str, Any]] = []
    pattern = re.compile(r"@(\w+)\s*\{\s*([^,\s]+)\s*,", re.I)
    matches = list(pattern.finditer(bibtex_text))
    for idx, match in enumerate(matches):
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(bibtex_text)
        chunk = bibtex_text[start:end]
        fields: dict[str, str] = {}
        pos = 0
        while pos < len(chunk):
            field_match = re.search(r"([A-Za-z][A-Za-z0-9_-]*)\s*=\s*", chunk[pos:])
            if not field_match:
                break
            name = field_match.group(1).lower()
            cursor = pos + field_match.end()
            while cursor < len(chunk) and chunk[cursor].isspace():
                cursor += 1
            if cursor >= len(chunk):
                break
            if chunk[cursor] == "{":
                depth = 1
                val_start = cursor + 1
                cursor += 1
                while cursor < len(chunk) and depth > 0:
                    if chunk[cursor] == "{" and chunk[cursor - 1] != "\\":
                        depth += 1
                    elif chunk[cursor] == "}" and chunk[cursor - 1] != "\\":
                        depth -= 1
                    cursor += 1
                raw_val = chunk[val_start:max(val_start, cursor - 1)]
            elif chunk[cursor] == '"':
                val_start = cursor + 1
                cursor += 1
                while cursor < len(chunk) and not (chunk[cursor] == '"' and chunk[cursor - 1] != "\\"):
                    cursor += 1
                raw_val = chunk[val_start:cursor]
                cursor += 1
            else:
                val_start = cursor
                while cursor < len(chunk) and chunk[cursor] not in ",}\n":
                    cursor += 1
                raw_val = chunk[val_start:cursor]
            cleaned = " ".join(re.sub(r"[{}]", "", raw_val).split())
            fields[name] = cleaned
            pos = cursor
        if fields.get("title"):
            authors = [a.strip() for a in re.split(r"\s+and\s+", fields.get("author", "")) if a.strip()]
            tags = [t.strip() for t in re.split(r"[,;]", fields.get("keywords", "")) if t.strip()]
            entries.append({
                "entry_type": match.group(1).lower(),
                "bibtex_key": match.group(2).strip(),
                "title": fields["title"],
                "authors": authors,
                "year": fields.get("year", ""),
                "venue": fields.get("booktitle") or fields.get("journal") or "",
                "doi": fields.get("doi", ""),
                "arxiv_id": fields.get("eprint", ""),
                "url": fields.get("url", ""),
                "tags": normalize_tags(tags),
            })
    return entries


def _norm_title(title: str) -> str:
    return re.sub(r"[^a-z0-9\u3400-\u9fff]+", "", (title or "").casefold())


def match_paper(papers: list[PaperDocument], *, zotero_key: str = "", doi: str = "", arxiv_id: str = "", title: str = "") -> PaperDocument | None:
    if zotero_key:
        hit = next((p for p in papers if p.metadata.zotero_key == zotero_key), None)
        if hit:
            return hit
    norm_doi = doi.strip().casefold()
    if norm_doi:
        hit = next((p for p in papers if infer_metadata(p).doi.strip().casefold() == norm_doi), None)
        if hit:
            return hit
    norm_arxiv = re.sub(r"v\d+$", "", arxiv_id.strip().casefold())
    if norm_arxiv:
        hit = next((p for p in papers if re.sub(r"v\d+$", "", infer_metadata(p).arxiv_id.strip().casefold()) == norm_arxiv), None)
        if hit:
            return hit
    target_title = _norm_title(title)
    if target_title and len(target_title) >= 6:
        for p in papers:
            cand = _norm_title(p.title)
            if cand == target_title or (len(cand) >= 12 and (cand in target_title or target_title in cand)):
                return p
    return None


def _tokenize(text: str) -> list[str]:
    return research.terms(text)


async def cross_paper_search(
    papers: list[PaperDocument],
    query: str,
    *,
    tags: list[str] = (),
    limit: int = 12,
    semantic: bool = True,
    settings: research.LLMSettings | None = None,
) -> dict[str, Any]:
    cleaned_query = " ".join(query.split()).strip()
    if not cleaned_query:
        return {"query": "", "mode": "offline", "answer": None, "hits": [], "searched_papers": 0}

    wanted_tags = {t.casefold() for t in normalize_tags(list(tags))}
    filtered = [
        p for p in papers
        if not wanted_tags or wanted_tags.issubset({t.casefold() for t in p.tags})
    ]
    if not filtered:
        return {"query": cleaned_query, "mode": "offline", "answer": None, "hits": [], "searched_papers": 0}

    llm_settings = settings or research.LLMSettings()
    has_llm = semantic and bool(research.provider_settings(llm_settings)[0])
    expanded_terms: list[str] = []
    if has_llm:
        try:
            exp = research.parse_json(await research.complete(
                llm_settings,
                "Generate concise bilingual search keywords (both English and Chinese academic equivalents/synonyms) "
                "for cross-paper scholarly retrieval. Return a JSON object {\"keywords\": [string, ...]} with 6-10 short terms.",
                json.dumps({"query": cleaned_query}, ensure_ascii=False),
                max_tokens=220,
            ))
            if isinstance(exp, dict) and isinstance(exp.get("keywords"), list):
                expanded_terms = [str(k).strip() for k in exp["keywords"] if isinstance(k, str) and k.strip()][:10]
        except research.ProviderError:
            has_llm = False

    combined_query = cleaned_query + (" " + " ".join(expanded_terms) if expanded_terms else "")
    query_tokens = set(_tokenize(combined_query))
    exact_tokens = set(_tokenize(cleaned_query))

    docs: list[dict[str, Any]] = []
    for paper in filtered:
        tag_text = " ".join(paper.tags)
        if paper.ai_summary and paper.ai_summary.tldr:
            summary_text = " ".join(filter(None, [
                paper.ai_summary.tldr,
                paper.ai_summary.background,
                " ".join(paper.ai_summary.method_points),
                paper.ai_summary.results,
            ]))
            docs.append({
                "paper": paper, "kind": "summary", "section_id": paper.sections[0].id if paper.sections else "",
                "section_title": "AI 导读摘要", "paragraph_id": "", "page": 1,
                "text": summary_text, "tokens": _tokenize(f"{paper.title} {tag_text} {summary_text}"),
            })
        for ann in paper.annotations:
            ann_text = " ".join(filter(None, [ann.quote, ann.translation, ann.comment]))
            if ann_text:
                docs.append({
                    "paper": paper, "kind": "annotation", "section_id": ann.section_id,
                    "section_title": "批注笔记", "paragraph_id": ann.paragraph_id, "page": ann.page,
                    "text": ann_text, "tokens": _tokenize(f"{paper.title} {tag_text} {ann_text}"),
                })
        for section in paper.sections:
            for paragraph in section.paragraphs:
                if not paragraph.text.strip():
                    continue
                docs.append({
                    "paper": paper, "kind": "passage", "section_id": section.id,
                    "section_title": section.title, "paragraph_id": paragraph.id, "page": paragraph.page,
                    "text": paragraph.text, "tokens": _tokenize(f"{paper.title} {section.title} {tag_text} {paragraph.text}"),
                })

    if not docs or not query_tokens:
        return {"query": cleaned_query, "mode": "offline", "answer": None, "hits": [], "searched_papers": len(filtered)}

    avg_len = sum(len(d["tokens"]) for d in docs) / max(1, len(docs))
    df: Counter[str] = Counter()
    for d in docs:
        for tok in set(d["tokens"]):
            if tok in query_tokens:
                df[tok] += 1

    scored: list[tuple[float, dict[str, Any]]] = []
    n_docs = len(docs)
    for d in docs:
        counts = Counter(d["tokens"])
        length = len(d["tokens"]) or 1
        score = 0.0
        for tok in query_tokens:
            tf = counts.get(tok, 0)
            if not tf:
                continue
            idf = math.log1p((n_docs - df[tok] + 0.5) / (df[tok] + 0.5))
            weight = 1.6 if tok in exact_tokens else 1.0
            score += weight * idf * (2.2 * tf) / (tf + 1.2 * (0.25 + 0.75 * length / avg_len))
        if score > 0:
            # Slight bonus for title/summary hits so top-level matches surface cleanly.
            if d["kind"] == "summary":
                score *= 1.15
            scored.append((score, d))

    scored.sort(key=lambda item: item[0], reverse=True)
    # Keep diversity across papers (up to 3 passages per paper in candidate pool).
    per_paper: Counter[str] = Counter()
    candidates: list[tuple[float, dict[str, Any]]] = []
    for score, doc in scored:
        pid = doc["paper"].paper_id
        if per_paper[pid] >= 3:
            continue
        per_paper[pid] += 1
        candidates.append((score, doc))
        if len(candidates) >= max(limit, 10):
            break

    hits = [
        {
            "id": f"h{idx}",
            "paper_id": d["paper"].paper_id,
            "paper_title": d["paper"].title,
            "tags": d["paper"].tags,
            "kind": d["kind"],
            "section_id": d["section_id"],
            "section_title": d["section_title"],
            "paragraph_id": d["paragraph_id"],
            "page": d["page"],
            "snippet": d["text"][:320],
            "score": round(score, 3),
            "reason": "",
        }
        for idx, (score, d) in enumerate(candidates[:limit])
    ]

    answer: str | None = None
    mode = "offline"
    if has_llm and hits:
        try:
            rerank_payload = {
                "query": cleaned_query,
                "passages": [
                    {
                        "id": h["id"],
                        "paper": h["paper_title"],
                        "page": h["page"],
                        "section": h["section_title"],
                        "text": h["snippet"],
                    }
                    for h in hits[:10]
                ],
            }
            reply = research.parse_json(await research.complete(
                llm_settings,
                "You are a scholarly multi-paper research assistant. Given a query and candidate passages from multiple "
                "papers, return ONE JSON object with: "
                "\"answer\" (a concise 2-3 sentence synthesis in the same language as the query comparing/citing the relevant papers, "
                "or empty string if none are relevant), "
                "and \"ranked\" (an array of {\"id\": string, \"reason\": string} ordered from most semantically relevant to least, "
                "with a short 1-sentence reason in the query language). Only cite provided passages.",
                json.dumps(rerank_payload, ensure_ascii=False),
                max_tokens=700,
            ))
            if isinstance(reply, dict):
                mode = "semantic"
                if isinstance(reply.get("answer"), str) and reply["answer"].strip():
                    answer = reply["answer"].strip()[:900]
                ranked = reply.get("ranked")
                if isinstance(ranked, list):
                    by_id = {h["id"]: h for h in hits}
                    ordered: list[dict[str, Any]] = []
                    seen_ids = set()
                    for item in ranked:
                        if not isinstance(item, dict):
                            continue
                        hid = item.get("id")
                        if hid in by_id and hid not in seen_ids:
                            seen_ids.add(hid)
                            row = dict(by_id[hid])
                            if isinstance(item.get("reason"), str):
                                row["reason"] = item["reason"].strip()[:200]
                            ordered.append(row)
                    for h in hits:
                        if h["id"] not in seen_ids:
                            ordered.append(h)
                    hits = ordered
        except research.ProviderError:
            mode = "offline"

    return {
        "query": cleaned_query,
        "mode": mode,
        "expanded_terms": expanded_terms,
        "answer": answer,
        "hits": hits[:limit],
        "searched_papers": len(filtered),
    }


def _zotero_headers(api_key: str) -> dict[str, str]:
    return {
        "Zotero-API-Version": "3",
        "Zotero-API-Key": api_key.strip(),
        "Content-Type": "application/json",
    }


def _paper_to_zotero_item(paper: PaperDocument) -> dict[str, Any]:
    meta = infer_metadata(paper)
    creators = []
    for author in meta.authors:
        parts = author.strip().split()
        if len(parts) >= 2:
            creators.append({"creatorType": "author", "firstName": " ".join(parts[:-1]), "lastName": parts[-1]})
        elif parts:
            creators.append({"creatorType": "author", "name": parts[0]})
    extra_lines = []
    if meta.arxiv_id:
        extra_lines.append(f"arXiv: {meta.arxiv_id}")
    extra_lines.append(f"PaperLens-ID: {paper.paper_id}")
    return {
        "itemType": "preprint" if meta.arxiv_id and not meta.venue else "journalArticle",
        "title": paper.title,
        "creators": creators,
        "date": meta.year,
        "DOI": meta.doi,
        "url": meta.url,
        "publicationTitle": meta.venue,
        "tags": [{"tag": t} for t in paper.tags],
        "extra": "\n".join(extra_lines),
    }


def _paper_to_zotero_note_html(paper: PaperDocument) -> str:
    blocks = [f"<h2>PaperLens 精读笔记 · {html.escape(paper.title)}</h2>"]
    if paper.ai_summary and paper.ai_summary.tldr:
        blocks.append(f"<p><strong>核心结论：</strong>{html.escape(paper.ai_summary.tldr)}</p>")
        if paper.ai_summary.method_points:
            items = "".join(f"<li>{html.escape(p)}</li>" for p in paper.ai_summary.method_points)
            blocks.append(f"<p><strong>核心方法：</strong></p><ul>{items}</ul>")
        if paper.ai_summary.results:
            blocks.append(f"<p><strong>实验结论：</strong>{html.escape(paper.ai_summary.results)}</p>")
    if paper.annotations:
        blocks.append("<h3>批注摘录</h3>")
        for ann in paper.annotations[:30]:
            parts = [f"<strong>[第 {ann.page} 页]</strong> {html.escape(ann.quote)}"]
            if ann.translation:
                parts.append(f"<br/><em>译文：</em>{html.escape(ann.translation)}")
            if ann.comment:
                parts.append(f"<br/><em>批注：</em>{html.escape(ann.comment)}")
            blocks.append("<p>" + "".join(parts) + "</p>")
    if paper.notes.strip():
        blocks.append(f"<h3>自由笔记</h3><pre>{html.escape(paper.notes[:8000])}</pre>")
    return "\n".join(blocks)


def _strip_html(text: str) -> str:
    return " ".join(re.sub(r"<[^>]+>", " ", html.unescape(text or "")).split())


async def sync_with_zotero(
    papers: list[PaperDocument],
    *,
    user_id: str,
    api_key: str,
    library_type: str = "users",
    direction: str = "both",
    paper_id: str | None = None,
) -> dict[str, Any]:
    uid = re.sub(r"[^0-9]", "", (user_id or "").strip())
    if not uid or not (api_key or "").strip():
        raise ValueError("Provide a numeric Zotero User/Group ID and Zotero API Key.")
    prefix = "groups" if library_type == "groups" else "users"
    base_url = f"{ZOTERO_API}/{prefix}/{uid}"
    headers = _zotero_headers(api_key)
    target_papers = [p for p in papers if not paper_id or p.paper_id == paper_id]

    pulled = 0
    pushed = 0
    created = 0
    updated_papers: list[PaperDocument] = []
    remote_arxiv_candidates: list[dict[str, str]] = []

    async with httpx.AsyncClient(timeout=25.0) as client:
        resp = await client.get(f"{base_url}/items", params={"limit": 100, "format": "json"}, headers=headers)
        if resp.status_code in (401, 403):
            raise PermissionError("Zotero API key rejected (HTTP 401/403). Check permissions.")
        if resp.status_code == 404:
            raise ValueError("Zotero User/Group ID not found (HTTP 404).")
        resp.raise_for_status()
        remote_items: list[dict[str, Any]] = resp.json()

        top_items = [item for item in remote_items if item.get("data", {}).get("itemType") not in {"attachment", "note"}]
        child_notes: dict[str, list[dict[str, Any]]] = {}
        for item in remote_items:
            data = item.get("data", {})
            if data.get("itemType") == "note" and data.get("parentItem"):
                child_notes.setdefault(data["parentItem"], []).append(item)

        # 1. PULL: Zotero -> PaperLens
        if direction in ("pull", "both"):
            for item in top_items:
                data = item.get("data", {})
                zkey = str(item.get("key") or data.get("key") or "")
                zver = int(item.get("version") or data.get("version") or 0)
                title = str(data.get("title") or "").strip()
                doi = str(data.get("DOI") or "").strip()
                extra = str(data.get("extra") or "")
                arxiv_match = ARXIV_RE.search(extra) or ARXIV_RE.search(str(data.get("url") or ""))
                aid = arxiv_match.group(1) if arxiv_match else ""
                matched = match_paper(target_papers, zotero_key=zkey, doi=doi, arxiv_id=aid, title=title)
                if matched is None:
                    if aid and title:
                        remote_arxiv_candidates.append({"title": title, "arxiv_id": aid, "zotero_key": zkey})
                    continue

                changed = False
                remote_tags = [t.get("tag", "") for t in data.get("tags", ()) if isinstance(t, dict)]
                merged_tags = normalize_tags([*matched.tags, *remote_tags])
                if merged_tags != matched.tags:
                    matched.tags = merged_tags
                    changed = True

                meta = infer_metadata(matched)
                creators = [
                    " ".join(filter(None, [c.get("firstName", ""), c.get("lastName", "")])).strip() or str(c.get("name", "")).strip()
                    for c in data.get("creators", ()) if isinstance(c, dict)
                ]
                creators = [c for c in creators if c]
                if creators and not meta.authors:
                    meta.authors = creators
                    changed = True
                date_match = YEAR_RE.search(str(data.get("date") or ""))
                if date_match and not meta.year:
                    meta.year = date_match.group(1)
                    changed = True
                venue = str(data.get("publicationTitle") or data.get("proceedingsTitle") or "").strip()
                if venue and not meta.venue:
                    meta.venue = venue
                    changed = True
                if doi and not meta.doi:
                    meta.doi = doi
                    changed = True
                if aid and not meta.arxiv_id:
                    meta.arxiv_id = aid
                    changed = True
                if data.get("url") and not meta.url:
                    meta.url = str(data["url"]).strip()
                    changed = True
                if meta.zotero_key != zkey or meta.zotero_version != zver:
                    meta.zotero_key = zkey
                    meta.zotero_version = zver
                    changed = True

                # Merge non-PaperLens Zotero child notes into PaperLens notes (non-destructive).
                for note_item in child_notes.get(zkey, ()):
                    raw_note = str(note_item.get("data", {}).get("note") or "")
                    if "PaperLens 精读笔记" in raw_note:
                        continue
                    plain = _strip_html(raw_note)
                    if plain and plain not in matched.notes:
                        matched.notes = (matched.notes.rstrip() + "\n\n### Zotero Note\n" + plain).strip()
                        changed = True

                if changed:
                    matched.metadata = meta
                    pulled += 1
                    if matched not in updated_papers:
                        updated_papers.append(matched)

        # 2. PUSH: PaperLens -> Zotero
        if direction in ("push", "both"):
            remote_by_key = {str(item.get("key") or ""): item for item in top_items}
            for paper in target_papers:
                meta = infer_metadata(paper)
                zkey = meta.zotero_key
                item_payload = _paper_to_zotero_item(paper)
                if zkey and zkey in remote_by_key:
                    remote_data = remote_by_key[zkey].get("data", {})
                    remote_ver = int(remote_by_key[zkey].get("version") or remote_data.get("version") or 0)
                    merged_tags = normalize_tags([
                        *[t.get("tag", "") for t in remote_data.get("tags", ()) if isinstance(t, dict)],
                        *paper.tags,
                    ])
                    patch_body = {
                        "tags": [{"tag": t} for t in merged_tags],
                        "extra": item_payload["extra"],
                    }
                    patch_resp = await client.patch(
                        f"{base_url}/items/{zkey}",
                        json=patch_body,
                        headers={**headers, "If-Unmodified-Since-Version": str(remote_ver)},
                    )
                    if patch_resp.status_code in (200, 204):
                        new_ver = int(patch_resp.headers.get("Last-Modified-Version") or remote_ver)
                        meta.zotero_version = new_ver
                        paper.metadata = meta
                        pushed += 1
                        if paper not in updated_papers:
                            updated_papers.append(paper)
                else:
                    create_resp = await client.post(f"{base_url}/items", json=[item_payload], headers=headers)
                    create_resp.raise_for_status()
                    body = create_resp.json()
                    success = body.get("successful") or body.get("success") or {}
                    created_obj = success.get("0") if isinstance(success, dict) else None
                    new_key = (
                        created_obj.get("key") if isinstance(created_obj, dict)
                        else str(created_obj) if created_obj else ""
                    )
                    if new_key:
                        meta.zotero_key = new_key
                        meta.zotero_version = int(
                            created_obj.get("version", 0) if isinstance(created_obj, dict)
                            else create_resp.headers.get("Last-Modified-Version") or 0
                        )
                        paper.metadata = meta
                        zkey = new_key
                        created += 1
                        pushed += 1
                        if paper not in updated_papers:
                            updated_papers.append(paper)

                # Upsert PaperLens Reading Note as a child note in Zotero when paper has summary/annotations/notes.
                if zkey and (paper.annotations or paper.notes.strip() or (paper.ai_summary and paper.ai_summary.tldr)):
                    note_html = _paper_to_zotero_note_html(paper)
                    existing_note = next(
                        (n for n in child_notes.get(zkey, ()) if "PaperLens 精读笔记" in str(n.get("data", {}).get("note") or "")),
                        None,
                    )
                    if existing_note:
                        nkey = existing_note.get("key")
                        nver = int(existing_note.get("version") or 0)
                        await client.patch(
                            f"{base_url}/items/{nkey}",
                            json={"note": note_html},
                            headers={**headers, "If-Unmodified-Since-Version": str(nver)},
                        )
                    else:
                        await client.post(
                            f"{base_url}/items",
                            json=[{
                                "itemType": "note",
                                "parentItem": zkey,
                                "note": note_html,
                                "tags": [{"tag": "PaperLens"}],
                            }],
                            headers=headers,
                        )

    return {
        "ok": True,
        "direction": direction,
        "pulled": pulled,
        "pushed": pushed,
        "created": created,
        "updated_papers": updated_papers,
        "remote_arxiv_candidates": remote_arxiv_candidates[:20],
    }
