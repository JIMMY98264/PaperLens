from typing import Literal

from pydantic import BaseModel, Field, model_validator


class Reference(BaseModel):
    start: int
    end: int
    text: str
    anchor_ids: list[str]
    targets: list[str]


class Paragraph(BaseModel):
    id: str
    text: str
    page: int
    table_rows: list[list[str]] | None = None
    latex: str | None = None
    references: list[Reference] = Field(default_factory=list)


class Section(BaseModel):
    id: str
    title: str
    page: int
    paragraphs: list[Paragraph] = Field(default_factory=list)


class Anchor(BaseModel):
    type: Literal["figure", "table", "equation"]
    label: str
    caption: str
    page: int
    image_url: str = ""
    latex: str | None = None


class Stats(BaseModel):
    figures: int = 0
    tables: int = 0
    equations: int = 0
    total_mentions: int = 0
    linked_mentions: int = 0
    link_coverage_pct: float = 0


class Evidence(BaseModel):
    section_id: str
    paragraph_id: str
    page: int
    text: str


class Digest(BaseModel):
    tldr: list[Evidence] = Field(default_factory=list)
    contributions: list[Evidence] = Field(default_factory=list)
    method_points: list[Evidence] = Field(default_factory=list)
    key_results: list[Evidence] = Field(default_factory=list)
    limitations: list[Evidence] = Field(default_factory=list)


class AnnotationFields(BaseModel):
    quote: str = Field(default="", max_length=4000)
    translation: str = Field(default="", max_length=4000)
    comment: str = Field(default="", max_length=8000)
    tag: Literal["key", "method", "question", "translation"] = "key"
    color: Literal["amber", "sky", "emerald", "rose"] = "amber"


class HighlightRect(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(gt=0, le=1)
    h: float = Field(gt=0, le=1)

    @model_validator(mode="after")
    def within_page(self):
        if self.x + self.w > 1.000001 or self.y + self.h > 1.000001:
            raise ValueError("Highlight must fit within the PDF page.")
        return self


class AnnotationDraft(AnnotationFields):
    page: int = Field(ge=1)
    section_id: str = Field(default="", max_length=100)
    paragraph_id: str = Field(default="", max_length=100)
    rects: list[HighlightRect] = Field(default_factory=list, max_length=300)
    kind: Literal["text", "area"] = "text"


class Annotation(AnnotationDraft):
    id: str
    created_at: str = ""


class IdeaHighlight(BaseModel):
    page: int
    quote: str
    rects: list[HighlightRect]
    translation: str = ""
    reason: str = ""


class PaperSummary(BaseModel):
    tldr: str = ""
    background: str = ""
    method_points: list[str] = Field(default_factory=list)
    results: str = ""
    source: Literal["llm", "offline"] = "offline"
    idea_highlights: list[IdeaHighlight] | None = None
    reviewer_walkthrough: str = ""


class PaperLink(BaseModel):
    target_id: str
    label: str = ""


class PaperMetadata(BaseModel):
    authors: list[str] = Field(default_factory=list)
    year: str = ""
    venue: str = ""
    doi: str = ""
    arxiv_id: str = ""
    url: str = ""
    zotero_key: str = ""
    zotero_version: int = 0
    bibtex_key: str = ""


class PaperDocument(BaseModel):
    paper_id: str
    title: str
    source_filename: str
    page_count: int
    parser_engine: Literal["pymupdf", "mineru"]
    stats: Stats = Field(default_factory=Stats)
    sections: list[Section]
    anchors: dict[str, Anchor]
    mindmap_markdown: str = ""
    mindmap_zh: dict[str, str] = Field(default_factory=dict)
    mindmap_zh_complete: bool = False
    ai_summary: PaperSummary | None = None
    notes: str = ""
    annotations: list[Annotation] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    folder: str = ""
    links: list[PaperLink] = Field(default_factory=list)
    metadata: PaperMetadata = Field(default_factory=PaperMetadata)
    has_pdf: bool = False
    page_sizes: list[tuple[float, float]] = Field(default_factory=list)
    translations: dict[str, dict[str, str]] = Field(default_factory=dict)
    digests: dict[str, Digest] = Field(default_factory=dict)
    mindmap_source: Literal["offline", "llm"] = "offline"


class PaperBuilder:
    def __init__(self, title: str):
        self.title = title
        self.sections: list[Section] = []
        self.paragraph_count = 0

    def heading(self, title: str, page: int):
        self.sections.append(Section(id=f"sec_{len(self.sections) + 1}", title=title, page=page))

    def paragraph(self, text: str, page: int, *, table_rows=None, latex=None):
        if not self.sections:
            self.heading("Overview", page)
        self.paragraph_count += 1
        self.sections[-1].paragraphs.append(Paragraph(id=f"p_{self.paragraph_count}", text=text, page=page, table_rows=table_rows, latex=latex))
