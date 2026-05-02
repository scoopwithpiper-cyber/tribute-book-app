"""
Personalization Processor
Handles the flipbook generation pipeline after personalization form submission.
"""

from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional, Callable, List
import logging
import traceback
import os
import re
import tempfile
import shutil
from urllib.parse import urljoin
from urllib.request import urlopen
import io

import fitz  # PyMuPDF

from automation.pdf_filler import PDFFiller
from automation.personalization_session import PersonalizationSessionManager
from storage_service import storage

logger = logging.getLogger(__name__)


class PersonalizationProcessor:
    """Processes submitted personalization sessions into flipbooks"""
    
    def __init__(self, db, templates_dir: Path, personalized_dir: Path):
        self.db = db
        self.templates_dir = templates_dir
        self.personalized_dir = personalized_dir
        self.pdf_filler = PDFFiller()
        self.session_manager = PersonalizationSessionManager(db)
        self._fallback_fonts_cache = None
        self._font_fallback_enabled = self._is_font_fallback_enabled()
        self._emoji_image_fallback_enabled = self._is_emoji_image_fallback_enabled()
        self._emoji_image_cache: Dict[str, Optional[bytes]] = {}
    
    async def process_session(
        self,
        session_token: str,
        convert_to_flipbook_func: Callable
    ) -> Dict:
        """
        Process a submitted personalization session into a flipbook.
        
        Args:
            session_token: The session token to process
            convert_to_flipbook_func: Function to convert PDF to flipbook
            
        Returns:
            Updated session dict
        """
        try:
            # Get session
            session = await self.session_manager.get_session_by_token(session_token)
            
            if not session:
                raise Exception(f"Session {session_token} not found")
            
            if session.get("status") != "submitted":
                raise Exception(f"Session status is '{session.get('status')}', expected 'submitted'")
            
            # Update status to processing
            await self.session_manager.update_session_status(
                session_token, 
                "processing"
            )
            
            logger.info(f"Processing personalization session: {session_token}")
            
            # Get template snapshot and personalization data
            snapshot = session.get("template_snapshot", {})
            personalization_data = session.get("personalization_data", {})
            
            # Step 1: Fill PDF with personalization data
            personalized_pdf_path = await self._fill_pdf(
                session,
                snapshot,
                personalization_data
            )
            
            # Step 2: Generate flipbook
            flipbook_data = await self._generate_flipbook(
                session,
                personalized_pdf_path,
                convert_to_flipbook_func
            )
            
            # Step 3: Generate greeting card (if configured)
            greeting_card_url = None
            gc_image = snapshot.get("greeting_card_image")
            gc_storage_key = snapshot.get("greeting_card_storage_key")
            gc_blocks = snapshot.get("greeting_card_blocks")

            if (gc_image or gc_storage_key) and gc_blocks:
                try:
                    greeting_card_url = await self._generate_greeting_card(
                        session,
                        gc_image,
                        gc_storage_key,
                        gc_blocks,
                        personalization_data,
                        flipbook_data["customerViewUrl"]
                    )
                except Exception as gc_err:
                    logger.error(f"Greeting card generation failed (non-fatal): {gc_err}")
            
            # Step 4: Update session with completion data
            await self.session_manager.update_session_status(
                session_token,
                "completed",
                storybook_id=flipbook_data["storybookId"],
                storybook_slug=flipbook_data["slug"],
                customer_view_url=flipbook_data["customerViewUrl"],
                greeting_card_url=greeting_card_url
            )
            
            if greeting_card_url and flipbook_data.get("storybookId"):
                try:
                    from .database import get_database
                    db = await get_database()
                    await db.storybooks.update_one(
                        {"id": flipbook_data["storybookId"]},
                        {"$set": {"greetingCardUrl": greeting_card_url}}
                    )
                except Exception as e:
                    logger.error(f"Failed to attach greeting card to storybook: {e}")
            
            # Step 5: Skip delivery email - link is shown on success page instead
            # await self._send_delivery_email(session, flipbook_data)
            logger.info("Delivery email skipped - link shown on success page")
            
            # Step 6: Cleanup personalized PDF
            await self._cleanup_pdf(personalized_pdf_path)
            
            logger.info(f"Session {session_token} processed successfully")
            
            # Return updated session
            return await self.session_manager.get_session_by_token(session_token)
            
        except Exception as e:
            error_msg = str(e)
            error_details = traceback.format_exc()
            logger.error(f"Session processing failed: {error_msg}\n{error_details}")
            
            # Update session with error
            await self.session_manager.update_session_status(
                session_token,
                "failed",
                error_message=error_msg
            )
            
            raise
    
    async def _fill_pdf(
        self,
        session: Dict,
        snapshot: Dict,
        personalization_data: Dict
    ) -> str:
        """
        Produce the personalized PDF.
        - If fieldMappings exist: fill form fields (legacy pipeline)
        - If spread_blocks exist: overlay visual text blocks on top
        - Handles all combinations; preserves backward compatibility.
        """
        template_pdf_path = snapshot.get("basePdfPath")
        template_storage_key = snapshot.get("basePdfStorageKey") or storage.build_key("templates", f"{session.get('template_id')}.pdf")
        field_mappings = snapshot.get("fieldMappings", [])
        spread_blocks = snapshot.get("spread_blocks", [])
        orientation = snapshot.get("orientation", "landscape")

        if (not template_pdf_path or not os.path.exists(template_pdf_path)) and template_storage_key:
            restored = storage.get_bytes(template_storage_key)
            if restored:
                target_path = Path(template_pdf_path) if template_pdf_path else (self.templates_dir / Path(template_storage_key).name)
                target_path.parent.mkdir(parents=True, exist_ok=True)
                target_path.write_bytes(restored)
                template_pdf_path = str(target_path)
                logger.info(f"Restored template PDF from object storage: {template_storage_key}")

        # Build customer_data for legacy field-mapping filler
        customer_data = {
            "requestedName": session.get("requested_name", ""),
            "buyerFullName": session.get("customer_name", ""),
            "customerEmail": session.get("customer_email", ""),
        }
        # Pre-resolve spread block texts as named keys (legacy compatibility)
        for block in spread_blocks:
            if block.get("type") == "text" and block.get("text_template") and block.get("block_id"):
                customer_data[block["block_id"]] = self._apply_placeholders(
                    block["text_template"], personalization_data
                )
        # Add raw personalization fields
        for key, value in personalization_data.items():
            if isinstance(value, str):
                customer_data[key] = value
            elif isinstance(value, dict) and "url" in value:
                customer_data[key] = value.get("url", "")

        output_path = self.personalized_dir / f"{session['id']}.pdf"

        if field_mappings and spread_blocks:
            # Fill form fields to a temp file, then overlay spread blocks
            fd, temp_path = tempfile.mkstemp(suffix=".pdf")
            os.close(fd)
            try:
                await self.pdf_filler.fill_pdf_fields(
                    template_path=template_pdf_path,
                    field_mappings=field_mappings,
                    customer_data=customer_data,
                    output_path=temp_path,
                )
                await self._overlay_spread_blocks(
                    temp_path, spread_blocks, personalization_data,
                    str(output_path), orientation,
                )
            finally:
                if os.path.exists(temp_path):
                    os.unlink(temp_path)

        elif field_mappings:
            # Legacy flow: only form-field filling
            await self.pdf_filler.fill_pdf_fields(
                template_path=template_pdf_path,
                field_mappings=field_mappings,
                customer_data=customer_data,
                output_path=str(output_path),
            )

        elif spread_blocks:
            # New visual-editor flow: overlay spread blocks on clean template
            await self._overlay_spread_blocks(
                template_pdf_path, spread_blocks, personalization_data,
                str(output_path), orientation,
            )

        else:
            # Nothing to do — deliver the template as-is
            shutil.copy2(template_pdf_path, str(output_path))

        logger.info(f"PDF generated for session {session['session_token']}: {output_path}")
        return str(output_path)

    # ------------------------------------------------------------------
    # Spread Blocks Overlay (visual editor → PDF)
    # ------------------------------------------------------------------

    async def _overlay_spread_blocks(
        self,
        source_pdf_path: str,
        spread_blocks: List[Dict],
        personalization_data: Dict,
        output_path: str,
        orientation: str = "landscape",
    ) -> None:
        """
        Render spread_blocks onto the PDF using PyMuPDF.

        Coordinate system:
          - spread images were generated at zoom=1.5, capped at max_width
          - block x/y/width/height/font_size are in those image-pixel units
          - we convert to PDF points via  pdf_pt = image_px * (page_pts / img_px)
        
        Handles:
          - Text blocks with letter spacing support
          - Image blocks with actual image rendering
          - Proper textarea/multiline content
        """
        if not spread_blocks:
            shutil.copy2(source_pdf_path, output_path)
            return

        # Build font lookup: {font_id: file_path} and {name.lower(): file_path}
        font_id_lookup: Dict[str, str] = {}
        font_name_lookup: Dict[str, str] = {}
        try:
            fonts = await self.db.assets.find({"type": "font"}, {"_id": 0}).to_list(100)
            for f in fonts:
                font_path = f.get("filePath")
                if (not font_path or not Path(font_path).exists()) and f.get("storageKey"):
                    font_blob = storage.get_bytes(f["storageKey"])
                    if font_blob:
                        restored_path = Path(__file__).parent.parent / "assets" / "fonts" / f.get("filename", f"{f.get('id', 'font')}.ttf")
                        restored_path.parent.mkdir(parents=True, exist_ok=True)
                        restored_path.write_bytes(font_blob)
                        font_path = str(restored_path)
                if not font_path:
                    continue
                if f.get("id") and font_path:
                    font_id_lookup[f["id"]] = font_path
                if f.get("name") and font_path:
                    font_name_lookup[f["name"].lower()] = font_path
        except Exception as e:
            logger.warning(f"Could not fetch custom fonts from DB: {e}")

        # Image-generation parameters — must mirror generate_template_spread_images
        ZOOM = 1.5
        MAX_WIDTH_LANDSCAPE = 1920
        MAX_WIDTH_PORTRAIT = 1080

        doc = fitz.open(source_pdf_path)
        try:
            for block in spread_blocks:
                block_type = block.get("type", "text")
                page_num = int(block.get("spread_id", 0))
                
                if page_num >= len(doc):
                    logger.warning(
                        f"Block spread_id={page_num} exceeds PDF page count {len(doc)} — skipping"
                    )
                    continue

                page = doc[page_num]

                # Compute spread-image dimensions (deterministic, same as editor)
                max_w = MAX_WIDTH_LANDSCAPE if orientation == "landscape" else MAX_WIDTH_PORTRAIT
                pix_w = page.rect.width * ZOOM
                pix_h = page.rect.height * ZOOM
                if pix_w > max_w:
                    ratio = max_w / pix_w
                    img_w = float(max_w)
                    img_h = pix_h * ratio
                else:
                    img_w = float(pix_w)
                    img_h = float(pix_h)

                # Scale factors: image pixels → PDF points
                sx = page.rect.width / img_w
                sy = page.rect.height / img_h

                # Block geometry in PDF points
                bx = float(block.get("x", 0)) * sx
                by = float(block.get("y", 0)) * sy
                bw = max(float(block.get("width", 200)) * sx, 20.0)
                bh = max(float(block.get("height", 50)) * sy, 15.0)

                # Handle IMAGE blocks
                if block_type == "image":
                    await self._render_image_block(
                        page, block, personalization_data,
                        bx, by, bw, bh
                    )
                    continue

                # Handle TEXT blocks
                if block_type == "text":
                    await self._render_text_block(
                        page, block, personalization_data,
                        bx, by, bw, bh, sx,
                        font_id_lookup, font_name_lookup
                    )
                    continue

                # Audio blocks are metadata-only anchors for the viewer.
                if block_type == "audio":
                    continue

            doc.save(output_path, incremental=False, garbage=4, deflate=True)
            logger.info(
                f"Overlaid {len(spread_blocks)} spread blocks onto PDF → {output_path}"
            )

        finally:
            doc.close()

    async def _render_image_block(
        self,
        page,
        block: Dict,
        personalization_data: Dict,
        bx: float, by: float, bw: float, bh: float
    ) -> None:
        """Render an image block onto the PDF page."""
        # Get the field key from allowed_fields or text_template
        allowed_fields = block.get("allowed_fields", [])
        field_key = None
        
        # First try allowed_fields array
        if allowed_fields and len(allowed_fields) > 0:
            field_key = allowed_fields[0]
            logger.info(f"Image block using field_key from allowed_fields: '{field_key}'")
        
        # Then try to extract from text_template like [photo] or [image]
        if not field_key:
            text_template = block.get("text_template", "")
            match = re.search(r'\[(\w+)\]', text_template)
            if match:
                field_key = match.group(1)
                logger.info(f"Image block using field_key from text_template: '{field_key}'")
        
        if not field_key:
            logger.warning(f"Image block {block.get('block_id')} has no field key — skipping. Block data: {block}")
            return
        
        # Get the image data from personalization
        # Log all available keys to help debug
        logger.info(f"Looking for field '{field_key}' in personalization_data keys: {list(personalization_data.keys())}")
        
        image_data = personalization_data.get(field_key)
        if not image_data:
            # Try case-insensitive match
            for key in personalization_data.keys():
                if key.lower() == field_key.lower():
                    image_data = personalization_data[key]
                    logger.info(f"Found image data with case-insensitive match: '{key}'")
                    break
        
        if not image_data:
            logger.warning(f"No image data for field '{field_key}' — available fields: {list(personalization_data.keys())}")
            return
        
        logger.info(f"Processing image block for field '{field_key}': {image_data}")
        
        # Handle different image data formats
        image_path = None
        
        # Backend root directory for resolving paths
        backend_root = Path(__file__).parent.parent
        uploads_dir = backend_root / "uploads"
        session_uploads_dir = uploads_dir / "sessions"
        
        if isinstance(image_data, dict):
            # Could be {"url": "...", "filename": "...", "display_name": "..."}
            # Direct filePath if available
            image_path = image_data.get("filePath") or image_data.get("file_path")
            
            if image_path and os.path.exists(image_path):
                logger.info(f"Using direct image path: {image_path}")
            else:
                # Try to resolve from URL or filename
                url = image_data.get("url", "")
                filename = image_data.get("filename", "")
                
                logger.info(f"Resolving image from URL: {url}, filename: {filename}")
                
                # Handle /api/personalization/uploads/{session_token}/{filename} format
                # These are actually stored in /uploads/sessions/{session_token}/{filename}
                if url.startswith("/api/personalization/uploads/"):
                    parts = url.replace("/api/personalization/uploads/", "").split("/")
                    if len(parts) >= 2:
                        session_token = parts[0]
                        file_name = parts[1]
                        # The actual storage path is /uploads/sessions/{token}/{filename}
                        potential_path = session_uploads_dir / session_token / file_name
                        if potential_path.exists():
                            image_path = str(potential_path)
                            logger.info(f"Found image at session path: {image_path}")
                        else:
                            logger.warning(f"Image not found at expected path: {potential_path}")
                
                # Handle /api/uploads/sessions/{token}/{filename} format
                if (not image_path or not os.path.exists(str(image_path))) and url.startswith("/api/uploads/sessions/"):
                    parts = url.replace("/api/uploads/sessions/", "").split("/")
                    if len(parts) >= 2:
                        session_token = parts[0]
                        file_name = parts[1]
                        potential_path = session_uploads_dir / session_token / file_name
                        if potential_path.exists():
                            image_path = str(potential_path)
                            logger.info(f"Found image at session path: {image_path}")
                
                # Try direct uploads folder with filename
                if not image_path or not os.path.exists(str(image_path)):
                    if filename:
                        # Try sessions subfolder first
                        for session_dir in session_uploads_dir.iterdir() if session_uploads_dir.exists() else []:
                            if session_dir.is_dir():
                                potential_path = session_dir / filename
                                if potential_path.exists():
                                    image_path = str(potential_path)
                                    logger.info(f"Found image by filename in session: {image_path}")
                                    break
                        
                        # Then try direct uploads folder
                        if not image_path or not os.path.exists(str(image_path)):
                            potential_path = uploads_dir / filename
                            if potential_path.exists():
                                image_path = str(potential_path)
                                logger.info(f"Found image in uploads dir: {image_path}")
                    elif url.startswith("/api/uploads/"):
                        filename = url.split("/")[-1]
                        potential_path = uploads_dir / filename
                        if potential_path.exists():
                            image_path = str(potential_path)
                            
        elif isinstance(image_data, str):
            # Direct path or URL
            if os.path.exists(image_data):
                image_path = image_data
            elif image_data.startswith("/api/uploads/sessions/"):
                parts = image_data.replace("/api/uploads/sessions/", "").split("/")
                if len(parts) >= 2:
                    session_token = parts[0]
                    file_name = parts[1]
                    potential_path = session_uploads_dir / session_token / file_name
                    if potential_path.exists():
                        image_path = str(potential_path)
            elif image_data.startswith("/api/uploads/"):
                filename = image_data.split("/")[-1]
                potential_path = uploads_dir / filename
                if potential_path.exists():
                    image_path = str(potential_path)
        
        if not image_path or not os.path.exists(str(image_path)):
            logger.warning(f"Image file not found for field '{field_key}': {image_path}, data: {image_data}")
            image_path = None
        
        try:
            rect = fitz.Rect(bx, by, bx + bw, by + bh)
            if image_path:
                page.insert_image(rect, filename=str(image_path))
                logger.info(f"Inserted image for field '{field_key}' at {rect} from {image_path}")
                return

            # Fallback: if filesystem path cannot be resolved, try fetching image bytes from URL.
            image_url = ""
            if isinstance(image_data, dict):
                image_url = image_data.get("url", "") or image_data.get("image_url", "")
            elif isinstance(image_data, str) and image_data.startswith(("http://", "https://", "/")):
                image_url = image_data

            if image_url:
                app_base_url = os.getenv("APP_BASE_URL", "http://localhost:3000").rstrip("/")
                fetch_url = image_url if image_url.startswith(("http://", "https://")) else urljoin(f"{app_base_url}/", image_url.lstrip("/"))
                with urlopen(fetch_url, timeout=15) as resp:
                    image_bytes = resp.read()
                page.insert_image(rect, stream=image_bytes)
                logger.info(f"Inserted image for field '{field_key}' at {rect} via URL fallback: {fetch_url}")
                return

            logger.warning(f"Skipping image block for field '{field_key}' - no valid file path or URL")
        except Exception as e:
            logger.error(f"Failed to insert image for field '{field_key}': {e}")

    async def _render_text_block(
        self,
        page,
        block: Dict,
        personalization_data: Dict,
        bx: float, by: float, bw: float, bh_raw: float, sx: float,
        font_id_lookup: Dict[str, str],
        font_name_lookup: Dict[str, str]
    ) -> None:
        """Render a text block onto the PDF page."""
        # Resolve placeholder text
        text = self._apply_placeholders(
            block.get("text_template", ""), personalization_data
        )
        if not text.strip():
            return

        # Font size in PDF points
        font_size_pdf = max(6.0, float(block.get("font_size", 24)) * sx)

        # Line height conversion:
        # Editor (Konva/CSS): lineHeight is a multiplier of FONT SIZE
        # PyMuPDF (fitz): lineheight is a multiplier of FONT'S NATURAL HEIGHT
        editor_line_height = float(block.get("line_height", 1.2))
        editor_line_height = max(0.5, min(editor_line_height, 4.0))
        FONT_NATURAL_HEIGHT_RATIO = 1.2
        line_height = editor_line_height / FONT_NATURAL_HEIGHT_RATIO

        # Letter spacing: editor uses ‰ of font size (per 1000)
        # We need to convert this to absolute spacing per character
        letter_spacing_permille = float(block.get("letter_spacing", 0))
        letter_spacing_pts = (letter_spacing_permille / 1000.0) * font_size_pdf

        # Color
        color = self._hex_to_rgb(block.get("color", "#000000"))

        # Alignment
        align_map = {
            "left": fitz.TEXT_ALIGN_LEFT,
            "center": fitz.TEXT_ALIGN_CENTER,
            "right": fitz.TEXT_ALIGN_RIGHT,
        }
        align = align_map.get(block.get("alignment", "left"), fitz.TEXT_ALIGN_LEFT)

        # Resolve font
        font_file = None
        font_id = block.get("font_id")
        font_family = block.get("font_family", "Helvetica")

        if font_id and font_id in font_id_lookup:
            candidate = font_id_lookup[font_id]
            if Path(candidate).exists():
                font_file = candidate
        elif font_family.lower() in font_name_lookup:
            candidate = font_name_lookup[font_family.lower()]
            if Path(candidate).exists():
                font_file = candidate

        # Calculate auto-adjusted height based on text content
        # First, estimate the number of lines needed
        estimated_height = self._calculate_text_height(
            text, bw, font_size_pdf, line_height, letter_spacing_pts, 
            font_file, font_family, block
        )
        
        # Use the larger of: estimated height or original block height
        bh = max(bh_raw, estimated_height)
        rect = fitz.Rect(bx, by, bx + bw, by + bh)

        # Use TextWriter path when:
        # - explicit letter spacing is requested, or
        # - text contains glyphs unsupported by the primary font (fallback needed).
        needs_unicode_fallback = self._text_needs_fallback(text, font_file, font_family, block)
        if letter_spacing_pts != 0 or needs_unicode_fallback:
            self._insert_text_with_letter_spacing(
                page, rect, text, font_size_pdf, color, align,
                line_height, letter_spacing_pts, font_file, font_family, block
            )
        else:
            # Standard insert_textbox for zero letter spacing
            insert_kwargs = dict(
                fontsize=font_size_pdf,
                color=color,
                align=align,
                lineheight=line_height,
            )
            if font_file:
                insert_kwargs.update(fontfile=font_file, fontname="custom")
            else:
                insert_kwargs["fontname"] = self._get_fitz_fontname(font_family, block)

            try:
                page.insert_textbox(rect, text, **insert_kwargs)
            except Exception as e:
                logger.warning(
                    f"insert_textbox failed for block {block.get('block_id')} "
                    f"(font={font_family}): {e} — retrying with Helvetica"
                )
                page.insert_textbox(
                    rect, text,
                    fontname=self._get_fitz_fontname("Helvetica", block),
                    fontsize=font_size_pdf,
                    color=color,
                    align=align,
                    lineheight=line_height,
                )

    def _insert_text_with_letter_spacing(
        self,
        page,
        rect: fitz.Rect,
        text: str,
        font_size: float,
        color: tuple,
        align: int,
        line_height: float,
        letter_spacing: float,
        font_file: Optional[str],
        font_family: str,
        block: Dict
    ) -> None:
        """
        Insert text with custom letter spacing using character-by-character placement.
        Includes word wrapping to fit within the rect width.
        Falls back to regular insert_textbox if spacing causes issues.
        """
        try:
            primary_font = self._build_primary_font(font_file, font_family, block)
            fallback_fonts = self._load_fallback_fonts()

            # Calculate available width and line spacing
            available_width = rect.width
            line_spacing = font_size * line_height
            
            # Helper function to calculate text width with letter spacing
            def calc_text_width(txt):
                width = 0
                for i, char in enumerate(txt):
                    font_for_char = self._pick_font_for_char(char, primary_font, fallback_fonts)
                    if font_for_char is None:
                        continue
                    width += font_for_char.text_length(char, fontsize=font_size)
                    if i < len(txt) - 1:
                        width += letter_spacing
                return width
            
            # Word wrap the text
            def wrap_text(input_text):
                wrapped_lines = []
                # First split by explicit newlines
                paragraphs = input_text.split('\n')
                
                for paragraph in paragraphs:
                    if not paragraph.strip():
                        wrapped_lines.append('')
                        continue
                    
                    words = paragraph.split(' ')
                    current_line = ''
                    
                    for word in words:
                        if not current_line:
                            # First word on line
                            test_line = word
                        else:
                            # Add space and word
                            test_line = current_line + ' ' + word
                        
                        test_width = calc_text_width(test_line)
                        
                        if test_width <= available_width:
                            current_line = test_line
                        else:
                            # Line would be too long, wrap
                            if current_line:
                                wrapped_lines.append(current_line)
                            current_line = word
                            
                            # Check if single word is too long (hyphenate it)
                            if calc_text_width(word) > available_width:
                                # Word is too long, we need to break it
                                chars = list(word)
                                partial = ''
                                for char in chars:
                                    test_partial = partial + char
                                    if calc_text_width(test_partial) <= available_width:
                                        partial = test_partial
                                    else:
                                        if partial:
                                            wrapped_lines.append(partial)
                                        partial = char
                                current_line = partial
                    
                    if current_line:
                        wrapped_lines.append(current_line)
                
                return wrapped_lines
            
            # Wrap the text
            lines = wrap_text(text)
            
            # Current y position
            y_pos = rect.y0 + font_size  # Start from top with baseline offset
            
            for line in lines:
                if not line.strip():
                    y_pos += line_spacing
                    continue
                
                # Stop if we exceed rect height
                if y_pos > rect.y1:
                    break
                
                # Calculate total width with letter spacing
                total_width = calc_text_width(line)
                
                # Calculate starting x based on alignment
                if align == fitz.TEXT_ALIGN_CENTER:
                    x_pos = rect.x0 + (rect.width - total_width) / 2
                elif align == fitz.TEXT_ALIGN_RIGHT:
                    x_pos = rect.x1 - total_width
                else:  # LEFT
                    x_pos = rect.x0
                
                # Ensure x_pos doesn't go before rect
                x_pos = max(x_pos, rect.x0)
                
                # Insert each character
                tw = fitz.TextWriter(page.rect)
                current_x = x_pos
                
                for i, char in enumerate(line):
                    if current_x >= rect.x1:
                        break  # Stop if we exceed the rect width

                    if self._emoji_image_fallback_enabled and self._is_emoji_char(char):
                        emoji_bytes = self._get_emoji_image_bytes(char)
                        if emoji_bytes:
                            emoji_w = font_size * 1.05
                            emoji_h = font_size * 1.05
                            emoji_y0 = y_pos - (font_size * 0.85)
                            emoji_rect = fitz.Rect(current_x, emoji_y0, current_x + emoji_w, emoji_y0 + emoji_h)
                            try:
                                page.insert_image(emoji_rect, stream=emoji_bytes)
                                current_x += emoji_w + letter_spacing
                                continue
                            except Exception:
                                pass

                    font_for_char = self._pick_font_for_char(char, primary_font, fallback_fonts)
                    if font_for_char is None:
                        continue
                    
                    tw.append(
                        (current_x, y_pos),
                        char,
                        font=font_for_char,
                        fontsize=font_size
                    )
                    char_width = font_for_char.text_length(char, fontsize=font_size)
                    current_x += char_width + letter_spacing
                
                # Write to page
                tw.write_text(page, color=color)
                
                y_pos += line_spacing
                    
        except Exception as e:
            logger.warning(f"Letter spacing insertion failed: {e} — falling back to standard textbox")
            # Fallback to standard insert_textbox without letter spacing
            insert_kwargs = dict(
                fontsize=font_size,
                color=color,
                align=align,
                lineheight=line_height,
            )
            if font_file:
                insert_kwargs.update(fontfile=font_file, fontname="custom")
            else:
                insert_kwargs["fontname"] = self._get_fitz_fontname(font_family, block)
            
            page.insert_textbox(rect, text, **insert_kwargs)

    # ------------------------------------------------------------------
    # Text Height Calculation
    # ------------------------------------------------------------------
    
    def _calculate_text_height(
        self,
        text: str,
        width: float,
        font_size: float,
        line_height: float,
        letter_spacing: float,
        font_file: Optional[str],
        font_family: str,
        block: Dict
    ) -> float:
        """
        Calculate the required height for text to fit within the given width.
        Text will wrap within the width, and height is auto-calculated.
        """
        try:
            primary_font = self._build_primary_font(font_file, font_family, block)
            fallback_fonts = self._load_fallback_fonts()
            
            # Calculate available width
            available_width = width
            
            # Helper function to calculate text width with letter spacing
            def calc_text_width(txt):
                total_width = 0
                for i, char in enumerate(txt):
                    font_for_char = self._pick_font_for_char(char, primary_font, fallback_fonts)
                    if font_for_char is None:
                        continue
                    total_width += font_for_char.text_length(char, fontsize=font_size)
                    if i < len(txt) - 1:
                        total_width += letter_spacing
                return total_width
            
            # Word wrap the text and count lines
            def count_wrapped_lines(input_text):
                line_count = 0
                paragraphs = input_text.split('\n')
                
                for paragraph in paragraphs:
                    if not paragraph.strip():
                        line_count += 1
                        continue
                    
                    words = paragraph.split(' ')
                    current_line = ''
                    
                    for word in words:
                        if not current_line:
                            test_line = word
                        else:
                            test_line = current_line + ' ' + word
                        
                        test_width = calc_text_width(test_line)
                        
                        if test_width <= available_width:
                            current_line = test_line
                        else:
                            if current_line:
                                line_count += 1
                            current_line = word
                            
                            # Check if single word is too long
                            if calc_text_width(word) > available_width:
                                # Word needs to be broken
                                chars = list(word)
                                partial = ''
                                for char in chars:
                                    test_partial = partial + char
                                    if calc_text_width(test_partial) <= available_width:
                                        partial = test_partial
                                    else:
                                        if partial:
                                            line_count += 1
                                        partial = char
                                current_line = partial
                    
                    if current_line:
                        line_count += 1
                
                return max(1, line_count)
            
            # Count lines
            num_lines = count_wrapped_lines(text)
            
            # Calculate total height: lines * (font_size * line_height) + padding
            line_spacing = font_size * line_height
            total_height = num_lines * line_spacing + font_size * 0.5  # Add padding
            
            return total_height
            
        except Exception as e:
            logger.warning(f"Failed to calculate text height: {e}")
            # Fallback: estimate based on text length
            chars_per_line = max(1, int(width / (font_size * 0.6)))
            estimated_lines = max(1, len(text) // chars_per_line + 1)
            return estimated_lines * font_size * line_height + font_size

    # ------------------------------------------------------------------
    # Font Helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _hex_to_rgb(hex_color: str) -> tuple:
        """Convert CSS hex color (#RRGGBB) to fitz RGB tuple (0.0–1.0)."""
        h = hex_color.lstrip("#")
        if len(h) == 6:
            return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255)
        return (0.0, 0.0, 0.0)

    @staticmethod
    def _get_fitz_fontname(font_family: str, block: Dict) -> str:
        """Map font family + bold/italic flags to a fitz built-in font name."""
        bold = block.get("font_weight") == "bold"
        italic = block.get("italic", False)
        fam = font_family.lower()

        if any(k in fam for k in ("helvetica", "arial", "sans")):
            return ("hebi" if bold and italic else "hebo" if bold else "heit" if italic else "helv")
        if any(k in fam for k in ("times", "serif", "georgia", "palatino", "garamond")):
            return ("tibi" if bold and italic else "tibo" if bold else "tiit" if italic else "tiro")
        if any(k in fam for k in ("courier", "mono", "typewriter", "inconsolata")):
            return ("cobi" if bold and italic else "cobo" if bold else "coit" if italic else "cour")
        # Default
        return ("hebi" if bold and italic else "hebo" if bold else "heit" if italic else "helv")

    def _build_primary_font(self, font_file: Optional[str], font_family: str, block: Dict):
        """Create the preferred font for rendering a text block."""
        if font_file and Path(font_file).exists():
            return fitz.Font(fontfile=font_file)
        return fitz.Font(self._get_fitz_fontname(font_family, block))

    @staticmethod
    def _is_font_fallback_enabled() -> bool:
        """
        Runtime toggle for unicode/emoji font fallback.
        Default ON to preserve current committed behavior.
        """
        raw = os.getenv("PDF_ENABLE_FONT_FALLBACK", "true").strip().lower()
        return raw not in ("0", "false", "no", "off")

    @staticmethod
    def _is_emoji_image_fallback_enabled() -> bool:
        """
        Optional Phase-1 fallback: render emoji as color images.
        Default OFF so existing deployments remain unchanged.
        """
        raw = os.getenv("PDF_ENABLE_EMOJI_IMAGE_FALLBACK", "false").strip().lower()
        return raw in ("1", "true", "yes", "on")

    def _load_fallback_fonts(self) -> List:
        """
        Load unicode/emoji fallback fonts once per processor instance.
        This is additive and non-breaking: if files are missing, flow remains unchanged.
        """
        if not self._font_fallback_enabled:
            return []

        if self._fallback_fonts_cache is not None:
            return self._fallback_fonts_cache

        fonts: List = []

        # Optional env override for explicit deployments.
        env_paths = os.getenv("PDF_FALLBACK_FONT_PATHS", "")
        candidates = [p.strip() for p in env_paths.split(";") if p.strip()]

        # Safe defaults under backend/fonts.
        default_dir = Path(__file__).parent.parent / "fonts"
        candidates.extend([
            str(default_dir / "NotoSans-Regular.ttf"),
            str(default_dir / "NotoSansSymbols-Regular.ttf"),
            str(default_dir / "NotoEmoji-Regular.ttf"),
            str(default_dir / "NotoColorEmoji.ttf"),
        ])

        # De-duplicate while preserving order.
        seen = set()
        unique_candidates = []
        for path in candidates:
            if path not in seen:
                seen.add(path)
                unique_candidates.append(path)

        for path in unique_candidates:
            try:
                p = Path(path)
                if p.exists():
                    fonts.append(fitz.Font(fontfile=str(p)))
                    logger.info(f"Loaded PDF fallback font: {p.name}")
            except Exception as e:
                logger.warning(f"Could not load fallback font '{path}': {e}")

        # Always keep built-in Helvetica as a final fallback baseline.
        try:
            fonts.append(fitz.Font("helv"))
        except Exception:
            pass

        self._fallback_fonts_cache = fonts
        return fonts

    def _pick_font_for_char(self, char: str, primary_font, fallback_fonts: List):
        """Return first renderable font for char, or None for non-renderable format chars."""
        if not self._font_fallback_enabled:
            return primary_font

        # Skip control / emoji formatting code points that often become tofu boxes in PDFs.
        # FE0F (emoji variation selector), FE0E (text variation selector), ZWJ.
        if char in ("\n", "\r", "\t", "\ufe0f", "\ufe0e", "\u200d"):
            return None

        if ord(char) < 32:
            return primary_font

        try:
            if primary_font.text_length(char, fontsize=12) > 0:
                return primary_font
        except Exception:
            pass

        for fb in fallback_fonts:
            try:
                if fb.text_length(char, fontsize=12) > 0:
                    return fb
            except Exception:
                continue
        # Do not force unsupported glyphs into primary font (causes tofu/squares).
        return None

    def _text_needs_fallback(self, text: str, font_file: Optional[str], font_family: str, block: Dict) -> bool:
        """Fast check to preserve existing insert_textbox path when possible."""
        if not self._font_fallback_enabled:
            return False

        try:
            primary = self._build_primary_font(font_file, font_family, block)
            fallback_fonts = self._load_fallback_fonts()
            for ch in text:
                if self._emoji_image_fallback_enabled and self._is_emoji_char(ch):
                    return True
                if ch in ("\n", "\r", "\t", " "):
                    continue
                chosen = self._pick_font_for_char(ch, primary, fallback_fonts)
                if chosen is not primary:
                    return True
            return False
        except Exception:
            # If uncertain, keep prior safer path (no forced fallback mode).
            return False
    
    def _apply_placeholders(self, text_template: str, personalization_data: Dict) -> str:
        """
        Replace [field_key] placeholders with actual values.
        
        Handles:
        - Simple string values (text, textarea content)
        - Dict values with 'value' or 'text' keys (textarea structures)
        - Image fields are NOT replaced here (handled by _render_image_block)
        """
        result = text_template
        
        placeholders = re.findall(r'\[(\w+)\]', text_template)
        
        for placeholder in placeholders:
            value = personalization_data.get(placeholder, "")
            
            if isinstance(value, dict):
                # Could be textarea data: {"value": "...", "type": "textarea"}
                # Or image data: {"url": "...", "filePath": "...", "display_name": "..."}
                if "value" in value:
                    # Textarea or structured text field
                    value = value.get("value", "")
                elif "text" in value:
                    # Alternative textarea format
                    value = value.get("text", "")
                elif "url" in value or "filePath" in value:
                    # Image field - don't replace in text, will be handled by image block
                    # Return empty string to avoid showing image metadata as text
                    value = ""
                else:
                    # Unknown dict format, try to get a reasonable string
                    value = value.get("display_name", "") or value.get("name", "") or ""
            elif value is None:
                value = ""
            
            # Convert to string and preserve newlines for multiline content
            value_str = str(value)
            result = result.replace(f"[{placeholder}]", value_str)
        
        return result

    # ------------------------------------------------------------------
    # Emoji image fallback helpers (Phase 1)
    # ------------------------------------------------------------------

    @staticmethod
    def _is_emoji_char(ch: str) -> bool:
        cp = ord(ch)
        return (
            0x1F300 <= cp <= 0x1FAFF or
            0x2600 <= cp <= 0x27BF or
            cp in (0x2764, 0x263A)
        )

    def _get_emoji_image_bytes(self, ch: str) -> Optional[bytes]:
        if ch in self._emoji_image_cache:
            return self._emoji_image_cache[ch]

        code = f"{ord(ch):x}"
        urls = [
            f"https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/{code}.png",
            f"https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/72x72/{code}.png",
        ]

        for url in urls:
            try:
                with urlopen(url, timeout=4) as resp:
                    data = resp.read()
                    if data:
                        self._emoji_image_cache[ch] = data
                        return data
            except Exception:
                continue

        self._emoji_image_cache[ch] = None
        return None
    
    async def _generate_flipbook(
        self,
        session: Dict,
        pdf_path: str,
        convert_func: Callable
    ) -> Dict:
        """Generate flipbook from personalized PDF"""
        
        snapshot = session.get("template_snapshot", {})
        personalization_data = session.get("personalization_data", {})
        
        # Use template title directly (no name prefix)
        storybook_title = snapshot.get("title", "Storybook")
        
        # Get customer name for metadata (not for title)
        customer_name = ""
        for field_key in ["child_name", "son_name", "daughter_name", "baby_name", "name", "requested_name"]:
            if field_key in personalization_data:
                val = personalization_data[field_key]
                if isinstance(val, str) and val.strip():
                    customer_name = val.strip()
                    break
        
        # Fallback to legacy requested_name
        if not customer_name:
            customer_name = session.get("requested_name", "")
        
        # Get password from view_password field (built-in system field) or legacy password field
        password = personalization_data.get("view_password") or personalization_data.get("password")
        voice_note = personalization_data.get("voice_note")
        
        # Get styling defaults
        styling_defaults = snapshot.get("stylingDefaults")
        
        # Extract audio blocks
        spread_blocks = snapshot.get("spread_blocks", [])
        audio_blocks = [b for b in spread_blocks if b.get("type") == "audio"]
        
        # Convert to flipbook
        flipbook_data = await convert_func(
            pdf_path=pdf_path,
            title=storybook_title,
            customer_name=customer_name,
            password=password,
            styling_defaults=styling_defaults,
            voice_note=voice_note,
            audio_blocks=audio_blocks
        )
        
        logger.info(f"Flipbook generated for session {session['session_token']}: {flipbook_data['storybookId']}")
        
        return flipbook_data
    
    async def _send_delivery_email(self, session: Dict, flipbook_data: Dict):
        """Send delivery email to customer"""
        try:
            from automation.email_sender import EmailSender
            
            customer_email = session.get("customer_email")
            if not customer_email:
                logger.warning(f"No email for session {session['session_token']}")
                return
            
            customer_name = session.get("customer_name", "Friend")
            personalization_data = session.get("personalization_data", {})
            
            # Try to get name from personalization data
            for field_key in ["child_name", "son_name", "daughter_name", "baby_name", "name"]:
                if field_key in personalization_data:
                    val = personalization_data[field_key]
                    if isinstance(val, str) and val.strip():
                        customer_name = val.strip()
                        break
            
            # Get storybook title
            storybook = await self.db.storybooks.find_one(
                {"id": flipbook_data["storybookId"]},
                {"title": 1}
            )
            storybook_title = storybook.get("title") if storybook else f"{customer_name}'s Storybook"
            
            # Build full URL
            base_url = os.getenv("APP_BASE_URL", "http://localhost:3000").rstrip('/')
            full_view_url = f"{base_url}{flipbook_data['customerViewUrl']}"
            
            # Get password from view_password (system field) or legacy password field
            password = personalization_data.get("view_password") or personalization_data.get("password")
            
            email_sent = await EmailSender.send_storybook_delivery_email(
                to_email=customer_email,
                customer_name=customer_name,
                storybook_title=storybook_title,
                customer_view_url=full_view_url,
                password=password,
                order_id=session.get("order_id", "")
            )
            
            # Update session with delivery email status
            if email_sent:
                await self.db.personalization_sessions.update_one(
                    {"session_token": session["session_token"]},
                    {"$set": {
                        "delivery_email_sent": True,
                        "delivery_email_sent_at": datetime.now(timezone.utc).isoformat()
                    }}
                )
            
            logger.info(f"Delivery email {'sent' if email_sent else 'FAILED'} for session {session['session_token']}")
            
        except Exception as e:
            logger.error(f"Email delivery failed for session {session['session_token']}: {str(e)}")
            
    async def _generate_greeting_card(
        self,
        session: Dict,
        gc_image: str,
        gc_storage_key: str,
        gc_blocks: List[Dict],
        personalization_data: Dict,
        customer_view_url: str
    ) -> str:
        """Generate greeting card using PyMuPDF and the SpreadBlockEditor infrastructure"""
        backend_root = Path(__file__).parent.parent
        uploads_dir = backend_root / "uploads"
        greeting_cards_dir = uploads_dir / "greeting_cards"
        greeting_cards_dir.mkdir(exist_ok=True, parents=True)
        
        session_token = session["session_token"]
        output_filename = f"card_{session_token}.png"
        output_path = greeting_cards_dir / output_filename
        
        # 1. Resolve base image path — gc_image may be a URL like /api/uploads/...
        #    or an absolute/relative file path (legacy). Try multiple strategies.
        base_image_path = None
        if gc_image:
            candidates = [gc_image]
            # If it looks like a URL path, strip /api/ to get the local relative path
            if gc_image.startswith("/api/"):
                candidates.append(gc_image[len("/api/"):])
            for candidate in candidates:
                resolved = backend_root / candidate.lstrip("/")
                if os.path.exists(str(resolved)):
                    base_image_path = str(resolved)
                    break
            # Also try as an absolute path (legacy)
            if not base_image_path and os.path.isabs(gc_image) and os.path.exists(gc_image):
                base_image_path = gc_image
        if not base_image_path and gc_storage_key:
            blob = storage.get_bytes(gc_storage_key)
            if blob:
                temp_base_path = greeting_cards_dir / f"temp_base_{session_token}.png"
                temp_base_path.write_bytes(blob)
                base_image_path = str(temp_base_path)
                
        if not base_image_path:
            raise ValueError("Greeting card base image not found")

        # 2. Build font lookups
        font_id_lookup: Dict[str, str] = {}
        font_name_lookup: Dict[str, str] = {}
        try:
            fonts_list = await self.db.assets.find({"type": "font"}, {"_id": 0}).to_list(100)
            for f in fonts_list:
                font_path = f.get("filePath")
                if (not font_path or not Path(font_path).exists()) and f.get("storageKey"):
                    font_blob = storage.get_bytes(f["storageKey"])
                    if font_blob:
                        restored_path = backend_root / "assets" / "fonts" / f.get("filename", f"{f.get('id', 'font')}.ttf")
                        restored_path.parent.mkdir(parents=True, exist_ok=True)
                        restored_path.write_bytes(font_blob)
                        font_path = str(restored_path)
                if not font_path:
                    continue
                if f.get("id") and font_path:
                    font_id_lookup[f["id"]] = font_path
                if f.get("name") and font_path:
                    font_name_lookup[f["name"].lower()] = font_path
        except Exception as e:
            logger.warning(f"Could not fetch custom fonts for greeting card: {e}")

        # 3. Render using Pillow — block coordinates map 1:1 to image pixels
        import qrcode
        from PIL import Image as PILImage, ImageDraw, ImageFont

        base_img = PILImage.open(base_image_path).convert("RGB")
        img_w, img_h = base_img.size
        draw = ImageDraw.Draw(base_img)

        # The editor stores coordinates in image-pixel space:
        #   block.x = canvas_x / (780 / img.naturalWidth) = canvas_x * img.naturalWidth / 780
        # So block.x is already in image-pixel coordinates. No scaling needed.

        logger.info(f"[GC] Total blocks to render: {len(gc_blocks)}")
        logger.info(f"[GC] Block types: {[b.get('type','text') for b in gc_blocks]}")
        logger.info(f"[GC] Personalization data: {personalization_data}")

        for block in gc_blocks:
            block_type = block.get("type", "text")
            bx = int(float(block.get("x", 0)))
            by = int(float(block.get("y", 0)))
            bw = int(float(block.get("width", 200)))
            bh = int(float(block.get("height", 50)))
            logger.info(f"[GC] Processing block type='{block_type}' at ({bx},{by}) size=({bw}x{bh})")

            if block_type == "qr_code":
                # Generate QR Code pointing to the storybook
                app_base_url = os.environ.get("APP_BASE_URL", "http://localhost:3000").rstrip("/")
                full_view_url = f"{app_base_url}{customer_view_url}"
                logger.info(f"Generating QR code for URL: {full_view_url}")

                qr = qrcode.QRCode(
                    version=1,
                    error_correction=qrcode.constants.ERROR_CORRECT_H,
                    box_size=10,
                    border=1,
                )
                qr.add_data(full_view_url)
                qr.make(fit=True)
                qr_pil = qr.make_image(fill_color="black", back_color="white").convert("RGB")
                qr_pil = qr_pil.resize((bw, bh), PILImage.LANCZOS)
                base_img.paste(qr_pil, (bx, by))
                logger.info(f"QR code placed at ({bx},{by}) size ({bw}x{bh})")

            elif block_type == "text":
                # Resolve text with placeholders
                text = self._apply_placeholders(
                    block.get("text_template", ""), personalization_data
                )
                if not text.strip():
                    continue

                # Font size — stored value maps to image pixels
                font_size = max(8, int(float(block.get("font_size", 24))))
                color = block.get("color", "#000000")

                # Resolve font
                pil_font = None
                font_id = block.get("font_id")
                font_family = block.get("font_family", "Helvetica")

                font_file = None
                if font_id and font_id in font_id_lookup:
                    candidate = font_id_lookup[font_id]
                    if Path(candidate).exists():
                        font_file = candidate
                elif font_family.lower() in font_name_lookup:
                    candidate = font_name_lookup[font_family.lower()]
                    if Path(candidate).exists():
                        font_file = candidate

                try:
                    if font_file:
                        pil_font = ImageFont.truetype(font_file, font_size)
                    else:
                        pil_font = ImageFont.truetype("arial.ttf", font_size)
                except Exception:
                    try:
                        fallback_path = backend_root / "assets" / "fonts" / "NotoSans-Regular.ttf"
                        if fallback_path.exists():
                            pil_font = ImageFont.truetype(str(fallback_path), font_size)
                        else:
                            pil_font = ImageFont.load_default()
                    except Exception:
                        pil_font = ImageFont.load_default()

                # Draw text with word wrapping
                alignment = block.get("alignment", "left")
                self._draw_wrapped_text(
                    draw, text, bx, by, bw, bh,
                    pil_font, color, alignment
                )
                logger.info(f"Text block placed at ({bx},{by}): '{text[:40]}...'")

            elif block_type == "image":
                await self._render_gc_image_block(
                    base_img, block, personalization_data, bx, by, bw, bh
                )

        # 4. Save output
        base_img.save(str(output_path), "PNG", quality=95)
        logger.info(f"Greeting card saved: {output_path}")

        # 5. Upload to object storage
        storage_key = storage.build_key("greeting-cards", output_filename)
        with open(output_path, "rb") as fh:
            storage.upload_bytes(storage_key, fh.read(), content_type="image/png")

        logger.info(f"Greeting card generated: {output_path}")
        return f"/api/uploads/greeting_cards/{output_filename}"

    def _draw_wrapped_text(self, draw, text, x, y, max_width, max_height, font, color, alignment="left"):
        """Draw text with word wrapping within a bounding box using Pillow, preserving explicit newlines."""
        paragraphs = text.split('\n')
        lines = []

        for paragraph in paragraphs:
            if not paragraph.strip():
                lines.append("") # Keep empty lines for spacing
                continue
                
            words = paragraph.split()
            current_line = ""

            for word in words:
                test_line = f"{current_line} {word}".strip() if current_line else word
                bbox = draw.textbbox((0, 0), test_line, font=font)
                text_width = bbox[2] - bbox[0]
                if text_width <= max_width:
                    current_line = test_line
                else:
                    if current_line:
                        lines.append(current_line)
                    current_line = word

            if current_line:
                lines.append(current_line)

        # Draw each line
        line_y = y
        for line in lines:
            bbox = draw.textbbox((0, 0), line, font=font)
            line_width = bbox[2] - bbox[0]
            line_height = bbox[3] - bbox[1]

            if alignment == "center":
                line_x = x + (max_width - line_width) / 2
            elif alignment == "right":
                line_x = x + max_width - line_width
            else:
                line_x = x

            # Allow vertical overflow to prevent cutting off custom notes
            # if line_y + line_height > y + max_height:
            #     break  # Don't overflow the bounding box

            draw.text((line_x, line_y), line, font=font, fill=color)
            line_y += line_height + 4  # 4px line gap

    async def _render_gc_image_block(self, base_img, block, personalization_data, bx, by, bw, bh):
        """Render an image block onto the greeting card using Pillow."""
        from PIL import Image as PILImage
        try:
            logger.info(f"[GC_IMAGE] Starting image block render. Block: {block}")
            logger.info(f"[GC_IMAGE] Personalization data keys: {list(personalization_data.keys())}")
            logger.info(f"[GC_IMAGE] Full personalization data: {personalization_data}")
            
            allowed = block.get("allowed_fields", [])
            logger.info(f"[GC_IMAGE] allowed_fields: {allowed}")
            
            field_key = allowed[0] if allowed else "image"
            logger.info(f"[GC_IMAGE] Using field_key: '{field_key}'")
            
            img_value = personalization_data.get(field_key, "")
            
            # Fallback for old templates that used different keys (like 'couple_image') 
            # while the form now forces the 'image' key
            if not img_value and field_key != "image" and "image" in personalization_data:
                logger.info(f"[GC_IMAGE] No value for '{field_key}', falling back to 'image' key")
                field_key = "image"
                img_value = personalization_data.get("image", "")
                
            logger.info(f"[GC_IMAGE] img_value for key '{field_key}': {img_value} (type={type(img_value).__name__})")
            if not img_value:
                logger.warning(f"[GC_IMAGE] No value found for field_key '{field_key}' — skipping")
                return
            
            # Personalization form uploads save image data as a dictionary
            if isinstance(img_value, dict):
                img_url = img_value.get("url", "")
                logger.info(f"[GC_IMAGE] Extracted URL from dict: '{img_url}'")
            else:
                img_url = str(img_value)
                logger.info(f"[GC_IMAGE] Using string value as URL: '{img_url}'")
                
            if not img_url:
                logger.warning("[GC_IMAGE] img_url is empty after extraction — skipping")
                return

            img_data = None
            # 1. Try Object Storage first if it's an uploaded file
            if img_url.startswith("/api/uploads/") or img_url.startswith("/api/personalization/uploads/"):
                clean_img_url = img_url.split("?")[0]
                
                # Check for personalization uploads which map to the 'sessions' folder in object storage
                if clean_img_url.startswith("/api/personalization/uploads/"):
                    rel_path = clean_img_url.replace("/api/personalization/uploads/", "", 1).lstrip("/")
                    storage_key = f"sessions/{rel_path}"
                else:
                    storage_key = clean_img_url.replace("/api/uploads/", "", 1).lstrip("/")
                
                logger.info(f"[GC_IMAGE] Trying object storage with key: '{storage_key}'")
                blob = storage.get_bytes(storage_key)
                if blob:
                    img_data = blob
                    logger.info(f"[GC_IMAGE] ✓ Got {len(blob)} bytes from object storage")
                else:
                    logger.warning(f"[GC_IMAGE] ✗ Object storage returned None for key '{storage_key}'")

            # 2. Try Local Filesystem
            if not img_data and img_url.startswith("/api/"):
                clean_img_url = img_url.split("?")[0]
                
                if clean_img_url.startswith("/api/personalization/uploads/"):
                    rel_path = clean_img_url.replace("/api/personalization/uploads/", "", 1).lstrip("/")
                    backend_root = Path(__file__).parent.parent
                    local_path = backend_root / "uploads" / "sessions" / rel_path
                else:
                    rel_path = clean_img_url.replace("/api/", "", 1).lstrip("/")
                    backend_root = Path(__file__).parent.parent
                    local_path = backend_root / rel_path
                
                logger.info(f"[GC_IMAGE] Trying local filesystem: '{local_path}' exists={local_path.exists()}")
                if local_path.exists():
                    img_data = local_path.read_bytes()
                    logger.info(f"[GC_IMAGE] ✓ Got {len(img_data)} bytes from local file")
            
            # 3. Try Absolute HTTP URL
            if not img_data and img_url.startswith("http"):
                import urllib.request
                logger.info(f"[GC_IMAGE] Trying HTTP fetch: '{img_url}'")
                try:
                    req = urllib.request.Request(img_url, headers={'User-Agent': 'Mozilla/5.0'})
                    img_data = urllib.request.urlopen(req).read()
                    logger.info(f"[GC_IMAGE] ✓ Got {len(img_data)} bytes from HTTP")
                except Exception as e:
                    logger.warning(f"[GC_IMAGE] ✗ HTTP fetch failed: {e}")
            
            if img_data:
                overlay = PILImage.open(io.BytesIO(img_data)).convert("RGB")
                overlay = overlay.resize((bw, bh), PILImage.LANCZOS)
                base_img.paste(overlay, (bx, by))
                logger.info(f"[GC_IMAGE] ✓ Image pasted at ({bx},{by}) size ({bw}x{bh})")
            else:
                logger.error(f"[GC_IMAGE] ✗ FAILED to load image data from any source for URL: '{img_url}'")
        except Exception as e:
            logger.error(f"[GC_IMAGE] Exception in _render_gc_image_block: {e}", exc_info=True)

    async def _cleanup_pdf(self, pdf_path: str):
        """Delete personalized PDF to save storage"""
        try:
            if os.path.exists(pdf_path):
                os.remove(pdf_path)
                logger.info(f"Cleaned up personalized PDF: {pdf_path}")
        except Exception as e:
            logger.warning(f"Could not delete PDF {pdf_path}: {str(e)}")
