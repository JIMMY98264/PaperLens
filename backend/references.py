import re

from .models import PaperDocument, Reference

NUMBER = r"\d+(?:[.-]\d+)*[a-z]?"
ROMAN = r"(?=[IVXLCDM]+(?![a-zA-Z]))M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})"
IDENTIFIER = rf"(?:{NUMBER}|{ROMAN})"
CAPTION = re.compile(rf"^(?P<kind>Figure|Fig\.?|Table|图|表)\s*(?P<number>{IDENTIFIER})(?![a-zA-Z0-9])\s*[.:：、]?\s*(?P<caption>.*)", re.I)
EQUATION_END = re.compile(rf"[(（]\s*(?P<number>{NUMBER})\s*[)）]\s*$", re.I)
REF_NUMBER = rf"(?:[(（]\s*{IDENTIFIER}\s*[)）]|{IDENTIFIER})"
REFERENCE = re.compile(
    rf"(?<![a-zA-Z])(?P<kind>Figures?|Figs?\.?|Tables?|Equations?|Eqs?\.?|图|表|公式|式)"
    rf"\s*(?P<numbers>{REF_NUMBER}(?:\s*(?:,|，|、|&|and\b|和|及)\s*{REF_NUMBER})*)"
    rf"(?![a-zA-Z0-9])", re.I,
)


def key_for(kind: str, number: str) -> str:
    kind = kind.lower()
    if kind.startswith("fig") or kind == "图":
        prefix = "fig"
    elif kind.startswith("tab") or kind == "表":
        prefix = "table"
    else:
        prefix = "eq"
    return f"{prefix}:{number.lower()}"


def label_for(key: str) -> str:
    kind, number = key.split(":")
    if number.isalpha():
        number = number.upper()
    return {"fig": f"Figure {number}", "table": f"Table {number}", "eq": f"Eq. ({number})"}[kind]


def link_references(paper: PaperDocument):
    stats = paper.stats
    stats.figures = sum(anchor.type == "figure" for anchor in paper.anchors.values())
    stats.tables = sum(anchor.type == "table" for anchor in paper.anchors.values())
    stats.equations = sum(anchor.type == "equation" for anchor in paper.anchors.values())
    stats.total_mentions = stats.linked_mentions = 0
    for section in paper.sections:
        for paragraph in section.paragraphs:
            paragraph.references.clear()
            for match in REFERENCE.finditer(paragraph.text):
                targets = list(dict.fromkeys(
                    key_for(match["kind"], number)
                    for number in re.findall(rf"(?<![a-zA-Z0-9]){IDENTIFIER}(?![a-zA-Z0-9])", match["numbers"], re.I)
                ))
                linked = [target for target in targets if target in paper.anchors]
                end = match.start() + len(match.group().rstrip())
                paragraph.references.append(Reference(
                    start=match.start(), end=end, text=paragraph.text[match.start():end],
                    anchor_ids=linked, targets=targets,
                ))
                stats.total_mentions += 1
                stats.linked_mentions += len(linked) == len(targets)
    stats.link_coverage_pct = (
        round(100 * stats.linked_mentions / stats.total_mentions, 1) if stats.total_mentions else 0
    )
