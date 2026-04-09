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
- No longer shows file names as text

**Files Modified:**
- `/app/frontend/src/pages/SpreadBlockEditor.js` - Full rewrite using react-konva
- `/app/backend/automation/personalization_processor.py` - Line height, letter spacing, textarea, image fixes

**Dependencies Added:**
- konva@10.2.3
- react-konva@19.2.3
- use-image@1.1.4

## Prioritized Backlog

### P0 (Critical)
- [x] Konva.js canvas migration
- [x] Line height bug fix in PDF output
- [x] Letter spacing in PDF output
- [x] Textarea content rendering
- [x] Image block rendering

### P1 (High Priority)
- [ ] Undo/redo functionality
- [ ] Multi-block selection
- [ ] Copy/paste blocks

### P2 (Medium Priority)
- [ ] Text effects (shadow, stroke)
- [ ] Snap-to-grid/guides
- [ ] Template versioning

## Next Tasks
1. Test full personalization flow with the new fixes
2. Verify letter spacing and line height consistency across different fonts
3. Add more text styling options (underline, strikethrough)
