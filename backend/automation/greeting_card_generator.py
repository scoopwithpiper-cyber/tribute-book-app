"""
Greeting Card Generator
Composes a greeting card image with QR code, customer note, and password hint.
"""

import io
import logging
import os
import uuid
from pathlib import Path
from typing import Dict, Optional

import qrcode
from PIL import Image, ImageDraw, ImageFont

from storage_service import storage

logger = logging.getLogger(__name__)

# Directories
UPLOADS_DIR = Path(__file__).parent.parent / "uploads"
GREETING_CARDS_DIR = UPLOADS_DIR / "greeting_cards"
GREETING_CARDS_DIR.mkdir(parents=True, exist_ok=True)

# Default font for text rendering
DEFAULT_FONT_PATH = Path(__file__).parent.parent / "fonts" / "NotoSans-Regular.ttf"


def _load_font(size: int) -> ImageFont.FreeTypeFont:
    """Load a font, falling back to default if custom font is unavailable."""
    try:
        if DEFAULT_FONT_PATH.exists():
            return ImageFont.truetype(str(DEFAULT_FONT_PATH), size)
    except Exception:
        pass
    try:
        return ImageFont.truetype("arial.ttf", size)
    except Exception:
        return ImageFont.load_default()


def _generate_qr_image(url: str, box_size: int = 10) -> Image.Image:
    """Generate a QR code image from a URL."""
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=box_size,
        border=2,
    )
    qr.add_data(url)
    qr.make(fit=True)
    return qr.make_image(fill_color="black", back_color="white").convert("RGBA")


def _draw_text_in_box(
    draw: ImageDraw.Draw,
    text: str,
    x: float, y: float, width: float, height: float,
    font_size: int = 20,
    color: str = "#333333",
    align: str = "center",
):
    """Draw text wrapped inside a bounding box."""
    if not text or not text.strip():
        return

    font = _load_font(font_size)

    # Word wrap the text to fit within width
    words = text.split()
    lines = []
    current_line = ""

    for word in words:
        test_line = f"{current_line} {word}".strip() if current_line else word
        bbox = draw.textbbox((0, 0), test_line, font=font)
        text_width = bbox[2] - bbox[0]
        if text_width <= width - 10:  # 5px padding each side
            current_line = test_line
        else:
            if current_line:
                lines.append(current_line)
            current_line = word

    if current_line:
        lines.append(current_line)

    if not lines:
        return

    # Calculate line height
    sample_bbox = draw.textbbox((0, 0), "Ay", font=font)
    line_height = (sample_bbox[3] - sample_bbox[1]) + 4

    # Total text height
    total_text_height = len(lines) * line_height

    # Center text block vertically in the box
    start_y = y + max(0, (height - total_text_height) / 2)

    for i, line in enumerate(lines):
        line_bbox = draw.textbbox((0, 0), line, font=font)
        line_width = line_bbox[2] - line_bbox[0]

        if align == "center":
            line_x = x + (width - line_width) / 2
        elif align == "right":
            line_x = x + width - line_width - 5
        else:
            line_x = x + 5

        draw.text(
            (line_x, start_y + i * line_height),
            line,
            fill=color,
            font=font,
        )


class GreetingCardGenerator:
    """Generates greeting card images with QR codes."""

    @staticmethod
    async def generate(
        base_image_path: str,
        base_image_storage_key: Optional[str],
        config: Dict,
        storybook_view_url: str,
        note_text: Optional[str] = None,
        password_hint: Optional[str] = None,
        storybook_id: str = "",
    ) -> Optional[str]:
        """
        Generate a greeting card PNG with QR code overlaid.

        Args:
            base_image_path: Local path to the base greeting card image
            base_image_storage_key: Object storage key for the base image
            config: GreetingCardConfig dict with zone coordinates
            storybook_view_url: URL path to the storybook (e.g. /view/slug)
            note_text: Optional customer greeting note
            password_hint: Optional password hint text
            storybook_id: Used for output filename

        Returns:
            URL path to the generated greeting card image, or None on failure.
        """
        try:
            # Load base image
            base_path = Path(base_image_path) if base_image_path else None

            if base_path and base_path.exists():
                base_img = Image.open(str(base_path)).convert("RGBA")
            elif base_image_storage_key:
                img_bytes = storage.get_bytes(base_image_storage_key)
                if not img_bytes:
                    logger.error("Greeting card base image not found in storage")
                    return None
                base_img = Image.open(io.BytesIO(img_bytes)).convert("RGBA")
            else:
                logger.error("No greeting card base image available")
                return None

            img_width, img_height = base_img.size

            # ── Coordinate scaling ──────────────────────────────────────────
            # The admin editor displays the image scaled to fit max-h-[600px]
            # and stores coordinates in *display* pixels. We need to convert
            # those coordinates to *actual* image pixels.
            #
            # The editor uses: <img className="max-w-full max-h-[600px]" />
            # inside a container that is roughly ~680px wide (modal content area).
            #
            # The browser scales the image proportionally to fit both constraints.
            # We replicate that logic here:
            editor_max_width = float(config.get("_editor_width", 680))
            editor_max_height = float(config.get("_editor_height", 600))

            # Calculate what scale the browser would have used
            scale_w = editor_max_width / img_width if img_width > editor_max_width else 1.0
            scale_h = editor_max_height / img_height if img_height > editor_max_height else 1.0
            display_scale = min(scale_w, scale_h)

            # The ratio to convert display coords → actual image coords
            coord_scale = 1.0 / display_scale if display_scale < 1.0 else 1.0

            logger.info(
                f"Greeting card scaling: img={img_width}x{img_height}, "
                f"display_scale={display_scale:.3f}, coord_scale={coord_scale:.3f}"
            )

            # ── Build full QR URL ───────────────────────────────────────────
            # storybook_view_url is often a relative path like /view/slug.
            # We need a full URL for the QR code to be scannable.
            if storybook_view_url and not storybook_view_url.startswith("http"):
                base_url = os.getenv("APP_BASE_URL", "http://localhost:3000").rstrip("/")
                full_qr_url = f"{base_url}{storybook_view_url}"
            else:
                full_qr_url = storybook_view_url

            logger.info(f"QR code URL: {full_qr_url}")

            # ── Generate & place QR code ────────────────────────────────────
            qr_x = int(float(config.get("qr_x", 0)) * coord_scale)
            qr_y = int(float(config.get("qr_y", 0)) * coord_scale)
            qr_w = int(float(config.get("qr_width", 200)) * coord_scale)
            qr_h = int(float(config.get("qr_height", 200)) * coord_scale)

            qr_img = _generate_qr_image(full_qr_url, box_size=max(4, qr_w // 30))
            qr_img = qr_img.resize((qr_w, qr_h), Image.Resampling.LANCZOS)

            # Add white background behind QR for better scanning
            qr_bg = Image.new("RGBA", (qr_w, qr_h), (255, 255, 255, 255))
            qr_bg.paste(qr_img, (0, 0), qr_img)
            base_img.paste(qr_bg, (qr_x, qr_y), qr_bg)

            # ── Draw text overlays ──────────────────────────────────────────
            draw = ImageDraw.Draw(base_img)

            # Customer note
            if note_text and note_text.strip():
                note_x = float(config.get("note_x", 0)) * coord_scale
                note_y = float(config.get("note_y", 0)) * coord_scale
                note_w = float(config.get("note_width", 300)) * coord_scale
                note_h = float(config.get("note_height", 60)) * coord_scale
                note_font_size = max(14, min(36, int(note_h / 2.2)))
                _draw_text_in_box(
                    draw, note_text.strip(),
                    note_x, note_y, note_w, note_h,
                    font_size=note_font_size,
                    color="#333333",
                    align="center",
                )

            # Password hint
            if password_hint and password_hint.strip():
                pw_x = float(config.get("password_x", 0)) * coord_scale
                pw_y = float(config.get("password_y", 0)) * coord_scale
                pw_w = float(config.get("password_width", 300)) * coord_scale
                pw_h = float(config.get("password_height", 40)) * coord_scale
                pw_font_size = max(12, min(28, int(pw_h / 2.2)))
                _draw_text_in_box(
                    draw, f"Password: {password_hint.strip()}",
                    pw_x, pw_y, pw_w, pw_h,
                    font_size=pw_font_size,
                    color="#666666",
                    align="center",
                )

            # ── Save output ─────────────────────────────────────────────────
            output_filename = f"greeting_{storybook_id or uuid.uuid4()}.png"
            output_path = GREETING_CARDS_DIR / output_filename

            # Convert RGBA to RGB for PNG compatibility
            final_img = Image.new("RGB", base_img.size, (255, 255, 255))
            final_img.paste(base_img, mask=base_img.split()[-1] if base_img.mode == "RGBA" else None)
            final_img.save(str(output_path), "PNG", quality=95)

            # Upload to object storage
            storage_key = storage.build_key("greeting-cards", output_filename)
            with open(output_path, "rb") as fh:
                storage.upload_bytes(storage_key, fh.read(), content_type="image/png")

            url_path = f"/api/uploads/greeting_cards/{output_filename}"
            logger.info(f"Greeting card generated: {url_path}")
            return url_path

        except Exception as e:
            logger.error(f"Greeting card generation failed: {e}", exc_info=True)
            return None
