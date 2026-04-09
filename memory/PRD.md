# Storybook Personalization Platform - PRD

## Original Problem Statement
Migrate the spread block editor from Fabric.js to Konva.js (react-konva) for better React integration and performance. Also fix the line-height bug where text line height in the editor doesn't match the final generated PDF output.

## Architecture
- **Frontend**: React with react-konva for canvas editing
- **Backend**: FastAPI (Python) with PyMuPDF for PDF generation
- **Database**: MongoDB

## User Personas
1. **Admin/Creator**: Creates and manages storybook templates, defines personalization fields, positions text blocks on spreads
2. **Buyer/Customer**: Personalizes storybooks by filling in personalization forms
3. **Viewer**: Views the final generated personalized storybook

## Core Requirements
1. Visual spread editor for positioning text blocks on PDF pages
2. Personalization system with dynamic field definitions
3. PDF generation with text overlay matching editor preview
4. Flipbook viewer for customers

## What's Been Implemented

### January 2026 - Konva.js Migration & Line Height Fix

**Konva.js Migration (SpreadBlockEditor.js)**
- Replaced Fabric.js canvas with react-konva Stage/Layer components
- Implemented TextBlock component with Konva Text for draggable/resizable text
- Added Transformer component for resize handles and rotation
- Maintained all existing functionality: add block, delete, select, save, preview
- Preserved backward compatibility with existing block data structure

**Line Height Bug Fix (personalization_processor.py)**
- Fixed line height calculation mismatch between editor and PDF output
- Editor (Konva/CSS): lineHeight is a multiplier of FONT SIZE
- PyMuPDF (fitz): lineheight is a multiplier of font's natural height (ascender - descender)
- Applied conversion formula: fitz_lineheight = editor_lineHeight / 1.2

### January 2026 - PDF Output Fidelity Fixes

**Letter Spacing Fix**
- Implemented `_insert_text_with_letter_spacing()` method using PyMuPDF TextWriter
- Character-by-character placement with custom spacing between characters
- Falls back to standard insert_textbox when letter_spacing is 0

**Textarea Content Rendering Fix**
- Updated `_apply_placeholders()` to properly handle dict values with 'value' key
- Supports textarea structures like {"value": "multiline\ntext", "type": "textarea"}
- Preserves newlines for multiline content

**Image Block Rendering Fix**
- Added `_render_image_block()` method for actual image insertion
- Uses PyMuPDF's `page.insert_image()` with proper rect coordinates
- Resolves image paths from personalization data (filePath, url, uploads)
- Handles session upload directory structure (/uploads/sessions/{token}/)

### January 2026 - Text Wrapping & Image Rendering Fixes

**Text Wrapping with Letter Spacing**
- Fixed `_insert_text_with_letter_spacing()` to include proper word wrapping
- Text now wraps to fit within rect.width while maintaining letter spacing
- Handles long words by breaking them at character level if necessary
- Supports explicit newlines (\n) within text

**Image Path Resolution Fix**
- Updated to handle `/api/personalization/uploads/{token}/{filename}` URL format
- Maps to actual storage path `/uploads/sessions/{token}/{filename}`
- Added comprehensive logging for debugging image path resolution
- Case-insensitive field key matching as fallback

**Image Field Key Extraction**
- Improved logging to show which field key is being used
- Checks `allowed_fields` array first, then `text_template`
- Logs available personalization_data keys when field is not found

**Editable Position/Dimension Controls**
- Added editable X, Y position fields in text block config panel
- Added editable Width, Height dimension fields in text block config panel
- Controls update block properties in real-time

**Image Block Support**
- Added "Add Image Block" button in toolbar
- Created ImageBlock component with 4:3 aspect ratio placeholder
- Created ImageBlockConfigPanel with:
  - Image field dropdown selection
  - Manual field key input
  - Editable X, Y, Width, Height controls
  - Quick Size buttons for 4:3 ratios (Small/Medium/Large)

**Image Crop Modal (PersonalizationForm)**
- Added react-image-crop library for image cropping
- Implemented crop modal with 4:3 aspect ratio enforcement
- Crops and uploads image after user confirmation
- Integrated with existing image upload flow

**Files Modified:**
- `/app/frontend/src/pages/SpreadBlockEditor.js` - Full rewrite using react-konva, added image blocks
- `/app/frontend/src/pages/PersonalizationForm.js` - Added image crop modal
- `/app/backend/automation/personalization_processor.py` - All PDF generation fixes

**Dependencies Added:**
- konva@10.2.3
- react-konva@19.2.3
- use-image@1.1.4
- react-image-crop@11.0.10

## Prioritized Backlog

### P0 (Critical)
- [x] Konva.js canvas migration
- [x] Line height bug fix in PDF output
- [x] Letter spacing in PDF output
- [x] Textarea content rendering
- [x] Image block rendering
- [x] Editable X/Y/Width/Height controls
- [x] Image crop modal with 4:3 ratio

### P1 (High Priority)
- [ ] Undo/redo functionality
- [ ] Multi-block selection
- [ ] Copy/paste blocks

### P2 (Medium Priority)
- [ ] Text effects (shadow, stroke)
- [ ] Snap-to-grid/guides
- [ ] Template versioning

## Next Tasks
1. Test full personalization flow with image blocks
2. Verify text/image rendering consistency across different templates
3. Add more text styling options (underline, strikethrough)
