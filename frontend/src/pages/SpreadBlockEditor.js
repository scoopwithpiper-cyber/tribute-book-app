import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Stage, Layer, Text, Transformer, Rect, Image as KonvaImage, Group } from 'react-konva';
import useImage from 'use-image';
import {
  ChevronLeft, Plus, Trash2, Eye, EyeOff, Save, Loader2,
  AlignLeft, AlignCenter, AlignRight, Bold, Italic, Type,
  Layers, MousePointer, Info, X, ZoomIn, Download, RefreshCw,
  ChevronUp, ChevronDown, Settings, Image as ImageIcon, Mic, QrCode
} from 'lucide-react';
import { toast } from 'sonner';

const API_URL = process.env.REACT_APP_BACKEND_URL || '';
const CANVAS_MAX_WIDTH = 780;
const FIELD_TYPES = ['text', 'textarea', 'image', 'audio', 'date', 'select'];
const STORYBOOK_PASSWORD_FIELD = {
  field_key: 'view_password',
  label: 'Password for your storybook link',
  type: 'password',
  required: false,
  placeholder: '',
  help_text: '',
  max_length: 50,
  options: [],
  validation_regex: null,
  is_system_field: true
};
const STORYBOOK_VOICE_NOTE_FIELD = {
  field_key: 'voice_note',
  label: 'Voice note',
  type: 'audio',
  required: false,
  placeholder: '',
  help_text: '',
  options: [],
  validation_regex: null,
  is_system_field: true
};
const normalizeSystemField = (field) => {
  if (!field) return field;
  if (field.field_key === STORYBOOK_PASSWORD_FIELD.field_key) {
    return { ...STORYBOOK_PASSWORD_FIELD, required: field.required ?? false };
  }
  if (field.field_key === STORYBOOK_VOICE_NOTE_FIELD.field_key) {
    return { ...STORYBOOK_VOICE_NOTE_FIELD, required: field.required ?? false };
  }
  return field;
};
const SYSTEM_FONTS = [
  'Helvetica', 'Arial', 'Times New Roman', 'Courier New', 'Georgia',
  'Verdana', 'Trebuchet MS', 'Impact', 'Garamond', 'Palatino Linotype',
];

const genId = () => `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

// ── Konva Text Block Component ─────────────────────────────────────────────────
function TextBlock({ block, scale, isSelected, onSelect, onChange, isPreview, applyPreviewText }) {
  const shapeRef = useRef(null);
  const transformerRef = useRef(null);

  const displayText = isPreview
    ? applyPreviewText(block.text_template || '')
    : (block.text_template || 'New text block');

  // Auto-adjust height based on text content
  useEffect(() => {
    if (shapeRef.current && !isPreview) {
      const node = shapeRef.current;
      // Get the actual text height after wrapping
      const textHeight = node.textHeight || node.height();
      const currentBlockHeight = (block.height || 50) * scale;
      
      // If text height exceeds current block height, update block height
      if (textHeight > currentBlockHeight + 5) {
        const newHeight = Math.ceil(textHeight / scale) + 10; // Add padding
        onChange({
          ...block,
          height: newHeight,
        });
      }
    }
  }, [displayText, block, isPreview, onChange, block.font_size, block.line_height, block.letter_spacing, block.width, scale]);

  useEffect(() => {
    if (isSelected && transformerRef.current && shapeRef.current) {
      transformerRef.current.nodes([shapeRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

  const handleDragEnd = (e) => {
    const node = e.target;
    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
    });
  };

  const handleTransformEnd = () => {
    const node = shapeRef.current;
    if (!node) return;

    const scaleX = node.scaleX();
    const scaleY = node.scaleY();

    // Reset scale to 1 and apply to width/height
    node.scaleX(1);
    node.scaleY(1);

    const newWidth = Math.max(40, node.width() * scaleX);
    // Get actual text height for auto-height
    const textHeight = node.textHeight || (node.height() * scaleY);
    const newHeight = Math.max(20, textHeight);

    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
      width: Math.round(newWidth / scale),
      height: Math.round(newHeight / scale),
      rotation: Math.round(node.rotation() || 0),
    });
  };

  return (
    <>
      <Text
        ref={shapeRef}
        x={(block.x || 0) * scale}
        y={(block.y || 0) * scale}
        width={Math.max(40, (block.width || 200) * scale)}
        text={displayText}
        fontSize={Math.max(8, Math.round((block.font_size || 24) * scale))}
        fontFamily={block.font_family || 'Helvetica'}
        fontStyle={`${block.font_weight === 'bold' ? 'bold' : ''} ${block.italic ? 'italic' : ''}`.trim() || 'normal'}
        fill={block.color || '#000000'}
        align={block.alignment || 'left'}
        verticalAlign="top"
        rotation={block.rotation || 0}
        letterSpacing={(block.letter_spacing || 0) / 1000 * (block.font_size || 24) * scale}
        lineHeight={block.line_height || 1.2}
        wrap="word"
        draggable={!isPreview}
        onClick={() => onSelect(block)}
        onTap={() => onSelect(block)}
        onDragEnd={handleDragEnd}
        onTransformEnd={handleTransformEnd}
      />
      {isSelected && !isPreview && (
        <Transformer
          ref={transformerRef}
          boundBoxFunc={(oldBox, newBox) => {
            // Limit resize
            if (newBox.width < 30 || newBox.height < 15) {
              return oldBox;
            }
            return newBox;
          }}
          borderStroke="#7c3aed"
          anchorStroke="#7c3aed"
          anchorFill="#ffffff"
          anchorSize={8}
          rotateEnabled={true}
          enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right']}
        />
      )}
    </>
  );
}

// ── Konva Image Block Component ─────────────────────────────────────────────────
function ImageBlock({ block, scale, isSelected, onSelect, onChange, isPreview }) {
  const shapeRef = useRef(null);
  const transformerRef = useRef(null);

  useEffect(() => {
    if (isSelected && transformerRef.current && shapeRef.current) {
      transformerRef.current.nodes([shapeRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

  const handleDragEnd = (e) => {
    const node = e.target;
    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
    });
  };

  const handleTransformEnd = () => {
    const node = shapeRef.current;
    if (!node) return;

    const scaleX = node.scaleX();
    const scaleY = node.scaleY();

    // Reset scale to 1 and apply to width/height
    node.scaleX(1);
    node.scaleY(1);

    const newWidth = Math.max(40, node.width() * scaleX);
    const newHeight = Math.max(30, node.height() * scaleY);

    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
      width: Math.round(newWidth / scale),
      height: Math.round(newHeight / scale),
      rotation: Math.round(node.rotation() || 0),
    });
  };

  // Extract field key from text_template
  const fieldKey = (block.text_template || '').replace(/[\[\]]/g, '') || 'image';

  return (
    <>
      <Group
        ref={shapeRef}
        x={(block.x || 0) * scale}
        y={(block.y || 0) * scale}
        width={Math.max(40, (block.width || 150) * scale)}
        height={Math.max(30, (block.height || 112) * scale)}
        rotation={block.rotation || 0}
        draggable={!isPreview}
        onClick={() => onSelect(block)}
        onTap={() => onSelect(block)}
        onDragEnd={handleDragEnd}
        onTransformEnd={handleTransformEnd}
      >
        {/* Placeholder rectangle */}
        <Rect
          width={Math.max(40, (block.width || 150) * scale)}
          height={Math.max(30, (block.height || 112) * scale)}
          fill="#e5e7eb"
          stroke={isSelected ? "#7c3aed" : "#9ca3af"}
          strokeWidth={isSelected ? 2 : 1}
          dash={[5, 5]}
        />
        {/* Label */}
        <Text
          x={5}
          y={5}
          text={`[${fieldKey}]`}
          fontSize={12 * scale}
          fontFamily="monospace"
          fill="#6b7280"
        />
        {/* 4:3 indicator */}
        <Text
          x={5}
          y={Math.max(30, (block.height || 112) * scale) - 18 * scale}
          text="4:3 Image"
          fontSize={10 * scale}
          fontFamily="sans-serif"
          fill="#9ca3af"
        />
      </Group>
      {isSelected && !isPreview && (
        <Transformer
          ref={transformerRef}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 30 || newBox.height < 20) {
              return oldBox;
            }
            return newBox;
          }}
          borderStroke="#7c3aed"
          anchorStroke="#7c3aed"
          anchorFill="#ffffff"
          anchorSize={8}
          rotateEnabled={true}
          enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
        />
      )}
    </>
  );
}

function AudioBlock({ block, scale, isSelected, onSelect, onChange, isPreview }) {
  const shapeRef = useRef(null);
  const transformerRef = useRef(null);

  useEffect(() => {
    if (isSelected && transformerRef.current && shapeRef.current) {
      transformerRef.current.nodes([shapeRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

  const handleDragEnd = (e) => {
    const node = e.target;
    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
    });
  };

  const handleTransformEnd = () => {
    const node = shapeRef.current;
    if (!node) return;

    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    node.scaleX(1);
    node.scaleY(1);

    const newWidth = Math.max(80, node.width() * scaleX);
    const newHeight = Math.max(36, node.height() * scaleY);

    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
      width: Math.round(newWidth / scale),
      height: Math.round(newHeight / scale),
      rotation: Math.round(node.rotation() || 0),
    });
  };

  const fieldKey = (block.text_template || '').replace(/[\[\]]/g, '') || 'voice_note';

  return (
    <>
      <Group
        ref={shapeRef}
        x={(block.x || 0) * scale}
        y={(block.y || 0) * scale}
        width={Math.max(80, (block.width || 220) * scale)}
        height={Math.max(36, (block.height || 60) * scale)}
        rotation={block.rotation || 0}
        draggable={!isPreview}
        onClick={() => onSelect(block)}
        onTap={() => onSelect(block)}
        onDragEnd={handleDragEnd}
        onTransformEnd={handleTransformEnd}
      >
        <Rect
          width={Math.max(80, (block.width || 220) * scale)}
          height={Math.max(36, (block.height || 60) * scale)}
          fill="#eff6ff"
          stroke={isSelected ? "#2563eb" : "#93c5fd"}
          strokeWidth={isSelected ? 2 : 1}
          cornerRadius={10}
        />
        <Text
          x={10}
          y={10}
          text={`Voice Note [${fieldKey}]`}
          fontSize={12 * scale}
          fontFamily="sans-serif"
          fill="#1d4ed8"
        />
      </Group>
      {isSelected && !isPreview && (
        <Transformer
          ref={transformerRef}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 60 || newBox.height < 24) {
              return oldBox;
            }
            return newBox;
          }}
          borderStroke="#2563eb"
          anchorStroke="#2563eb"
          anchorFill="#ffffff"
          anchorSize={8}
          rotateEnabled={true}
          enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
        />
      )}
    </>
  );
}

// ── Background Image Component ─────────────────────────────────────────────────
function QrBlock({ block, scale, isSelected, onSelect, onChange, isPreview }) {
  const shapeRef = useRef(null);
  const transformerRef = useRef(null);

  useEffect(() => {
    if (isSelected && transformerRef.current && shapeRef.current) {
      transformerRef.current.nodes([shapeRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

  const handleDragEnd = (e) => {
    const node = e.target;
    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
    });
  };

  const handleTransformEnd = () => {
    const node = shapeRef.current;
    if (!node) return;

    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    node.scaleX(1);
    node.scaleY(1);

    const newWidth = Math.max(50, node.width() * scaleX);
    const newHeight = Math.max(50, node.height() * scaleY);

    onChange({
      ...block,
      x: Math.round(node.x() / scale),
      y: Math.round(node.y() / scale),
      width: Math.round(newWidth / scale),
      height: Math.round(newHeight / scale),
      rotation: Math.round(node.rotation() || 0),
    });
  };

  return (
    <>
      <Group
        ref={shapeRef}
        x={(block.x || 0) * scale}
        y={(block.y || 0) * scale}
        width={Math.max(50, (block.width || 150) * scale)}
        height={Math.max(50, (block.height || 150) * scale)}
        rotation={block.rotation || 0}
        draggable={!isPreview}
        onClick={() => onSelect(block)}
        onTap={() => onSelect(block)}
        onDragEnd={handleDragEnd}
        onTransformEnd={handleTransformEnd}
      >
        <Rect
          width={Math.max(50, (block.width || 150) * scale)}
          height={Math.max(50, (block.height || 150) * scale)}
          fill="#f3f4f6"
          stroke={isSelected ? "#10b981" : "#d1d5db"}
          strokeWidth={isSelected ? 2 : 1}
          dash={[5, 5]}
        />
        {/* Simple QR Code placeholder */}
        <Rect
          x={10 * scale} y={10 * scale}
          width={Math.max(10, (block.width || 150) * scale - 20 * scale)}
          height={Math.max(10, (block.height || 150) * scale - 20 * scale)}
          fill="#9ca3af"
        />
        <Text
          x={5} y={5}
          text="QR Code"
          fontSize={12 * scale}
          fontFamily="sans-serif"
          fill="#ffffff"
          width={Math.max(50, (block.width || 150) * scale)}
          align="center"
          verticalAlign="middle"
          height={Math.max(50, (block.height || 150) * scale)}
        />
      </Group>
      {isSelected && !isPreview && (
        <Transformer
          ref={transformerRef}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 50 || newBox.height < 50) return oldBox;
            return newBox;
          }}
          borderStroke="#10b981"
          anchorStroke="#10b981"
          anchorFill="#ffffff"
          anchorSize={8}
          rotateEnabled={true}
          enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
        />
      )}
    </>
  );
}

function BackgroundImage({ url, width, height }) {
  const [image] = useImage(url);
  
  if (!image) return null;
  
  return (
    <KonvaImage
      image={image}
      width={width}
      height={height}
      listening={false}
    />
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────
function SpreadBlockEditor() {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isGreetingCardMode = new URLSearchParams(location.search).get('mode') === 'greeting_card';

  // Core state
  const [template, setTemplate] = useState(null);
  const [spreads, setSpreads] = useState([]);
  const [fieldDefs, setFieldDefs] = useState([]);
  const [currentSpreadId, setCurrentSpreadId] = useState(0);
  const [selectedBlockId, setSelectedBlockId] = useState(null);
  const [isPreview, setIsPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  // Canvas dimensions
  const [canvasWidth, setCanvasWidth] = useState(CANVAS_MAX_WIDTH);
  const [canvasHeight, setCanvasHeight] = useState(520);
  const [scale, setScale] = useState(1);

  // Custom fonts from assets library
  const [availableFonts, setAvailableFonts] = useState([]);

  // Right panel
  const [rightTab, setRightTab] = useState('block');
  const [quickDefineKey, setQuickDefineKey] = useState(null);

  // Preview modal
  const [previewDataUrl, setPreviewDataUrl] = useState(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [generatingPreview, setGeneratingPreview] = useState(false);

  // Refs
  const stageRef = useRef(null);
  const containerRef = useRef(null);

  // Get current spread and its blocks
  const currentSpread = spreads.find(s => s.spread_id === currentSpreadId);
  const blocks = currentSpread?.blocks || [];
  const selectedBlock = blocks.find(b => b.block_id === selectedBlockId);

  // ── Load Template + Spreads ──────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      try {
        const [spreadsRes, tplRes] = await Promise.all([
          fetch(`${API_URL}/api/admin/templates/${templateId}/spreads`),
          fetch(`${API_URL}/api/templates/${templateId}`),
        ]);
        const spreadsData = await spreadsRes.json();
        const tplData = await tplRes.json();
        
        if (isGreetingCardMode) {
          // In greeting card mode, we create a virtual spread from the greeting card image
          // greeting_card_image may be a URL (/api/uploads/...) or a legacy file path (C:\...)
          let gcImageUrl = tplData.greeting_card_image || '';
          if (gcImageUrl && !gcImageUrl.startsWith('/api/')) {
            // Legacy file path — extract filename and build URL
            const filename = gcImageUrl.split(/[\\/]/).pop();
            gcImageUrl = `/api/uploads/greeting_card_bases/${filename}`;
          }
          const virtualSpread = {
            spread_id: 'greeting_card',
            spread_image_url: gcImageUrl,
            blocks: tplData.greeting_card_blocks || []
          };
          setSpreads([virtualSpread]);
          setCurrentSpreadId('greeting_card');
        } else {
          setSpreads(spreadsData.spreads || []);
        }
        
        setTemplate(tplData);
        // Combine template field definitions with greeting card specific fields if in GC mode
        let fields = tplData.field_definitions || [];
        if (isGreetingCardMode && tplData.greeting_card_fields) {
           fields = [...fields, ...tplData.greeting_card_fields];
        }
        setFieldDefs(fields.map(normalizeSystemField));
      } catch {
        toast.error('Failed to load template');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [templateId, isGreetingCardMode]);

  // ── Load Custom Fonts ────────────────────────────────────────────────────────
  useEffect(() => {
    const loadFonts = async () => {
      try {
        const res = await fetch(`${API_URL}/api/assets/fonts`);
        const data = await res.json();
        const fonts = data.fonts || [];

        // Register each font for canvas rendering
        await Promise.all(fonts.map(async (font) => {
          try {
            const ff = new FontFace(font.name, `url(${API_URL}${font.publicUrl})`);
            const loaded = await ff.load();
            document.fonts.add(loaded);
          } catch (e) {
            console.warn(`Font load failed: ${font.name}`, e);
          }
        }));

        setAvailableFonts(fonts);
      } catch (e) {
        console.warn('Failed to fetch custom fonts:', e);
      }
    };
    loadFonts();
  }, []);

  // ── Load Spread Image and Calculate Canvas Size ──────────────────────────────
  useEffect(() => {
    if (!currentSpread?.spread_image_url) {
      setCanvasWidth(CANVAS_MAX_WIDTH);
      setCanvasHeight(520);
      setScale(1);
      return;
    }

    const img = new window.Image();
    img.onload = () => {
      const imgScale = CANVAS_MAX_WIDTH / img.width;
      setScale(imgScale);
      setCanvasWidth(CANVAS_MAX_WIDTH);
      setCanvasHeight(Math.round(img.height * imgScale));
    };
    img.onerror = (e) => {
      console.error('Failed to load spread image:', `${API_URL}${currentSpread.spread_image_url}`, e);
      setCanvasWidth(CANVAS_MAX_WIDTH);
      setCanvasHeight(520);
      setScale(1);
    };
    img.src = `${API_URL}${currentSpread.spread_image_url}`;
  }, [currentSpread?.spread_image_url]);

  // ── Preview text helper ──────────────────────────────────────────────────────
  const applyPreviewText = useCallback((tmpl = '') =>
    tmpl.replace(/\[(\w+)\]/g, (_, key) => {
      const def = fieldDefs.find(f => f.field_key === key);
      return def?.placeholder || `«${key}»`;
    }), [fieldDefs]);

  // ── Add Text Block ───────────────────────────────────────────────────────────
  const addTextBlock = () => {
    const block = {
      spread_id: currentSpreadId,
      block_id: genId(),
      type: 'text',
      x: Math.round(canvasWidth / 2 / scale) - 100,
      y: Math.round(canvasHeight / 2 / scale) - 20,
      width: 200,
      height: 50,
      text_template: 'Enter text or use [field_key]',
      font_family: 'Helvetica',
      font_size: 24,
      font_weight: 'normal',
      italic: false,
      font_id: null,
      font_url: null,
      color: '#000000',
      alignment: 'center',
      letter_spacing: 0,
      line_height: 1.2,
      max_lines: 2,
      overflow_behavior: 'shrink',
      rotation: 0,
      z_index: 1,
      allowed_fields: [],
    };

    setSpreads(prev => prev.map(s =>
      s.spread_id === currentSpreadId
        ? { ...s, blocks: [...(s.blocks || []), block] }
        : s
    ));
    setSelectedBlockId(block.block_id);
    setRightTab('block');
  };

  // ── Add Image Block ───────────────────────────────────────────────────────────
  const addImageBlock = () => {
    // Default 1:1 square aspect ratio for images
    const imageWidth = 200;
    const imageHeight = 200;
    
    const block = {
      spread_id: currentSpreadId,
      block_id: genId(),
      type: 'image',
      x: Math.round(canvasWidth / 2 / scale) - imageWidth / 2,
      y: Math.round(canvasHeight / 2 / scale) - imageHeight / 2,
      width: imageWidth,
      height: imageHeight,
      text_template: '[image]', // Placeholder for field key
      allowed_fields: [],
      rotation: 0,
      z_index: 1,
    };

    setSpreads(prev => prev.map(s =>
      s.spread_id === currentSpreadId
        ? { ...s, blocks: [...(s.blocks || []), block] }
        : s
    ));
    setSelectedBlockId(block.block_id);
    setRightTab('block');
  };

  const addAudioBlock = () => {
    const block = {
      spread_id: currentSpreadId,
      block_id: genId(),
      type: 'audio',
      x: Math.round(canvasWidth / 2 / scale) - 110,
      y: Math.round(canvasHeight / 2 / scale) - 30,
      width: 220,
      height: 60,
      text_template: '[voice_note]',
      allowed_fields: ['voice_note'],
      rotation: 0,
      z_index: 1,
    };

    setSpreads(prev => prev.map(s =>
      s.spread_id === currentSpreadId
        ? { ...s, blocks: [...(s.blocks || []), block] }
        : s
    ));
    setSelectedBlockId(block.block_id);
    setRightTab('block');
  };

  const addQrBlock = () => {
    const block = {
      spread_id: currentSpreadId,
      block_id: genId(),
      type: 'qr_code',
      x: Math.round(canvasWidth / 2 / scale) - 75,
      y: Math.round(canvasHeight / 2 / scale) - 75,
      width: 150,
      height: 150,
      text_template: '',
      allowed_fields: [],
      rotation: 0,
      z_index: 1,
    };

    setSpreads(prev => prev.map(s =>
      s.spread_id === currentSpreadId
        ? { ...s, blocks: [...(s.blocks || []), block] }
        : s
    ));
    setSelectedBlockId(block.block_id);
    setRightTab('block');
  };

  // ── Handle Block Selection ───────────────────────────────────────────────────
  const handleSelectBlock = (block) => {
    setSelectedBlockId(block.block_id);
    setRightTab('block');
  };

  // ── Handle Block Change ──────────────────────────────────────────────────────
  const handleBlockChange = (updatedBlock) => {
    setSpreads(prev => prev.map(s =>
      s.spread_id === currentSpreadId
        ? {
            ...s,
            blocks: s.blocks.map(b =>
              b.block_id === updatedBlock.block_id ? updatedBlock : b
            )
          }
        : s
    ));
  };

  // ── Handle Stage Click (Deselect) ────────────────────────────────────────────
  const handleStageClick = (e) => {
    // Clicked on empty area
    if (e.target === e.target.getStage() || e.target.className === 'Image') {
      setSelectedBlockId(null);
    }
  };

  // ── Delete Selected Block ────────────────────────────────────────────────────
  const deleteSelected = () => {
    if (!selectedBlockId) return;
    setSpreads(prev => prev.map(s =>
      s.spread_id === currentSpreadId
        ? { ...s, blocks: s.blocks.filter(b => b.block_id !== selectedBlockId) }
        : s
    ));
    setSelectedBlockId(null);
    toast.success('Block removed');
  };

  // ── Update Block Property ────────────────────────────────────────────────────
  const updateBlockProp = (field, value) => {
    if (!selectedBlock) return;
    const updated = { ...selectedBlock, [field]: value };
    handleBlockChange(updated);
  };

  // ── Update Font Selection ────────────────────────────────────────────────────
  const updateFontSelection = (fontData) => {
    if (!selectedBlock) return;
    const updated = {
      ...selectedBlock,
      font_family: fontData.font_family,
      font_id: fontData.font_id || null,
      font_url: fontData.font_url || null,
    };
    handleBlockChange(updated);
  };

  // ── Save Field Definitions ───────────────────────────────────────────────────
  const saveFieldDefs = async (newDefs) => {
    try {
      const res = await fetch(`${API_URL}/api/templates/${templateId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field_definitions: newDefs }),
      });
      if (!res.ok) throw new Error('Save failed');
      setFieldDefs(newDefs);
      toast.success('Fields saved');
    } catch {
      toast.error('Failed to save fields');
    }
  };

  // ── Save Spread Blocks ───────────────────────────────────────────────────────
  const saveBlocks = async () => {
    setSaving(true);
    const blocksToSave = blocks.map(block => ({
      spread_id: currentSpreadId,
      block_id: block.block_id,
      type: block.type || 'text',
      x: block.x || 0,
      y: block.y || 0,
      width: block.width || 200,
      height: block.height || 50,
      text_template: block.text_template || '',
      font_family: block.font_family || 'Helvetica',
      font_id: block.font_id || null,
      font_url: block.font_url || null,
      font_size: block.font_size || 24,
      font_weight: block.font_weight || 'normal',
      italic: block.italic || false,
      color: block.color || '#000000',
      alignment: block.alignment || 'left',
      letter_spacing: block.letter_spacing || 0,
      line_height: block.line_height || 1.2,
      max_lines: block.max_lines || 1,
      overflow_behavior: block.overflow_behavior || 'shrink',
      rotation: block.rotation || 0,
      z_index: block.z_index || 1,
      allowed_fields: block.allowed_fields || [],
    }));

    try {
      const res = await fetch(
        `${API_URL}/api/admin/templates/${templateId}/spreads/${currentSpreadId}/blocks`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(blocksToSave) }
      );
      if (!res.ok) throw new Error();
      const label = currentSpreadId === 'greeting_card' ? 'greeting card' : `page ${currentSpreadId + 1}`;
      toast.success(`Saved ${blocksToSave.length} block${blocksToSave.length !== 1 ? 's' : ''} for ${label}`);
    } catch {
      toast.error('Failed to save blocks');
    } finally {
      setSaving(false);
    }
  };

  // ── Full Preview ─────────────────────────────────────────────────────────────
  const showFullPreview = () => {
    const stage = stageRef.current;
    if (!stage) return;
    setGeneratingPreview(true);

    setTimeout(() => {
      const dataUrl = stage.toDataURL({ pixelRatio: 2, mimeType: 'image/jpeg', quality: 0.9 });
      setPreviewDataUrl(dataUrl);
      setShowPreviewModal(true);
      setGeneratingPreview(false);
    }, 80);
  };

  // ── Quick Define from Block Config ───────────────────────────────────────────
  const handleQuickDefine = (key) => {
    setQuickDefineKey(key);
    setRightTab('fields');
  };

  const getTokensInText = (text = '') =>
    [...new Set((text.match(/\[(\w+)\]/g) || []).map(m => m.slice(1, -1)))];

  const isValidToken = (key) => fieldDefs.some(f => f.field_key === key);

  // ── Loading state ────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <div className="text-center">
          <Loader2 className="w-10 h-10 text-purple-600 animate-spin mx-auto mb-3" />
          <p className="text-gray-600">Loading editor...</p>
        </div>
      </div>
    );
  }

  const totalBlocks = spreads.reduce((acc, s) => acc + (s.blocks?.length || 0), 0);

  return (
    <div className="h-screen flex flex-col bg-gray-100 overflow-hidden" data-testid="spread-block-editor">

      {/* ── Header ── */}
      <div className="bg-white border-b border-gray-200 shadow-sm flex items-center justify-between px-4 py-2.5 flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/admin')}
            className="flex items-center gap-1 text-gray-500 hover:text-gray-900 transition-colors"
            data-testid="back-btn"
          >
            <ChevronLeft size={18} />
            <span className="text-sm">Back</span>
          </button>
          <div className="w-px h-5 bg-gray-200" />
          <div>
            <h1 className="font-semibold text-gray-900 text-sm leading-tight">{template?.title || 'Template'}</h1>
            <p className="text-xs text-gray-400">
              {isGreetingCardMode ? 'Greeting Card Editor' : 'Spread Editor'} · {totalBlocks} blocks · {fieldDefs.length} fields
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Full Preview */}
          <button
            onClick={showFullPreview}
            disabled={generatingPreview}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-sm font-medium hover:bg-blue-100 border border-blue-200 transition-colors disabled:opacity-50"
            data-testid="full-preview-btn"
            title="See how this page looks to your customer"
          >
            {generatingPreview
              ? <Loader2 size={14} className="animate-spin" />
              : <ZoomIn size={14} />}
            Full Preview
          </button>

          {/* Edit/Preview toggle */}
          <button
            onClick={() => setIsPreview(p => !p)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              isPreview
                ? 'bg-amber-100 text-amber-700 border border-amber-200'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
            data-testid="preview-toggle"
          >
            {isPreview ? <EyeOff size={14} /> : <Eye size={14} />}
            {isPreview ? 'Edit Mode' : 'Preview'}
          </button>

          <button
            onClick={saveBlocks}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 transition-colors disabled:opacity-60"
            data-testid="save-blocks-btn"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save Page
          </button>
        </div>
      </div>

      {/* ── Main 3-column layout ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left: Spread List (Hidden in Greeting Card Mode) */}
        {/* Left: Spread List (Hidden in Greeting Card Mode) */}
        {!isGreetingCardMode && (
          <div className="w-40 bg-white border-r border-gray-200 flex flex-col overflow-hidden flex-shrink-0">
            <div className="px-3 py-2 border-b border-gray-100">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Pages</p>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {spreads.map(spread => (
                <button
                  key={spread.spread_id}
                  onClick={() => {
                    setCurrentSpreadId(spread.spread_id);
                    setSelectedBlockId(null);
                  }}
                  className={`w-full rounded-lg border-2 transition-all p-1 text-left ${
                    currentSpreadId === spread.spread_id
                      ? 'border-purple-500 bg-purple-50'
                      : 'border-gray-100 hover:border-purple-200 hover:bg-gray-50'
                  }`}
                  data-testid={`spread-${spread.spread_id}`}
                >
                  <div className="w-full aspect-video bg-gray-100 rounded overflow-hidden mb-1">
                    {spread.spread_image_url ? (
                      <img
                        src={`${API_URL}${spread.spread_image_url}`}
                        alt={`Page ${spread.spread_id === 'greeting_card' ? 'Greeting Card' : spread.spread_id + 1}`}
                        className="w-full h-full object-cover"
                        crossOrigin="anonymous"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <ImageIcon size={16} className="text-gray-300" />
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-center px-1">
                    <span className="text-xs font-medium text-gray-700">Page {spread.spread_id === 'greeting_card' ? 'GC' : spread.spread_id + 1}</span>
                    <span className="text-[10px] text-gray-400 font-mono">{spread.blocks?.length || 0} blk</span>
                  </div>
                </button>
              ))}
              {spreads.length === 0 && (
                <div className="text-center py-6 text-gray-300">
                  <Layers size={20} className="mx-auto mb-1" />
                  <p className="text-xs">No pages</p>
                </div>
              )}
            </div>
          </div>
        )}
        {/* Center: Canvas */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Toolbar */}
          <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-2 flex-shrink-0">
            <button
              onClick={addTextBlock}
              disabled={isPreview}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 transition-colors disabled:opacity-50"
              data-testid="add-text-block-btn"
            >
              <Plus size={14} />
              Add Text Block
            </button>
            <button
              onClick={addImageBlock}
              disabled={isPreview}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
              data-testid="add-image-block-btn"
            >
              <ImageIcon size={14} />
              Add Image Block
            </button>
            <button
              onClick={addAudioBlock}
              disabled={isPreview}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50"
              data-testid="add-audio-block-btn"
            >
              <Mic size={14} />
              Add Audio Block
            </button>
            <button
              onClick={addQrBlock}
              disabled={isPreview}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-50"
              data-testid="add-qr-block-btn"
            >
              <QrCode size={14} />
              Add QR Code
            </button>
            {selectedBlockId && !isPreview && (
              <button
                onClick={deleteSelected}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-sm hover:bg-red-100 border border-red-200 transition-colors"
                data-testid="delete-block-btn"
              >
                <Trash2 size={14} />
                Delete
              </button>
            )}
            <div className="flex-1" />
            <span className="text-xs text-gray-400">
              Page {currentSpreadId + 1} / {spreads.length}
              {selectedBlockId && <span className="ml-2 text-purple-500">· block selected</span>}
            </span>
          </div>

          {/* Canvas scroll area */}
          <div ref={containerRef} className="flex-1 overflow-auto p-4 flex items-start justify-center bg-gray-200">
            <div className="shadow-xl rounded overflow-hidden" data-testid="canvas-container">
              <Stage
                ref={stageRef}
                width={canvasWidth}
                height={canvasHeight}
                onClick={handleStageClick}
                onTap={handleStageClick}
                style={{ backgroundColor: '#e5e7eb' }}
              >
                <Layer>
                  {/* Background color/image */}
                  <Rect
                    x={0}
                    y={0}
                    width={canvasWidth}
                    height={canvasHeight}
                    fill="#e5e7eb"
                    listening={false}
                  />
                  {currentSpread?.spread_image_url && (
                    <BackgroundImage
                      url={`${API_URL}${currentSpread.spread_image_url}`}
                      width={canvasWidth}
                      height={canvasHeight}
                    />
                  )}
                </Layer>
                <Layer>
                  {/* Render all blocks (text and image) */}
                  {blocks.map(block => {
                    if (block.type === 'text') {
                      return (
                        <TextBlock
                          key={block.block_id}
                          block={block}
                          scale={scale}
                          isSelected={selectedBlockId === block.block_id}
                          onSelect={handleSelectBlock}
                          onChange={handleBlockChange}
                          isPreview={isPreview}
                          applyPreviewText={applyPreviewText}
                        />
                      );
                    } else if (block.type === 'image') {
                      return (
                        <ImageBlock
                          key={block.block_id}
                          block={block}
                          scale={scale}
                          isSelected={selectedBlockId === block.block_id}
                          onSelect={handleSelectBlock}
                          onChange={handleBlockChange}
                          isPreview={isPreview}
                        />
                      );
                    } else if (block.type === 'audio') {
                      return (
                        <AudioBlock
                          key={block.block_id}
                          block={block}
                          scale={scale}
                          isSelected={selectedBlockId === block.block_id}
                          onSelect={handleSelectBlock}
                          onChange={handleBlockChange}
                          isPreview={isPreview}
                        />
                      );
                    } else if (block.type === 'qr_code') {
                      return (
                        <QrBlock
                          key={block.block_id}
                          block={block}
                          scale={scale}
                          isSelected={selectedBlockId === block.block_id}
                          onSelect={handleSelectBlock}
                          onChange={handleBlockChange}
                          isPreview={isPreview}
                        />
                      );
                    }
                    return null;
                  })}
                </Layer>
              </Stage>
            </div>
          </div>

          {/* Hint bar */}
          {!isPreview && (
            <div className="bg-white border-t border-gray-100 px-4 py-1.5 flex items-center gap-2 text-xs text-gray-400 flex-shrink-0">
              <MousePointer size={11} />
              Click to select · Drag to move · Handles to resize
            </div>
          )}
        </div>

        {/* Right: Block Config + Field Definitions */}
        <div className="w-72 bg-white border-l border-gray-200 flex flex-col overflow-hidden flex-shrink-0">
          {/* Tab headers */}
          <div className="flex border-b border-gray-200">
            <button
              onClick={() => setRightTab('block')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors border-b-2 -mb-px ${
                rightTab === 'block'
                  ? 'border-purple-600 text-purple-700 bg-purple-50'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
              data-testid="tab-block"
            >
              <Type size={13} />
              Block
              {selectedBlock && (
                <span className="w-2 h-2 rounded-full bg-purple-500" />
              )}
            </button>
            <button
              onClick={() => setRightTab('fields')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors border-b-2 -mb-px ${
                rightTab === 'fields'
                  ? 'border-purple-600 text-purple-700 bg-purple-50'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
              data-testid="tab-fields"
            >
              <Settings size={13} />
              Fields
              {fieldDefs.length > 0 && (
                <span className="ml-0.5 text-xs bg-purple-100 text-purple-700 px-1.5 rounded-full">
                  {fieldDefs.length}
                </span>
              )}
            </button>
          </div>

          {/* Panel content */}
          <div className="flex-1 overflow-hidden">
            {rightTab === 'block' ? (
              selectedBlock ? (
                <BlockConfigPanel
                  block={selectedBlock}
                  fieldDefs={fieldDefs}
                  availableFonts={availableFonts}
                  onUpdate={updateBlockProp}
                  onFontSelect={updateFontSelection}
                  onDelete={deleteSelected}
                  onQuickDefine={handleQuickDefine}
                  getTokensInText={getTokensInText}
                  isValidToken={isValidToken}
                />
              ) : (
                <EmptyBlockState
                  fieldDefs={fieldDefs}
                  onSwitchToFields={() => setRightTab('fields')}
                />
              )
            ) : (
              <FieldDefinitionsPanel
                fieldDefs={fieldDefs}
                onSave={saveFieldDefs}
                defaultKey={quickDefineKey}
                onClearDefaultKey={() => setQuickDefineKey(null)}
              />
            )}
          </div>
        </div>
      </div>

      {/* ── Full Preview Modal ── */}
      {showPreviewModal && (
        <PreviewModal
          dataUrl={previewDataUrl}
          spreadId={currentSpreadId}
          onClose={() => { setShowPreviewModal(false); setPreviewDataUrl(null); }}
          onRefresh={showFullPreview}
        />
      )}
    </div>
  );
}

// ── Empty Block State ──────────────────────────────────────────────────────────
function EmptyBlockState({ fieldDefs, onSwitchToFields }) {
  return (
    <div className="flex flex-col items-center justify-center h-full p-5 text-center text-gray-400">
      <Type size={28} className="mb-2 text-gray-300" />
      <p className="text-sm font-medium text-gray-500">No block selected</p>
      <p className="text-xs mt-1 mb-4">Click a block on the canvas or add one with the toolbar</p>

      {fieldDefs.length > 0 ? (
        <div className="w-full text-left p-3 bg-purple-50 rounded-lg">
          <p className="text-xs font-semibold text-purple-700 mb-2">Available tokens:</p>
          <div className="flex flex-wrap gap-1">
            {fieldDefs.map(f => (
              <span key={f.field_key} className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded font-mono">
                [{f.field_key}]
              </span>
            ))}
          </div>
        </div>
      ) : (
        <button
          onClick={onSwitchToFields}
          className="text-xs text-purple-600 hover:underline flex items-center gap-1"
        >
          <Plus size={12} />
          Define personalization fields
        </button>
      )}
    </div>
  );
}

// ── Block Config Panel ─────────────────────────────────────────────────────────
function BlockConfigPanel({ block, fieldDefs, availableFonts, onUpdate, onFontSelect, onDelete, onQuickDefine, getTokensInText, isValidToken }) {
  // If it's an image block, show the image config panel
  if (block.type === 'image') {
    return (
      <ImageBlockConfigPanel
        block={block}
        fieldDefs={fieldDefs}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onQuickDefine={onQuickDefine}
        isValidToken={isValidToken}
      />
    );
  }

  if (block.type === 'audio') {
    return (
      <AudioBlockConfigPanel
        block={block}
        fieldDefs={fieldDefs}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onQuickDefine={onQuickDefine}
        isValidToken={isValidToken}
      />
    );
  }
  
  // Text block config panel
  const tokens = getTokensInText(block.text_template || '');

  // Build unified font option list: system + custom uploads
  const fontOptions = [
    ...SYSTEM_FONTS.map(f => ({ label: f, font_family: f, font_id: null, font_url: null, isCustom: false })),
    ...availableFonts.map(f => ({ label: f.name, font_family: f.name, font_id: f.id, font_url: f.publicUrl, isCustom: true })),
  ];
  const currentFontFamily = block.font_family || 'Helvetica';

  const handleFontChange = (e) => {
    const selected = fontOptions.find(o => o.font_family === e.target.value);
    if (selected) onFontSelect(selected);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">

        {/* Text Template */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">
            Text Template
          </label>
          <textarea
            id="text-template-textarea"
            value={block.text_template || ''}
            onChange={e => onUpdate('text_template', e.target.value)}
            rows={3}
            placeholder="Hello [dad_name], meet [son_name]!"
            className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg resize-none focus:ring-2 focus:ring-purple-500 focus:border-transparent font-mono"
            data-testid="text-template-input"
          />
          <p className="text-xs text-gray-400 mt-1">Use [field_key] for personalization values</p>
          
          {/* Quick insert field tokens */}
          {fieldDefs.length > 0 && (
            <div className="mt-2">
              <p className="text-xs text-gray-500 mb-1">Click to insert:</p>
              <div className="flex flex-wrap gap-1">
                {fieldDefs.map(f => (
                  <button
                    key={f.field_key}
                    onClick={() => {
                      const textarea = document.getElementById('text-template-textarea');
                      if (textarea) {
                        const start = textarea.selectionStart;
                        const end = textarea.selectionEnd;
                        const currentText = block.text_template || '';
                        const token = `[${f.field_key}]`;
                        const newText = currentText.substring(0, start) + token + currentText.substring(end);
                        onUpdate('text_template', newText);
                        setTimeout(() => {
                          textarea.focus();
                          textarea.setSelectionRange(start + token.length, start + token.length);
                        }, 0);
                      } else {
                        onUpdate('text_template', (block.text_template || '') + `[${f.field_key}]`);
                      }
                    }}
                    className="px-2 py-0.5 text-xs bg-purple-50 text-purple-700 hover:bg-purple-100 rounded font-mono border border-purple-200 transition-colors"
                    title={`Insert [${f.field_key}] - ${f.label}`}
                    data-testid={`insert-token-${f.field_key}`}
                  >
                    [{f.field_key}]
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Token Validation */}
        {tokens.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-1.5">Detected Tokens</p>
            <div className="space-y-1">
              {tokens.map(tok => (
                <div key={tok} className="flex items-center justify-between">
                  <span className={`text-xs px-2 py-0.5 rounded font-mono ${
                    isValidToken(tok) ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
                  }`}>
                    [{tok}] {isValidToken(tok) ? '✓' : '⚠'}
                  </span>
                  {!isValidToken(tok) && (
                    <button
                      onClick={() => onQuickDefine(tok)}
                      className="text-xs text-purple-600 hover:text-purple-800 font-medium flex items-center gap-0.5 ml-2"
                      data-testid={`define-token-${tok}`}
                    >
                      <Plus size={11} />
                      Define
                    </button>
                  )}
                </div>
              ))}
            </div>
            {tokens.some(t => !isValidToken(t)) && (
              <p className="text-xs text-red-500 mt-1.5 flex items-center gap-1">
                <Info size={11} />
                Undefined tokens won't appear in buyer's form
              </p>
            )}
          </div>
        )}

        {/* Font Family — dropdown merging system + custom fonts */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Font Family</label>
          <select
            value={currentFontFamily}
            onChange={handleFontChange}
            className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500 bg-white"
            data-testid="font-family-select"
            style={{ fontFamily: currentFontFamily }}
          >
            <optgroup label="System Fonts">
              {SYSTEM_FONTS.map(f => (
                <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
              ))}
            </optgroup>
            {availableFonts.length > 0 && (
              <optgroup label="Uploaded Fonts">
                {availableFonts.map(f => (
                  <option key={f.id} value={f.name} style={{ fontFamily: f.name }}>{f.name}</option>
                ))}
              </optgroup>
            )}
          </select>
          {block.font_id && (
            <p className="text-xs text-purple-600 mt-0.5 flex items-center gap-1">
              <Type size={10} /> Custom font active
            </p>
          )}
        </div>

        {/* Font Size + Style */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Size (pt)</label>
            <input
              type="number"
              value={block.font_size || 24}
              onChange={e => onUpdate('font_size', Number(e.target.value))}
              min={6} max={200}
              className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500"
              data-testid="font-size-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Style</label>
            <div className="flex gap-1">
              {[
                { prop: 'font_weight', val: block.font_weight === 'bold' ? 'normal' : 'bold', active: block.font_weight === 'bold', Icon: Bold, tid: 'bold-toggle' },
                { prop: 'italic', val: !block.italic, active: block.italic, Icon: Italic, tid: 'italic-toggle' }
              ].map(({ prop, val, active, Icon, tid }) => (
                <button
                  key={tid}
                  onClick={() => onUpdate(prop, val)}
                  className={`flex-1 py-2 rounded-lg border transition-colors ${
                    active ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-gray-600 border-gray-200 hover:border-purple-300'
                  }`}
                  data-testid={tid}
                >
                  <Icon size={13} className="mx-auto" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Letter Spacing + Line Height */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">
              Letter Spacing
            </label>
            <input
              type="number"
              value={block.letter_spacing ?? 0}
              onChange={e => onUpdate('letter_spacing', Number(e.target.value))}
              min={-200} max={800} step={10}
              className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500"
              data-testid="letter-spacing-input"
            />
            <p className="text-xs text-gray-400 mt-0.5">‰ of font size</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">
              Line Height
            </label>
            <input
              type="number"
              value={block.line_height ?? 1.2}
              onChange={e => onUpdate('line_height', Number(e.target.value))}
              min={0.5} max={4.0} step={0.1}
              className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500"
              data-testid="line-height-input"
            />
            <p className="text-xs text-gray-400 mt-0.5">multiplier</p>
          </div>
        </div>

        {/* Color */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Color</label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={block.color || '#000000'}
              onChange={e => onUpdate('color', e.target.value)}
              className="w-9 h-9 rounded cursor-pointer border border-gray-200"
              data-testid="color-input"
            />
            <input
              type="text"
              value={block.color || '#000000'}
              onChange={e => onUpdate('color', e.target.value)}
              className="flex-1 text-sm px-3 py-2 border border-gray-200 rounded-lg font-mono focus:ring-2 focus:ring-purple-500"
            />
          </div>
        </div>

        {/* Alignment */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Alignment</label>
          <div className="flex gap-1">
            {[
              { v: 'left', Icon: AlignLeft, tid: 'align-left' },
              { v: 'center', Icon: AlignCenter, tid: 'align-center' },
              { v: 'right', Icon: AlignRight, tid: 'align-right' },
            ].map(({ v, Icon, tid }) => (
              <button
                key={v}
                onClick={() => onUpdate('alignment', v)}
                className={`flex-1 py-2 rounded-lg border transition-colors ${
                  block.alignment === v
                    ? 'bg-purple-600 text-white border-purple-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-purple-300'
                }`}
                data-testid={tid}
              >
                <Icon size={13} className="mx-auto" />
              </button>
            ))}
          </div>
        </div>

        {/* Position - Editable X/Y */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Position (px)</label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">X</label>
              <input
                type="number"
                value={block.x || 0}
                onChange={e => onUpdate('x', Number(e.target.value))}
                min={0}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500 font-mono"
                data-testid="position-x-input"
              />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">Y</label>
              <input
                type="number"
                value={block.y || 0}
                onChange={e => onUpdate('y', Number(e.target.value))}
                min={0}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500 font-mono"
                data-testid="position-y-input"
              />
            </div>
          </div>
        </div>

        {/* Dimensions - Width/Height */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Dimensions (px)</label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">Width</label>
              <input
                type="number"
                value={block.width || 200}
                onChange={e => onUpdate('width', Number(e.target.value))}
                min={40}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500 font-mono"
                data-testid="width-input"
              />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">Height</label>
              <input
                type="number"
                value={block.height || 50}
                onChange={e => onUpdate('height', Number(e.target.value))}
                min={20}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-500 font-mono"
                data-testid="height-input"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-gray-100">
        <button
          onClick={onDelete}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-red-50 text-red-600 rounded-lg text-sm hover:bg-red-100 border border-red-200 transition-colors"
          data-testid="delete-block-panel-btn"
        >
          <Trash2 size={13} />
          Delete Block
        </button>
      </div>
    </div>
  );
}

// ── Field Definitions Panel (in Spread Editor) ────────────────────────────────
function FieldDefinitionsPanel({ fieldDefs, onSave, defaultKey, onClearDefaultKey }) {
  const [fields, setFields] = useState((fieldDefs || []).map(normalizeSystemField));
  const [showForm, setShowForm] = useState(!!defaultKey);
  const [editIdx, setEditIdx] = useState(null);
  const [form, setForm] = useState(() => emptyForm(defaultKey));
  const [saving, setSaving] = useState(false);

  function emptyForm(key = '') {
    return { field_key: key || '', label: '', type: 'text', required: true, placeholder: '', help_text: '', max_length: '', options: '' };
  }

  const passwordField = fields.find((f) => f.field_key === STORYBOOK_PASSWORD_FIELD.field_key);
  const voiceNoteField = fields.find((f) => f.field_key === STORYBOOK_VOICE_NOTE_FIELD.field_key);
  const hasPasswordField = !!passwordField;
  const hasVoiceNoteField = !!voiceNoteField;
  const passwordRequired = passwordField?.required ?? false;
  const voiceNoteRequired = voiceNoteField?.required ?? false;
  const userFields = fields.filter(
    (f) => !(
      f.is_system_field ||
      f.field_key === STORYBOOK_PASSWORD_FIELD.field_key ||
      f.field_key === STORYBOOK_VOICE_NOTE_FIELD.field_key
    )
  );
  const mergeFields = (
    nextUserFields,
    includePassword = hasPasswordField,
    includeVoiceNote = hasVoiceNoteField,
    pwRequired = passwordRequired,
    vnRequired = voiceNoteRequired
  ) => {
    const merged = [...nextUserFields];
    if (includePassword) {
      merged.push({ ...STORYBOOK_PASSWORD_FIELD, required: pwRequired });
    }
    if (includeVoiceNote) {
      merged.push({ ...STORYBOOK_VOICE_NOTE_FIELD, required: vnRequired });
    }
    return merged;
  };

  useEffect(() => {
    if (defaultKey) {
      setForm(emptyForm(defaultKey));
      setEditIdx(null);
      setShowForm(true);
      onClearDefaultKey();
    }
  }, [defaultKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setFields((fieldDefs || []).map(normalizeSystemField));
  }, [fieldDefs]);

  const openEdit = (idx) => {
    const f = userFields[idx];
    setForm({ ...f, max_length: f.max_length ? String(f.max_length) : '', options: (f.options || []).join(', ') });
    setEditIdx(idx);
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.field_key.trim()) { toast.error('Field key required'); return; }
    if (!form.label.trim()) { toast.error('Label required'); return; }
    if (/\s/.test(form.field_key)) { toast.error('Field key cannot have spaces'); return; }

    const newField = {
      field_key: form.field_key.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      label: form.label,
      type: form.type,
      required: form.required,
      placeholder: form.placeholder,
      help_text: form.help_text,
      max_length: form.max_length ? parseInt(form.max_length) : null,
      options: form.type === 'select' ? form.options.split(',').map(o => o.trim()).filter(Boolean) : [],
      validation_regex: null,
    };

    let updated;
    if (editIdx !== null) {
      updated = userFields.map((f, i) => i === editIdx ? newField : f);
    } else {
      if (userFields.some(f => f.field_key === newField.field_key)) {
        toast.error(`Key "${newField.field_key}" already exists`);
        return;
      }
      updated = [...userFields, newField];
    }

    setSaving(true);
    try {
      const merged = mergeFields(updated);
      await onSave(merged);
      setFields(merged);
      setShowForm(false);
      setEditIdx(null);
    } finally {
      setSaving(false);
    }
  };

  const deleteField = async (idx) => {
    const updated = userFields.filter((_, i) => i !== idx);
    const merged = mergeFields(updated);
    await onSave(merged);
    setFields(merged);
  };

  const moveField = (idx, dir) => {
    const arr = [...userFields];
    const t = idx + dir;
    if (t < 0 || t >= arr.length) return;
    [arr[idx], arr[t]] = [arr[t], arr[idx]];
    const merged = mergeFields(arr);
    setFields(merged);
    onSave(merged);
  };

  const togglePasswordField = async (enabled) => {
    const merged = mergeFields(userFields, enabled, hasVoiceNoteField, passwordRequired, voiceNoteRequired);
    setFields(merged);
    await onSave(merged);
  };

  const toggleVoiceNoteField = async (enabled) => {
    const merged = mergeFields(userFields, hasPasswordField, enabled, passwordRequired, voiceNoteRequired);
    setFields(merged);
    await onSave(merged);
  };

  const togglePasswordRequired = async (required) => {
    const merged = mergeFields(userFields, hasPasswordField, hasVoiceNoteField, required, voiceNoteRequired);
    setFields(merged);
    await onSave(merged);
  };

  const toggleVoiceNoteRequired = async (required) => {
    const merged = mergeFields(userFields, hasPasswordField, hasVoiceNoteField, passwordRequired, required);
    setFields(merged);
    await onSave(merged);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        {/* Info banner */}
        <div className="mx-3 mt-3 p-2.5 bg-purple-50 border border-purple-100 rounded-lg text-xs text-purple-800">
          Fields defined here appear in the buyer's personalization form.
          Use <span className="font-mono bg-purple-100 px-1 rounded">[field_key]</span> in text blocks above.
        </div>

        {/* Field list */}
        <div className="px-3 pt-3 space-y-1.5">
          <div className="p-2.5 bg-gray-50 border border-gray-200 rounded-lg">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasPasswordField}
                onChange={e => togglePasswordField(e.target.checked)}
                className="w-3.5 h-3.5 mt-0.5 text-purple-600 rounded"
              />
              <div>
                <p className="text-xs font-medium text-gray-700">Show storybook password field</p>
                <p className="text-xs text-gray-500">
                  Enable password input on personalization form.
                </p>
              </div>
            </label>
            {hasPasswordField && (
              <label className="flex items-center gap-2 cursor-pointer ml-5.5 mt-1.5 pl-1" style={{marginLeft: '22px'}}>
                <input
                  type="checkbox"
                  checked={passwordRequired}
                  onChange={e => togglePasswordRequired(e.target.checked)}
                  className="w-3 h-3 text-red-500 rounded"
                />
                <span className="text-xs text-gray-600">Mandatory</span>
              </label>
            )}
          </div>
          <div className="p-2.5 bg-gray-50 border border-gray-200 rounded-lg">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasVoiceNoteField}
                onChange={e => toggleVoiceNoteField(e.target.checked)}
                className="w-3.5 h-3.5 mt-0.5 text-purple-600 rounded"
              />
              <div>
                <p className="text-xs font-medium text-gray-700">Show voice note field</p>
              </div>
            </label>
            {hasVoiceNoteField && (
              <label className="flex items-center gap-2 cursor-pointer mt-1.5" style={{marginLeft: '22px'}}>
                <input
                  type="checkbox"
                  checked={voiceNoteRequired}
                  onChange={e => toggleVoiceNoteRequired(e.target.checked)}
                  className="w-3 h-3 text-red-500 rounded"
                />
                <span className="text-xs text-gray-600">Mandatory</span>
              </label>
            )}
          </div>

          {userFields.map((field, idx) => (
            <div
              key={field.field_key}
              className="flex items-start gap-1.5 p-2.5 bg-gray-50 border border-gray-200 rounded-lg"
              data-testid={`field-${field.field_key}`}
            >
              {/* Reorder */}
              <div className="flex flex-col mt-0.5">
                <button onClick={() => moveField(idx, -1)} disabled={idx === 0} className="text-gray-300 hover:text-gray-500 disabled:opacity-20 p-0.5">
                  <ChevronUp size={12} />
                </button>
                <button onClick={() => moveField(idx, 1)} disabled={idx === userFields.length - 1} className="text-gray-300 hover:text-gray-500 disabled:opacity-20 p-0.5">
                  <ChevronDown size={12} />
                </button>
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="font-mono text-xs font-bold text-gray-800">[{field.field_key}]</span>
                  <span className="text-xs px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded">{field.type}</span>
                  {field.required && <span className="text-xs px-1.5 py-0.5 bg-red-100 text-red-600 rounded">req</span>}
                </div>
                <p className="text-xs text-gray-500 mt-0.5 truncate">{field.label}</p>
                {field.placeholder && (
                  <p className="text-xs text-gray-400 truncate">"{field.placeholder}"</p>
                )}
              </div>

              <div className="flex gap-0.5 flex-shrink-0">
                <button onClick={() => openEdit(idx)} className="p-1 text-gray-400 hover:text-purple-600 rounded">
                  <Settings size={12} />
                </button>
                <button onClick={() => deleteField(idx)} className="p-1 text-gray-400 hover:text-red-500 rounded">
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}

          {userFields.length === 0 && !showForm && (
            <div className="text-center py-6 text-gray-400">
              <Layers size={24} className="mx-auto mb-2 text-gray-300" />
              <p className="text-xs">No fields defined yet</p>
            </div>
          )}
        </div>

        {/* Inline Add / Edit Form */}
        {showForm && (
          <div className="mx-3 mt-3 p-3 border-2 border-purple-200 rounded-lg bg-purple-50 space-y-2.5">
            <p className="text-xs font-bold text-gray-700">
              {editIdx !== null ? 'Edit Field' : 'New Field'}
            </p>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-gray-600 font-medium">Key *</label>
                <input
                  value={form.field_key}
                  onChange={e => setForm(p => ({ ...p, field_key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))}
                  placeholder="dad_name"
                  disabled={editIdx !== null}
                  className="w-full mt-0.5 px-2 py-1.5 text-xs border border-gray-300 rounded font-mono focus:ring-1 focus:ring-purple-500 disabled:bg-gray-100"
                  data-testid="field-key-input"
                />
              </div>
              <div>
                <label className="text-xs text-gray-600 font-medium">Label *</label>
                <input
                  value={form.label}
                  onChange={e => setForm(p => ({ ...p, label: e.target.value }))}
                  placeholder="Father's Name"
                  className="w-full mt-0.5 px-2 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-purple-500"
                  data-testid="field-label-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-gray-600 font-medium">Type</label>
                <select
                  value={form.type}
                  onChange={e => setForm(p => ({ ...p, type: e.target.value }))}
                  className="w-full mt-0.5 px-2 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-purple-500"
                  data-testid="field-type-select"
                >
                  {FIELD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.required}
                    onChange={e => setForm(p => ({ ...p, required: e.target.checked }))}
                    className="w-3.5 h-3.5 text-purple-600 rounded"
                  />
                  <span className="text-xs text-gray-600 font-medium">Required</span>
                </label>
              </div>
            </div>

            <div>
              <label className="text-xs text-gray-600 font-medium">Placeholder</label>
              <input
                value={form.placeholder}
                onChange={e => setForm(p => ({ ...p, placeholder: e.target.value }))}
                placeholder="e.g. Enter dad's name..."
                className="w-full mt-0.5 px-2 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-purple-500"
              />
            </div>

            {form.type === 'select' && (
              <div>
                <label className="text-xs text-gray-600 font-medium">Options (comma-sep)</label>
                <input
                  value={form.options}
                  onChange={e => setForm(p => ({ ...p, options: e.target.value }))}
                  placeholder="Option 1, Option 2"
                  className="w-full mt-0.5 px-2 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-purple-500"
                />
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 bg-purple-600 text-white text-xs rounded hover:bg-purple-700 transition-colors disabled:opacity-50"
                data-testid="save-field-btn"
              >
                {saving ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />}
                {editIdx !== null ? 'Update' : 'Add Field'}
              </button>
              <button
                onClick={() => { setShowForm(false); setEditIdx(null); }}
                className="px-3 py-1.5 text-gray-600 text-xs rounded hover:bg-gray-100 border border-gray-200 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer: Add button */}
      {!showForm && (
        <div className="px-3 py-3 border-t border-gray-100">
          <button
            onClick={() => { setForm(emptyForm()); setEditIdx(null); setShowForm(true); }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 border-2 border-dashed border-purple-300 text-purple-600 rounded-lg hover:bg-purple-50 text-xs font-medium transition-colors"
            data-testid="add-field-btn"
          >
            <Plus size={13} />
            Add New Field
          </button>
        </div>
      )}
    </div>
  );
}

// ── Full Preview Modal ────────────────────────────────────────────────────────
function PreviewModal({ dataUrl, spreadId, onClose, onRefresh }) {
  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `spread-${spreadId + 1}-preview.jpg`;
    a.click();
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-xl shadow-2xl overflow-hidden max-w-5xl w-full max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 bg-gray-50">
          <div>
            <h3 className="font-semibold text-gray-900">Page {spreadId + 1} — Live Preview</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Showing how text blocks will appear to your customer (with sample values)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onRefresh}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg text-sm hover:bg-gray-200 transition-colors"
              title="Refresh preview"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-sm hover:bg-blue-100 border border-blue-200 transition-colors"
            >
              <Download size={14} />
              Download
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Preview image */}
        <div className="flex-1 overflow-auto flex items-center justify-center p-6 bg-gray-100">
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`Page ${spreadId + 1} preview`}
              className="max-w-full max-h-full rounded-lg shadow-xl"
              style={{ imageRendering: 'auto' }}
            />
          ) : (
            <div className="text-center text-gray-400">
              <Loader2 size={32} className="animate-spin mx-auto mb-2" />
              <p className="text-sm">Generating preview...</p>
            </div>
          )}
        </div>

        {/* Footer note */}
        <div className="px-5 py-2.5 border-t border-gray-200 bg-gray-50">
          <p className="text-xs text-gray-500">
            Sample values from field placeholders are shown. Actual customer values will be used when generating the storybook.
          </p>
        </div>
      </div>
    </div>
  );
}

// ── Image Block Config Panel ─────────────────────────────────────────────────────
function ImageBlockConfigPanel({ block, fieldDefs, onUpdate, onDelete, onQuickDefine, isValidToken }) {
  // Extract field key from text_template
  const fieldKey = (block.text_template || '').replace(/[\[\]]/g, '') || '';
  
  // Get image fields from fieldDefs
  const imageFields = fieldDefs.filter(f => f.type === 'image');
  
  const handleFieldSelect = (newFieldKey) => {
    onUpdate('text_template', `[${newFieldKey}]`);
    onUpdate('allowed_fields', [newFieldKey]);
  };
  
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        
        {/* Block Type Indicator */}
        <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg border border-blue-200">
          <ImageIcon size={18} className="text-blue-600" />
          <div>
            <p className="text-sm font-semibold text-blue-800">Image Block</p>
            <p className="text-xs text-blue-600">1:1 square aspect ratio</p>
          </div>
        </div>
        
        {/* Field Key Selection */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">
            Image Field
          </label>
          {imageFields.length > 0 ? (
            <select
              value={fieldKey}
              onChange={e => handleFieldSelect(e.target.value)}
              className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
              data-testid="image-field-select"
            >
              <option value="">-- Select image field --</option>
              {imageFields.map(f => (
                <option key={f.field_key} value={f.field_key}>
                  {f.label} [{f.field_key}]
                </option>
              ))}
            </select>
          ) : (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs text-amber-700">
                No image fields defined. Add an image field in the Fields tab first.
              </p>
              <button
                onClick={() => onQuickDefine('photo')}
                className="mt-2 text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
              >
                <Plus size={12} />
                Create image field
              </button>
            </div>
          )}
          
          {fieldKey && !isValidToken(fieldKey) && (
            <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
              <Info size={11} />
              Field "[{fieldKey}]" not defined yet
              <button
                onClick={() => onQuickDefine(fieldKey)}
                className="text-blue-600 hover:underline ml-1"
              >
                Define it
              </button>
            </p>
          )}
        </div>
        
        {/* Manual Field Key Input */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">
            Or enter field key manually
          </label>
          <input
            type="text"
            value={fieldKey}
            onChange={e => {
              const key = e.target.value.replace(/[^a-z0-9_]/gi, '').toLowerCase();
              onUpdate('text_template', key ? `[${key}]` : '');
              onUpdate('allowed_fields', key ? [key] : []);
            }}
            placeholder="e.g., child_photo"
            className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
            data-testid="image-field-key-input"
          />
        </div>

        {/* Position - Editable X/Y */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Position (px)</label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">X</label>
              <input
                type="number"
                value={block.x || 0}
                onChange={e => onUpdate('x', Number(e.target.value))}
                min={0}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                data-testid="image-position-x-input"
              />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">Y</label>
              <input
                type="number"
                value={block.y || 0}
                onChange={e => onUpdate('y', Number(e.target.value))}
                min={0}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                data-testid="image-position-y-input"
              />
            </div>
          </div>
        </div>

        {/* Dimensions - Width/Height */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Dimensions (px)</label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">Width</label>
              <input
                type="number"
                value={block.width || 150}
                onChange={e => onUpdate('width', Number(e.target.value))}
                min={40}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                data-testid="image-width-input"
              />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-0.5 block">Height</label>
              <input
                type="number"
                value={block.height || 112}
                onChange={e => onUpdate('height', Number(e.target.value))}
                min={30}
                className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                data-testid="image-height-input"
              />
            </div>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Recommended: 1:1 ratio (e.g., 150×150, 200×200)
          </p>
        </div>
        
        {/* 1:1 Quick Set */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Quick Size (1:1)</label>
          <div className="flex gap-2">
            {[
              { w: 120, h: 120, label: 'Small' },
              { w: 200, h: 200, label: 'Medium' },
              { w: 300, h: 300, label: 'Large' },
            ].map(({ w, h, label }) => (
              <button
                key={label}
                onClick={() => {
                  onUpdate('width', w);
                  onUpdate('height', h);
                }}
                className={`flex-1 py-2 text-xs rounded-lg border transition-colors ${
                  block.width === w && block.height === h
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'
                }`}
              >
                {label}<br/><span className="text-[10px]">{w}×{h}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-gray-100">
        <button
          onClick={onDelete}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-red-50 text-red-600 rounded-lg text-sm hover:bg-red-100 border border-red-200 transition-colors"
          data-testid="delete-image-block-btn"
        >
          <Trash2 size={13} />
          Delete Image Block
        </button>
      </div>
    </div>
  );
}

function AudioBlockConfigPanel({ block, fieldDefs, onUpdate, onDelete, onQuickDefine, isValidToken }) {
  const fieldKey = (block.text_template || '').replace(/[\[\]]/g, '') || '';
  const audioFields = fieldDefs.filter(f => f.type === 'audio');

  const handleFieldSelect = (newFieldKey) => {
    onUpdate('text_template', `[${newFieldKey}]`);
    onUpdate('allowed_fields', [newFieldKey]);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        <div className="flex items-center gap-2 p-3 bg-indigo-50 rounded-lg border border-indigo-200">
          <Mic size={18} className="text-indigo-600" />
          <div>
            <p className="text-sm font-semibold text-indigo-800">Audio Block</p>
            <p className="text-xs text-indigo-600">Links buyer voice note to flipbook playback</p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">Audio Field</label>
          {audioFields.length > 0 ? (
            <select
              value={fieldKey}
              onChange={e => handleFieldSelect(e.target.value)}
              className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              <option value="">-- Select audio field --</option>
              {audioFields.map(f => (
                <option key={f.field_key} value={f.field_key}>
                  {f.label} [{f.field_key}]
                </option>
              ))}
            </select>
          ) : (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs text-amber-700">
                No audio fields defined. Enable voice note in Fields tab first.
              </p>
              <button
                onClick={() => onQuickDefine('voice_note')}
                className="mt-2 text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"
              >
                <Plus size={12} />
                Create audio field
              </button>
            </div>
          )}
          {fieldKey && !isValidToken(fieldKey) && (
            <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
              <Info size={11} />
              Field "[{fieldKey}]" not defined yet
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-xs text-gray-400 mb-0.5 block">X</label>
            <input
              type="number"
              value={block.x || 0}
              onChange={e => onUpdate('x', Number(e.target.value))}
              min={0}
              className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono"
            />
          </div>
          <div>
            <label className="text-xs text-gray-400 mb-0.5 block">Y</label>
            <input
              type="number"
              value={block.y || 0}
              onChange={e => onUpdate('y', Number(e.target.value))}
              min={0}
              className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono"
            />
          </div>
        </div>
      </div>
      <div className="px-4 py-3 border-t border-gray-100">
        <button
          onClick={onDelete}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-red-50 text-red-600 rounded-lg text-sm hover:bg-red-100 border border-red-200 transition-colors"
        >
          <Trash2 size={13} />
          Delete Audio Block
        </button>
      </div>
    </div>
  );
}

export default SpreadBlockEditor;
