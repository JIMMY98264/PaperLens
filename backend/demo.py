from pathlib import Path

import pymupdf as fitz


TITLE = "Learning to See Through Motion"


def make_demo(path: Path):
    """Create the illustrative, fictional paper shipped with the local demo."""
    with fitz.open() as doc:
        green = (0.13, 0.38, 0.30)
        ink = (0.15, 0.23, 0.20)
        pale = (0.91, 0.95, 0.92)
        page = doc.new_page()
        page.insert_text((49, 64), TITLE, fontsize=26, fontname="hebo", color=ink)

        def text(x, y, value, width=496, size=10, font="helv"):
            remaining = page.insert_textbox(fitz.Rect(x, y, x + width, min(y + 150, 790)), value,
                                            fontsize=size, fontname=font, color=ink)
            if remaining < 0:
                raise ValueError("Demo text exceeds its layout box.")

        def heading(x, y, value, width=496):
            text(x, y, value, width, 13, "hebo")

        heading(50, 103, "Abstract")
        text(50, 128, "Inferring the geometry of a scene from a moving camera is difficult when images provide ambiguous "
             "depth cues. We present a compact method that learns to align observations over time, using camera motion "
             "as a source of supervision. The approach combines a shared feature encoder with a temporal consistency "
             "objective and is evaluated against single-frame baselines.")
        heading(50, 231, "1 Introduction", 235)
        text(50, 257, "A single image admits many plausible interpretations of the same scene. Motion adds information "
             "that can help distinguish them, but only when the representation preserves what remains stable across views.", 235)
        text(50, 330, "The overview in Fig. 1 shows how adjacent frames are encoded, aligned, and compared. "
             "We combine this alignment with the consistency objective in Eq. (1).", 235)
        heading(50, 424, "2 Related Work", 235)
        text(50, 452, "Single-frame geometry methods typically learn appearance priors. Multi-view pipelines use "
             "correspondences across images, but require robust matching in the presence of textureless surfaces.", 235)
        text(50, 524, "We use short sequences to constrain the learned features. Table 1 summarizes the effect "
             "of removing temporal alignment and Figure 2 shows the error trend.", 235)
        heading(310, 231, "3 Method", 235)
        text(310, 257, "A shared encoder maps each frame to a feature grid. Corresponding features are aligned "
             "with a predicted transform, then compared using a robust distance.", 235)
        text(310, 330, "We train with paired views and apply the same encoder to each frame at inference time.", 235)
        # The panel uses a narrow caption so it belongs to the right column.
        page.draw_rect(fitz.Rect(314, 427, 540, 535), color=pale, fill=pale)
        for x, label in [(328, "Frames"), (399, "Encoder"), (470, "Alignment")]:
            page.draw_rect(fitz.Rect(x, 460, x + 56, 497), width=.8, color=green, fill=(1, 1, 1))
            page.insert_text((x + 5, 482), label, fontsize=8, color=green)
        for x in (384, 455):
            page.draw_line((x, 478), (x + 15, 478), color=green, width=1)
            page.draw_line((x + 11, 475), (x + 15, 478), color=green)
        text(310, 550, "Figure 1. The temporal alignment pipeline.", 235, 9)
        page = doc.new_page()
        heading(50, 53, "4 Experiments and Results")
        text(50, 80, "We evaluate on synthetic sequences with known motion and compare feature error against two "
             "ablation settings. The lower curve in Fig. 2 indicates improved consistency as views are added.")
        page.insert_text((103, 157), "L = distance(align(z1), z2) + regularizer", fontsize=12, fontname="tiit", color=ink)
        page.insert_text((531, 157), "(1)", fontsize=11, color=ink)
        page.draw_rect(fitz.Rect(108, 203, 492, 359), fill=pale, color=pale)
        page.draw_polyline([(141, 226), (141, 328), (461, 328)], color=green)
        page.draw_polyline([(141, 241), (207, 271), (281, 292), (359, 302), (450, 308)], color=green, width=2)
        page.draw_polyline([(141, 240), (207, 250), (281, 259), (359, 265), (450, 270)],
                           color=(.63, .45, .31), width=2)
        text(115, 366, "Figure 2. Feature error falls as the number of views increases.")
        text(50, 430, "Table 1. Feature alignment error by training configuration.", size=9)
        cells = [("Configuration", "Error"), ("Single frame", "0.42"), ("No alignment", "0.33"), ("Full model", "0.21")]
        for i, (name, value) in enumerate(cells):
            y = 455 + i * 20
            page.draw_rect(fitz.Rect(51, y, 544, y + 20), color=green, width=.4, fill=pale if i == 0 else None)
            page.insert_text((63, y + 14), name, fontsize=9, color=ink)
            page.insert_text((454, y + 14), value, fontsize=9, color=ink)
        heading(50, 591, "5 Limitations")
        text(50, 619, "The evaluation uses synthetic scenes and controlled camera trajectories. "
             "Occlusions and independently moving objects can violate the consistency assumption.")
        doc.set_metadata({"title": TITLE})
        doc.save(path)
