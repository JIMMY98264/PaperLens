import re
from datetime import date

import pymupdf as fitz

from .models import Annotation, PaperDocument

COLORS = {
    "amber": (1.0, .84, .25), "sky": (.35, .72, .98),
    "emerald": (.25, .82, .58), "rose": (.98, .48, .56),
}
TAG_LABELS = {"key": "重点", "method": "方法", "question": "疑问", "translation": "翻译"}
INK = (.08, .12, .22)
MUTED = (.31, .37, .47)
BORDER = (.87, .90, .93)
CARD = (.97, .98, .99)
TITLE = "PaperLens 精读批注与笔记汇总"
MARGIN = 45
A4 = fitz.paper_rect("a4")


def annotation_label(annotation: Annotation) -> str:
    return "区域高亮" if annotation.kind == "area" else TAG_LABELS[annotation.tag]


def popup_text(annotation: Annotation) -> str:
    sections = [f"【{annotation_label(annotation)}】第 {annotation.page} 页"]
    for label, contents in (("原文", annotation.quote), ("中文翻译", annotation.translation), ("批注", annotation.comment)):
        if contents.strip():
            sections.append(f"【{label}】\n{contents}")
    return "\n\n".join(sections)


def original_page_annotations(pdf: fitz.Document, paper: PaperDocument):
    by_page: dict[int, list[Annotation]] = {}
    for annotation in paper.annotations:
        if 1 <= annotation.page <= len(pdf):
            by_page.setdefault(annotation.page, []).append(annotation)
    for number, items in by_page.items():
        page = pdf[number - 1]
        textpage = page.get_textpage(flags=fitz.TEXTFLAGS_SEARCH)
        occupied = [annot.rect * page.rotation_matrix for annot in page.annots() or () if annot.type[0] == fitz.PDF_ANNOT_TEXT]
        notes = []
        for item in items:
            shapes = [
                fitz.Rect(rect.x * page.rect.width, rect.y * page.rect.height,
                          (rect.x + rect.w) * page.rect.width, (rect.y + rect.h) * page.rect.height).quad
                * page.derotation_matrix
                for rect in item.rects
            ]
            if item.kind == "area" and shapes:
                for shape in shapes:
                    mark = page.add_rect_annot(shape.rect)
                    mark.set_colors(stroke=COLORS[item.color], fill=COLORS[item.color])
                    mark.set_info(title="PaperLens", content=popup_text(item))
                    mark.update(opacity=.3)
                continue
            needle = " ".join(item.quote.replace("\u00ad", "").split())
            quads = shapes or (page.search_for(needle, quads=True, textpage=textpage) if needle else [])
            if not quads and len(needle) > 80:
                prefix = needle[:76]
                cut = prefix.rfind(" ")
                if cut >= 60:
                    prefix = prefix[:cut]
                quads = page.search_for(prefix, quads=True, textpage=textpage)
            if not quads:
                notes.append(item)
                continue
            mark = page.add_highlight_annot(quads)
            mark.set_colors(stroke=COLORS[item.color])
            mark.set_info(title="PaperLens", content=popup_text(item))
            mark.update(opacity=.6)
        if not notes:
            continue
        # Allocate visually distinct slots in page coordinates, including rotated originals.
        columns = max(1, int((page.rect.width - 12) // 23))
        rows = max(1, int((page.rect.height - 20) // 26))
        slots = []
        for i in range(columns * rows):
            x = max(1, page.rect.width - 28 - (i // rows) * 23)
            y = min(22 + (i % rows) * 26, max(1, page.rect.height - 20))
            candidate = fitz.Rect(x, y, x + 19, y + 19)
            if not any(candidate.intersects(box) for box in occupied):
                slots.append(candidate.tl)
            if len(slots) >= len(notes):
                break
        if not slots:
            slots = [fitz.Point(max(1, page.rect.width - 28), 1)]
        for index, point in enumerate(slots[:len(notes)]):
            grouped = notes[index:] if index == len(slots) - 1 else notes[index:index + 1]
            text = "\n\n".join(popup_text(item) for item in grouped)
            mark = page.add_text_annot(point * page.derotation_matrix, text, icon="Note")
            mark.set_colors(stroke=COLORS[grouped[0].color])
            mark.set_info(title="PaperLens", content=text)
            mark.update()


def wrap(text: str, font: fitz.Font, size: float, width: float):
    # Keep Latin words together and let CJK break between characters.
    for line in text.replace("\r\n", "\n").replace("\r", "\n").expandtabs(4).split("\n"):
        tokens = re.findall(r"[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]+|\s+", line)
        row = ""
        used = 0.0
        for token in tokens:
            lengths = font.char_lengths(token, fontsize=size)
            chunks = [token] if sum(lengths) <= width else list(token)
            for chunk in chunks:
                advance = font.text_length(chunk, fontsize=size)
                hanging = size if len(chunk) == 1 and chunk in "，。！？”’：；）】、" else 0
                if used + advance > width + hanging and row:
                    yield row.rstrip()
                    row, used = "", 0.0
                if row or not chunk.isspace():
                    row += chunk
                    used += advance
        yield row.rstrip()


class Appendix:
    def __init__(self, pdf: fitz.Document):
        self.pdf = pdf
        self.font = fitz.Font("china-s")
        self.font_buffer = self.font.buffer
        self.count = 0
        self.new_page()

    def cjk(self, x, y, text, size=10.5, color=INK):
        self.page.insert_text((x, y), text, fontsize=size, fontname="PaperLensCJK", color=color)

    def new_page(self):
        self.page = self.pdf.new_page(width=A4.width, height=A4.height)
        self.page.insert_font(fontname="PaperLensCJK", fontbuffer=self.font_buffer)
        self.count += 1
        self.page.draw_line((MARGIN, 44), (A4.width - MARGIN, 44), color=BORDER)
        self.page.insert_text((MARGIN, 34), "PAPERLENS", fontname="hebo", fontsize=9, color=MUTED)
        self.page.draw_line((MARGIN, A4.height - 41), (A4.width - MARGIN, A4.height - 41), color=BORDER)
        self.page.insert_text((MARGIN, A4.height - 25), f"PAPERLENS  /  {self.count:02d}", fontsize=8, color=MUTED)
        self.y = 64

    def card(self, label, fields, accent, page_number=None):
        width = A4.width - MARGIN * 2
        lines = []
        for title, body, color in fields:
            if not body.strip():
                continue
            if title:
                lines.append((title, 9, MUTED, 15))
            lines += [(line, 10.5, color, 16) for line in wrap(body, self.font, 10.5, width - 34)]
        if not lines:
            lines.append(("", 10.5, INK, 16))
        cursor = 0
        while cursor < len(lines):
            lower = A4.height - 63
            if lower - self.y < 64:
                self.new_page()
            start = self.y
            baseline = start + 43
            end = cursor
            while end < len(lines) and baseline + 13 <= lower:
                baseline += lines[end][3]
                end += 1
            if end > cursor + 1 and end < len(lines) and lines[end - 1][1] == 9:
                # Keep a field label with the first line of its content.
                end -= 1
                baseline -= lines[end][3]
            rect = fitz.Rect(MARGIN, start, A4.width - MARGIN, baseline)
            self.page.draw_rect(rect, color=BORDER, fill=CARD, width=.6)
            self.page.draw_rect(fitz.Rect(MARGIN, start, MARGIN + 3, baseline), color=None, fill=accent)
            badge = label if cursor == 0 else label + " · 续"
            badge_width = self.font.text_length(badge, fontsize=9) + 16
            self.page.draw_rect(fitz.Rect(MARGIN + 14, start + 10, MARGIN + 14 + badge_width, start + 27),
                                color=None, fill=tuple(.82 + .18 * value for value in accent))
            self.cjk(MARGIN + 22, start + 22, badge, 9)
            if page_number is not None:
                page_label = f"第 {page_number} 页"
                label_width = self.font.text_length(page_label, fontsize=9)
                self.cjk(A4.width - MARGIN - label_width - 16, start + 22, page_label, 9, MUTED)
            line_y = start + 43
            for contents, size, color, height in lines[cursor:end]:
                self.cjk(MARGIN + 17, line_y, contents, size, color)
                line_y += height
            cursor = end
            self.y = baseline + 11


def annotated_pdf(original: bytes, paper: PaperDocument) -> bytes:
    with fitz.open(stream=original, filetype="pdf") as pdf:
        if not pdf.is_pdf or pdf.needs_pass or not len(pdf):
            raise ValueError("Original PDF unavailable.")
        original_count = len(pdf)
        original_page_annotations(pdf, paper)
        appendix = Appendix(pdf)
        appendix.cjk(MARGIN, 87, TITLE, 22)
        appendix.cjk(MARGIN, 112, f"原文 {original_count} 页  /  批注 {len(paper.annotations)} 条  /  {date.today().isoformat()}", 10, MUTED)
        appendix.y = 130
        appendix.card("文献信息", [("", paper.title, INK)], COLORS["sky"])
        if summary := paper.ai_summary:
            appendix.card("AI 中文导读摘要" if summary.source == "llm" else "离线导读摘录", [
                ("核心结论", summary.tldr, INK), ("背景痛点", summary.background, INK),
                ("核心方法", "\n".join(f"{index}. {point}" for index, point in enumerate(summary.method_points, 1)), INK),
                ("实验结论", summary.results, INK),
            ], COLORS["sky"])
            for idea in summary.idea_highlights or ():
                appendix.card("AI 核心句", [
                    ("原文", idea.quote, MUTED), ("中文翻译", idea.translation, INK), ("高亮原因", idea.reason, INK)
                ], COLORS["emerald"], idea.page)
        for item in paper.annotations:
            appendix.card(annotation_label(item), [
                ("原文", item.quote, MUTED), ("中文翻译", item.translation, INK), ("个人批注", item.comment, INK)
            ], COLORS[item.color], item.page)
        if paper.notes.strip():
            appendix.card("自由笔记", [("", paper.notes, INK)], COLORS["sky"])
        return pdf.tobytes(garbage=3, deflate=True)
