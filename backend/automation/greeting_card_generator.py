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
            storybook_view_url: Full URL to the storybook (becomes QR content)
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

            # Generate QR code
            qr_config_w = float(config.get("qr_width", 200))
            qr_config_h = float(config.get("qr_height", 200))
            qr_size = int(min(qr_config_w, qr_config_h))

            qr_img = _generate_qr_image(storybook_view_url, box_size=max(4, qr_size // 30))
            qr_img = qr_img.resize((int(qr_config_w), int(qr_config_h)), Image.Resampling.LANCZOS)

            # Paste QR code onto base image
            qr_x = int(float(config.get("qr_x", 0)))
            qr_y = int(float(config.get("qr_y", 0)))
            base_img.paste(qr_img, (qr_x, qr_y), qr_img)

            # Draw text overlays
            draw = ImageDraw.Draw(base_img)

            # Customer note (above QR)
            if note_text and note_text.strip():
                note_font_size = max(14, min(28, int(float(config.get("note_height", 60)) / 2.5)))
                _draw_text_in_box(
                    draw, note_text.strip(),
                    float(config.get("note_x", 0)),
                    float(config.get("note_y", 0)),
                    float(config.get("note_width", 300)),
                    float(config.get("note_height", 60)),
                    font_size=note_font_size,
                    color="#333333",
                    align="center",
                )

            # Password hint (below QR)
            if password_hint and password_hint.strip():
                pw_font_size = max(12, min(22, int(float(config.get("password_height", 40)) / 2.5)))
                _draw_text_in_box(
                    draw, f"Password: {password_hint.strip()}",
                    float(config.get("password_x", 0)),
                    float(config.get("password_y", 0)),
                    float(config.get("password_width", 300)),
                    float(config.get("password_height", 40)),
                    font_size=pw_font_size,
                    color="#666666",
                    align="center",
                )

            # Save output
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
