import { useState, useEffect, useRef } from 'react';
import { Upload, FileText, Settings, Eye, Trash2, Check, X, Play, Square, Volume2, Type, Palette, BookOpen, Plus, GripVertical, ChevronUp, ChevronDown, Layers, Gift, MousePointer2, Move } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';

const API_URL = process.env.REACT_APP_BACKEND_URL || '';

function TemplateManagement({ standalone = true }) {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [showFieldMapper, setShowFieldMapper] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [pendingFile, setPendingFile] = useState(null);

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    try {
      const response = await fetch(`${API_URL}/api/templates`);
      const data = await response.json();
      setTemplates(data.templates);
    } catch (error) {
      console.error('Failed to fetch templates:', error);
      toast.error('Failed to load templates');
    } finally {
      setLoading(false);
    }
  };

  // Step 1: file selected → open modal for title/slug
  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Please upload a PDF file');
      return;
    }
    setPendingFile(file);
    setShowUploadModal(true);
    // Reset file input so same file can be re-selected
    e.target.value = '';
  };

  // Step 2: modal submits → do actual upload
  const handleUploadSubmit = async ({ title, productSlug, description }) => {
    if (!pendingFile) return;
    const formData = new FormData();
    formData.append('file', pendingFile);
    formData.append('title', title);
    formData.append('productSlug', productSlug);
    formData.append('description', description || '');

    const response = await fetch(`${API_URL}/api/templates/upload`, {
      method: 'POST',
      body: formData
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || 'Upload failed');
    }

    const template = await response.json();
    setPendingFile(null);
    setShowUploadModal(false);
    toast.success('Template uploaded successfully!');
    fetchTemplates();
    setSelectedTemplate(template);
    setShowFieldMapper(true);
    return template;
  };

  const updateTemplateStatus = async (templateId, newStatus) => {
    try {
      const response = await fetch(`${API_URL}/api/templates/${templateId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Status update failed');
      }

      toast.success(`Template ${newStatus}`);
      fetchTemplates();
    } catch (error) {
      console.error('Status update failed:', error);
      toast.error(error.message);
    }
  };

  const deleteTemplate = async (templateId) => {
    if (!confirm('Delete this template?')) return;

    try {
      const response = await fetch(`${API_URL}/api/templates/${templateId}`, {
        method: 'DELETE'
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Delete failed');
      }

      toast.success('Template deleted');
      fetchTemplates();
    } catch (error) {
      console.error('Delete failed:', error);
      toast.error(error.message);
    }
  };

  const getStatusBadge = (status) => {
    const colors = {
      active: 'bg-green-100 text-green-800 border-green-200',
      draft: 'bg-gray-100 text-gray-800 border-gray-200',
      inactive: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      archived: 'bg-red-100 text-red-800 border-red-200'
    };
    return colors[status] || colors.draft;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-pink-50 to-blue-50">
      {/* Header - only show if standalone */}
      {standalone && (
        <div className="bg-white border-b border-gray-200 shadow-sm">
          <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => navigate('/admin/dashboard')}
                className="text-gray-600 hover:text-gray-900"
              >
                ← Back
              </button>
              <h1 className="text-2xl font-bold text-gray-900">Template Management</h1>
            </div>
            <label className="cursor-pointer px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex items-center gap-2">
              <Upload size={20} />
              Upload Template
              <input type="file" accept=".pdf" onChange={handleFileSelect} className="hidden" />
            </label>
          </div>
        </div>
      )}

      {/* Header for embedded mode */}
      {!standalone && (
        <div className="bg-white border-b border-gray-200 shadow-sm">
          <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
            <h1 className="text-2xl font-bold text-gray-900">Template Management</h1>
            <label className="cursor-pointer px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex items-center gap-2">
              <Upload size={20} />
              Upload Template
              <input type="file" accept=".pdf" onChange={handleFileSelect} className="hidden" />
            </label>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-8">
        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-600 mx-auto"></div>
            <p className="text-gray-600 mt-4">Loading templates...</p>
          </div>
        ) : templates.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl shadow-sm">
            <FileText size={48} className="mx-auto text-gray-400 mb-4" />
            <p className="text-gray-600 text-lg">No templates yet</p>
            <p className="text-gray-500 text-sm mt-2">Upload a fillable PDF to get started</p>
          </div>
        ) : (
          <div className="grid gap-6">
            {templates.map(template => (
              <TemplateCard
                key={template.id}
                template={template}
                onStatusChange={updateTemplateStatus}
                onDelete={deleteTemplate}
                onViewDetails={(t) => {
                  setSelectedTemplate(t);
                  setShowFieldMapper(true);
                }}
                getStatusBadge={getStatusBadge}
              />
            ))}
          </div>
        )}
      </div>

      {/* Upload Modal */}
      {showUploadModal && (
        <UploadModal
          fileName={pendingFile?.name}
          onSubmit={handleUploadSubmit}
          onClose={() => { setShowUploadModal(false); setPendingFile(null); }}
        />
      )}

      {/* Field Mapper Modal */}
      {showFieldMapper && selectedTemplate && (
        <FieldMapperModal
          template={selectedTemplate}
          onClose={() => {
            setShowFieldMapper(false);
            setSelectedTemplate(null);
            fetchTemplates();
          }}
        />
      )}
    </div>
  );
}

function TemplateCard({ template, onStatusChange, onDelete, onViewDetails, getStatusBadge }) {
  const navigate = useNavigate();
  const styling = template.stylingDefaults || {};
  const requiresPersonalization = (template.field_definitions?.length || 0) > 0;
  
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <h3 className="text-xl font-semibold text-gray-900">{template.title}</h3>
            <span className={`px-3 py-1 rounded-full text-xs font-medium border ${getStatusBadge(template.status)}`}>
              {template.status.toUpperCase()}
            </span>
            {requiresPersonalization && (
              <span className="px-3 py-1 rounded-full text-xs font-medium border bg-purple-100 text-purple-800 border-purple-200">
                PERSONALIZATION
              </span>
            )}
          </div>
          <p className="text-sm text-gray-600 mb-3">
            Product: <span className="font-mono bg-gray-100 px-2 py-1 rounded">{template.productSlug}</span>
          </p>
          <div className="flex items-center gap-4 text-sm text-gray-500 mb-3">
            <span>{template.pageCount} pages</span>
            <span>•</span>
            <span>{template.fillableFields?.length || 0} fillable fields</span>
            <span>•</span>
            <span>{template.fieldMappings?.length || 0} fields mapped</span>
            {requiresPersonalization && (
              <>
                <span>•</span>
                <span className="text-purple-600 font-medium">{template.field_definitions?.length || 0} personalization fields</span>
              </>
            )}
            {(template.spread_blocks?.length || 0) > 0 && (
              <>
                <span>•</span>
                <span className="text-blue-600 font-medium">{template.spread_blocks.length} spread blocks</span>
              </>
            )}
          </div>
          
          {/* Styling Summary Card */}
          {(styling.fontName || styling.soundName || styling.flippingEffect || styling.themePreset) && (
            <div className="flex flex-wrap gap-2 mt-2">
              {styling.fontName && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-purple-50 text-purple-700 rounded text-xs">
                  <Type size={12} />
                  {styling.fontName}
                </span>
              )}
              {styling.soundName && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 rounded text-xs">
                  <Volume2 size={12} />
                  {styling.soundName}
                </span>
              )}
              {styling.flippingEffect && styling.flippingEffect !== 'StoryParallax' && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-green-50 text-green-700 rounded text-xs">
                  <BookOpen size={12} />
                  {styling.flippingEffect}
                </span>
              )}
              {styling.themePreset && styling.themePreset !== 'Warm Cream' && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 text-amber-700 rounded text-xs">
                  <Palette size={12} />
                  {styling.themePreset}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate(`/admin/templates/${template.id}/spread-editor`)}
            className="p-2 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title="Edit Spread Layout"
            data-testid={`spread-editor-btn-${template.id}`}
          >
            <Layers size={20} />
          </button>

          <button
            onClick={() => onViewDetails(template)}
            className="p-2 text-gray-600 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
            title="Template Settings"
          >
            <Settings size={20} />
          </button>

          {template.status !== 'active' && (
            <button
              onClick={() => onStatusChange(template.id, 'active')}
              className="p-2 text-gray-600 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
              title="Activate"
            >
              <Check size={20} />
            </button>
          )}

          {template.status === 'active' && (
            <button
              onClick={() => onStatusChange(template.id, 'inactive')}
              className="p-2 text-gray-600 hover:text-yellow-600 hover:bg-yellow-50 rounded-lg transition-colors"
              title="Deactivate"
            >
              <X size={20} />
            </button>
          )}

          {template.status !== 'active' && (
            <button
              onClick={() => onDelete(template.id)}
              className="p-2 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              title="Delete"
            >
              <Trash2 size={20} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function FieldMapperModal({ template, onClose }) {
  const [fieldMappings, setFieldMappings] = useState(template.fieldMappings || []);
  const [fieldDefinitions, setFieldDefinitions] = useState(
    (template.field_definitions || []).map(normalizeSystemField2)
  );
  const [stylingDefaults, setStylingDefaults] = useState(template.stylingDefaults || {
    fontId: null,
    fontName: null,
    fontUrl: null,
    soundId: null,
    soundName: null,
    soundUrl: null,
    flippingEffect: 'StoryParallax',
    themePreset: 'Warm Cream',
    accentColor: '#C9A86A'
  });
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('mapping'); // 'mapping' | 'fields' | 'styling' | 'greeting'
  const [greetingCardConfig, setGreetingCardConfig] = useState(template.greeting_card_config || {
    qr_x: 50, qr_y: 50, qr_width: 150, qr_height: 150,
    note_x: 50, note_y: 10, note_width: 300, note_height: 40,
    password_x: 50, password_y: 210, password_width: 300, password_height: 30
  });
  const [greetingCardFields, setGreetingCardFields] = useState(template.greeting_card_fields || []);
  const [greetingCardImageUrl, setGreetingCardImageUrl] = useState(template.greeting_card_image ? `${API_URL}/api/uploads/greeting_card_bases/${template.greeting_card_image.split(/[\\/]/).pop()}` : null);
  const [fonts, setFonts] = useState([]);
  const [sounds, setSounds] = useState([]);
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [playingSound, setPlayingSound] = useState(null);
  const audioRef = useRef(null);

  // Load fonts and sounds
  useEffect(() => {
    const loadAssets = async () => {
      try {
        const [fontsData, soundsData] = await Promise.all([
          api.getFonts(),
          api.getSounds()
        ]);
        setFonts(fontsData.fonts || []);
        setSounds(soundsData.sounds || []);
      } catch (error) {
        console.error('Failed to load assets:', error);
      } finally {
        setLoadingAssets(false);
      }
    };
    loadAssets();
  }, []);

  const toggleFieldMapping = (fieldName) => {
    const existing = fieldMappings.find(m => m.pdfFieldName === fieldName);
    if (existing) {
      setFieldMappings(fieldMappings.filter(m => m.pdfFieldName !== fieldName));
    } else {
      setFieldMappings([...fieldMappings, {
        pdfFieldName: fieldName,
        variableType: 'requestedName',
        fallbackValue: ''
      }]);
    }
  };

  const handleFontChange = (fontId) => {
    if (!fontId) {
      setStylingDefaults(prev => ({
        ...prev,
        fontId: null,
        fontName: null,
        fontUrl: null
      }));
    } else {
      const font = fonts.find(f => f.id === fontId);
      if (font) {
        setStylingDefaults(prev => ({
          ...prev,
          fontId: font.id,
          fontName: font.name,
          fontUrl: `${API_URL}${font.publicUrl}`
        }));
      }
    }
  };

  const handleSoundChange = (soundId) => {
    if (!soundId) {
      setStylingDefaults(prev => ({
        ...prev,
        soundId: null,
        soundName: null,
        soundUrl: null
      }));
    } else {
      const sound = sounds.find(s => s.id === soundId);
      if (sound) {
        setStylingDefaults(prev => ({
          ...prev,
          soundId: sound.id,
          soundName: sound.name,
          soundUrl: `${API_URL}${sound.publicUrl}`
        }));
      }
    }
  };

  const playSound = (sound) => {
    const soundUrl = `${API_URL}${sound.publicUrl}`;
    
    if (playingSound === sound.id) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setPlayingSound(null);
    } else {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      audioRef.current = new Audio(soundUrl);
      audioRef.current.onended = () => setPlayingSound(null);
      audioRef.current.play();
      setPlayingSound(sound.id);
    }
  };

  const saveMappings = async () => {
    setSaving(true);
    try {
      const response = await fetch(`${API_URL}/api/templates/${template.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          fieldMappings,
          stylingDefaults,
          field_definitions: fieldDefinitions,
          greeting_card_config: greetingCardConfig,
          greeting_card_fields: greetingCardFields
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Failed to save');
      }

      toast.success('Template settings saved!');
      onClose();
    } catch (error) {
      console.error('Save failed:', error);
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const isMapped = (fieldName) => fieldMappings.some(m => m.pdfFieldName === fieldName);

  const flippingEffects = [
    { id: 'StoryParallax', name: 'Story Parallax', description: 'Elegant page turn with depth' },
    { id: 'HardcoverClassic', name: 'Hardcover Classic', description: 'Traditional book flip' },
    { id: 'MagazineSlide', name: 'Magazine Slide', description: 'Smooth slide transition' },
    { id: 'SoftFade', name: 'Soft Fade', description: 'Gentle crossfade' },
    { id: 'None', name: 'None', description: 'Simple page change' }
  ];

  const themePresets = [
    { id: 'Warm Cream', name: 'Warm Cream', color: '#F5F0E6' },
    { id: 'Pure White', name: 'Pure White', color: '#FFFFFF' },
    { id: 'Soft Gray', name: 'Soft Gray', color: '#F3F4F6' },
    { id: 'Night Mode', name: 'Night Mode', color: '#1F2937' },
    { id: 'Sepia', name: 'Sepia', color: '#F4ECD8' }
  ];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-2xl font-bold text-gray-900">Template Settings</h2>
          <p className="text-sm text-gray-600 mt-1">{template.title}</p>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 px-6">
          <button
            onClick={() => setActiveTab('mapping')}
            className={`px-4 py-3 font-medium transition-all border-b-2 -mb-px ${
              activeTab === 'mapping'
                ? 'border-purple-600 text-purple-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <FileText size={18} />
              Field Mapping
            </div>
          </button>
          <button
            onClick={() => setActiveTab('fields')}
            className={`px-4 py-3 font-medium transition-all border-b-2 -mb-px ${
              activeTab === 'fields'
                ? 'border-purple-600 text-purple-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Layers size={18} />
              Field Definitions
              {fieldDefinitions.length > 0 && (
                <span className="ml-1 px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded-full text-xs">
                  {fieldDefinitions.length}
                </span>
              )}
            </div>
          </button>
          <button
            onClick={() => setActiveTab('styling')}
            className={`px-4 py-3 font-medium transition-all border-b-2 -mb-px ${
              activeTab === 'styling'
                ? 'border-purple-600 text-purple-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Palette size={18} />
              Default Styling
            </div>
          </button>
          <button
            onClick={() => setActiveTab('greeting')}
            className={`px-4 py-3 font-medium transition-all border-b-2 -mb-px ${
              activeTab === 'greeting'
                ? 'border-purple-600 text-purple-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Gift size={18} />
              Greeting Card
            </div>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {activeTab === 'mapping' && (
            <>
              <div className="mb-6">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <p className="text-sm text-blue-900">
                    <strong>Click fields</strong> to map them to <span className="font-mono bg-blue-100 px-2 py-0.5 rounded">requestedName</span>
                    <br />
                    Mapped fields will be filled with the customer's personalization name.
                  </p>
                </div>
              </div>

              {template.fillableFields && template.fillableFields.length > 0 ? (
                <div className="space-y-3">
                  {template.fillableFields.map((field, idx) => (
                    <button
                      key={idx}
                      onClick={() => toggleFieldMapping(field.fieldName)}
                      className={`w-full p-4 rounded-lg border-2 transition-all text-left ${
                        isMapped(field.fieldName)
                          ? 'border-green-500 bg-green-50'
                          : 'border-gray-200 hover:border-purple-300 hover:bg-purple-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-gray-900">
                              {field.fieldName}
                            </span>
                            {isMapped(field.fieldName) && (
                              <span className="text-xs bg-green-600 text-white px-2 py-0.5 rounded-full">
                                Mapped to requestedName
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-gray-500 mt-1">
                            Page {field.pageNumber} • {field.fieldType}
                          </div>
                        </div>
                        <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                          isMapped(field.fieldName)
                            ? 'border-green-500 bg-green-500'
                            : 'border-gray-300'
                        }`}>
                          {isMapped(field.fieldName) && (
                            <Check size={16} className="text-white" />
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-500">
                  No fillable fields detected in this PDF
                </div>
              )}

              <div className="mt-6 p-4 bg-gray-50 rounded-lg">
                <p className="text-sm text-gray-600">
                  <strong>Summary:</strong> {fieldMappings.length} of {template.fillableFields?.length || 0} fields mapped
                </p>
              </div>
            </>
          )}

          {activeTab === 'fields' && (
            <FieldDefinitionsEditor
              fieldDefinitions={fieldDefinitions}
              onChange={setFieldDefinitions}
              spreadBlocks={template.spread_blocks || []}
            />
          )}

          {activeTab === 'styling' && (
            <div className="space-y-6">
              <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-6">
                <p className="text-sm text-purple-900">
                  <strong>Default Styling</strong> — These settings will be automatically applied to all storybooks generated from this template.
                </p>
              </div>

              {/* Font Selection */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <div className="flex items-center gap-2">
                    <Type size={16} />
                    Font Style
                  </div>
                </label>
                {loadingAssets ? (
                  <div className="h-10 bg-gray-100 rounded-lg animate-pulse"></div>
                ) : (
                  <select
                    value={stylingDefaults.fontId || ''}
                    onChange={(e) => handleFontChange(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  >
                    <option value="">System Default (Helvetica)</option>
                    {fonts.map(font => (
                      <option key={font.id} value={font.id}>{font.name}</option>
                    ))}
                  </select>
                )}
                {stylingDefaults.fontName && (
                  <p className="text-sm text-gray-500 mt-1">
                    Selected: <strong>{stylingDefaults.fontName}</strong>
                  </p>
                )}
                {fonts.length === 0 && !loadingAssets && (
                  <p className="text-xs text-gray-400 mt-1">
                    No custom fonts uploaded. Go to Settings → Assets Library to add fonts.
                  </p>
                )}
              </div>

              {/* Sound Effect Selection */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <div className="flex items-center gap-2">
                    <Volume2 size={16} />
                    Page Turn Sound Effect
                  </div>
                </label>
                {loadingAssets ? (
                  <div className="h-10 bg-gray-100 rounded-lg animate-pulse"></div>
                ) : (
                  <div className="space-y-2">
                    <select
                      value={stylingDefaults.soundId || ''}
                      onChange={(e) => handleSoundChange(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    >
                      <option value="">No Sound</option>
                      {sounds.map(sound => (
                        <option key={sound.id} value={sound.id}>{sound.name}</option>
                      ))}
                    </select>
                    {stylingDefaults.soundId && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            const sound = sounds.find(s => s.id === stylingDefaults.soundId);
                            if (sound) playSound(sound);
                          }}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                            playingSound === stylingDefaults.soundId
                              ? 'bg-purple-600 text-white'
                              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                          }`}
                        >
                          {playingSound === stylingDefaults.soundId ? (
                            <>
                              <Square size={14} fill="currentColor" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Play size={14} fill="currentColor" />
                              Preview
                            </>
                          )}
                        </button>
                        <span className="text-sm text-gray-500">{stylingDefaults.soundName}</span>
                      </div>
                    )}
                  </div>
                )}
                {sounds.length === 0 && !loadingAssets && (
                  <p className="text-xs text-gray-400 mt-1">
                    No sounds uploaded. Go to Settings → Assets Library to add sound effects.
                  </p>
                )}
              </div>

              {/* Flipping Effect */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <div className="flex items-center gap-2">
                    <BookOpen size={16} />
                    Flipping Effect
                  </div>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {flippingEffects.map(effect => (
                    <button
                      key={effect.id}
                      onClick={() => setStylingDefaults(prev => ({ ...prev, flippingEffect: effect.id }))}
                      className={`p-3 rounded-lg border-2 text-left transition-all ${
                        stylingDefaults.flippingEffect === effect.id
                          ? 'border-purple-500 bg-purple-50'
                          : 'border-gray-200 hover:border-purple-200'
                      }`}
                    >
                      <p className="font-medium text-gray-900">{effect.name}</p>
                      <p className="text-xs text-gray-500">{effect.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Theme Preset */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <div className="flex items-center gap-2">
                    <Palette size={16} />
                    Theme Preset
                  </div>
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {themePresets.map(theme => (
                    <button
                      key={theme.id}
                      onClick={() => setStylingDefaults(prev => ({ ...prev, themePreset: theme.id }))}
                      className={`p-3 rounded-lg border-2 text-center transition-all ${
                        stylingDefaults.themePreset === theme.id
                          ? 'border-purple-500 bg-purple-50'
                          : 'border-gray-200 hover:border-purple-200'
                      }`}
                    >
                      <div 
                        className="w-8 h-8 rounded-full mx-auto mb-2 border border-gray-300"
                        style={{ backgroundColor: theme.color }}
                      />
                      <p className="text-sm font-medium text-gray-900">{theme.name}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Styling Summary */}
              <div className="mt-6 p-4 bg-gray-50 rounded-lg">
                <h4 className="font-medium text-gray-900 mb-2">Styling Summary</h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="text-gray-600">Font:</div>
                  <div className="text-gray-900">{stylingDefaults.fontName || 'System Default'}</div>
                  <div className="text-gray-600">Sound:</div>
                  <div className="text-gray-900">{stylingDefaults.soundName || 'None'}</div>
                  <div className="text-gray-600">Flip Effect:</div>
                  <div className="text-gray-900">{flippingEffects.find(e => e.id === stylingDefaults.flippingEffect)?.name || 'Story Parallax'}</div>
                  <div className="text-gray-600">Theme:</div>
                  <div className="text-gray-900">{stylingDefaults.themePreset || 'Warm Cream'}</div>
                </div>
              </div>
            </div>
          )}
          {activeTab === 'greeting' && (
            <GreetingCardEditor
              templateId={template.id}
              config={greetingCardConfig}
              onChangeConfig={setGreetingCardConfig}
              fields={greetingCardFields}
              onChangeFields={setGreetingCardFields}
              imageUrl={greetingCardImageUrl}
              onImageUpload={setGreetingCardImageUrl}
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={saveMappings}
            disabled={saving}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Upload Modal ──────────────────────────────────────────────────────────────
function UploadModal({ fileName, onSubmit, onClose }) {
  const [form, setForm] = useState({ title: '', productSlug: '', description: '' });
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const slugify = (val) =>
    val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const handleTitleChange = (val) => {
    setForm(p => ({
      ...p,
      title: val,
      productSlug: p.productSlug || slugify(val)
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) { setError('Title is required'); return; }
    if (!form.productSlug.trim()) { setError('Product slug is required'); return; }
    setError('');
    setUploading(true);
    try {
      await onSubmit(form);
    } catch (err) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-900">Upload Template PDF</h2>
          <p className="text-sm text-gray-500 mt-1 truncate">{fileName}</p>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800">
            Works with <strong>any PDF</strong> — with or without fillable fields.
            Use Spread Block Editor to add visual text overlays.
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Template Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.title}
              onChange={e => handleTitleChange(e.target.value)}
              placeholder="e.g. Baby Boy Adventure"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              autoFocus
              data-testid="upload-title-input"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Product Slug <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.productSlug}
              onChange={e => setForm(p => ({ ...p, productSlug: slugify(e.target.value) }))}
              placeholder="e.g. baby-boy-adventure"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent font-mono text-sm"
              data-testid="upload-slug-input"
            />
            <p className="text-xs text-gray-400 mt-1">Matches your Polar product slug</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <input
              type="text"
              value={form.description}
              onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
              placeholder="Optional description"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>
          )}
        </form>

        <div className="px-6 py-4 border-t border-gray-200 flex gap-3 justify-end">
          <button
            onClick={onClose}
            disabled={uploading}
            className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={uploading}
            className="px-5 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50 flex items-center gap-2"
            data-testid="upload-submit-btn"
          >
            {uploading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload size={16} />
                Upload Template
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Field Definitions Editor ──────────────────────────────────────────────────
const FIELD_TYPES = ['text', 'textarea', 'image', 'audio', 'date', 'select'];
const STORYBOOK_PASSWORD_FIELD = {
  field_key: 'view_password',
  label: 'Password for your storybook link',
  type: 'password',
  required: false,
  placeholder: '',
  help_text: '',
  is_system_field: true
};
const STORYBOOK_VOICE_NOTE_FIELD = {
  field_key: 'voice_note',
  label: 'Voice note',
  type: 'audio',
  required: false,
  placeholder: '',
  help_text: '',
  is_system_field: true
};
const normalizeSystemField2 = (field) => {
  if (!field) return field;
  if (field.field_key === STORYBOOK_PASSWORD_FIELD.field_key) {
    return { ...STORYBOOK_PASSWORD_FIELD, required: field.required ?? false };
  }
  if (field.field_key === STORYBOOK_VOICE_NOTE_FIELD.field_key) {
    return { ...STORYBOOK_VOICE_NOTE_FIELD, required: field.required ?? false };
  }
  return field;
};

function FieldDefinitionsEditor({ fieldDefinitions, onChange, spreadBlocks = [] }) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editIndex, setEditIndex] = useState(null);
  const [form, setForm] = useState(newFieldForm());
  const [showPreview, setShowPreview] = useState(true);

  function newFieldForm() {
    return {
      field_key: '',
      label: '',
      type: 'text',
      required: true,
      placeholder: '',
      help_text: '',
      max_length: '',
      options: '',
    };
  }

  const passwordFieldDef = fieldDefinitions.find((f) => f.field_key === STORYBOOK_PASSWORD_FIELD.field_key);
  const voiceNoteFieldDef = fieldDefinitions.find((f) => f.field_key === STORYBOOK_VOICE_NOTE_FIELD.field_key);
  const hasPasswordField = !!passwordFieldDef;
  const hasVoiceNoteField = !!voiceNoteFieldDef;
  const passwordRequired = passwordFieldDef?.required ?? false;
  const voiceNoteRequired = voiceNoteFieldDef?.required ?? false;
  const userFieldDefinitions = fieldDefinitions.filter(
    (f) => !(
      f.is_system_field ||
      f.field_key === STORYBOOK_PASSWORD_FIELD.field_key ||
      f.field_key === STORYBOOK_VOICE_NOTE_FIELD.field_key
    )
  );

  const mergeFields = (
    userFields,
    includePassword = hasPasswordField,
    includeVoiceNote = hasVoiceNoteField,
    pwReq = passwordRequired,
    vnReq = voiceNoteRequired
  ) => {
    const merged = [...userFields];
    if (includePassword) {
      merged.push({ ...STORYBOOK_PASSWORD_FIELD, required: pwReq });
    }
    if (includeVoiceNote) {
      merged.push({ ...STORYBOOK_VOICE_NOTE_FIELD, required: vnReq });
    }
    return merged;
  };

  const setPasswordEnabled = (enabled) => {
    onChange(mergeFields(userFieldDefinitions, enabled, hasVoiceNoteField, passwordRequired, voiceNoteRequired));
  };
  const setVoiceNoteEnabled = (enabled) => {
    onChange(mergeFields(userFieldDefinitions, hasPasswordField, enabled, passwordRequired, voiceNoteRequired));
  };
  const setPasswordRequired = (req) => {
    onChange(mergeFields(userFieldDefinitions, hasPasswordField, hasVoiceNoteField, req, voiceNoteRequired));
  };
  const setVoiceNoteRequired = (req) => {
    onChange(mergeFields(userFieldDefinitions, hasPasswordField, hasVoiceNoteField, passwordRequired, req));
  };

  const openAdd = () => {
    setForm(newFieldForm());
    setEditIndex(null);
    setShowAddForm(true);
  };

  const openEdit = (idx) => {
    const f = userFieldDefinitions[idx];
    setForm({
      ...f,
      max_length: f.max_length ? String(f.max_length) : '',
      options: (f.options || []).join(', '),
    });
    setEditIndex(idx);
    setShowAddForm(true);
  };

  const handleSaveField = () => {
    if (!form.field_key.trim()) {
      toast.error('Field key is required');
      return;
    }
    if (!form.label.trim()) {
      toast.error('Label is required');
      return;
    }
    // Validate no spaces in field_key
    if (/\s/.test(form.field_key)) {
      toast.error('Field key cannot contain spaces');
      return;
    }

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

    if (editIndex !== null) {
      const updated = [...userFieldDefinitions];
      updated[editIndex] = newField;
      onChange(mergeFields(updated));
    } else {
      // Check duplicate key
      if (userFieldDefinitions.some(f => f.field_key === newField.field_key)) {
        toast.error(`Field key "${newField.field_key}" already exists`);
        return;
      }
      onChange(mergeFields([...userFieldDefinitions, newField]));
    }

    setShowAddForm(false);
  };

  const deleteField = (idx) => {
    onChange(mergeFields(userFieldDefinitions.filter((_, i) => i !== idx)));
  };

  const moveField = (idx, dir) => {
    const arr = [...userFieldDefinitions];
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    onChange(mergeFields(arr));
  };

  // Check field usage in spread blocks
  const getFieldUsage = (fieldKey) => {
    const usedIn = spreadBlocks.filter(block => 
      block.text_template && block.text_template.includes(`[${fieldKey}]`)
    );
    return usedIn.length > 0;
  };

  // Find placeholders in spread blocks that don't have field definitions
  const getUndefinedPlaceholders = () => {
    const allPlaceholders = new Set();
    spreadBlocks.forEach(block => {
      if (block.text_template) {
        const matches = block.text_template.match(/\[(\w+)\]/g) || [];
        matches.forEach(m => {
          const key = m.slice(1, -1);
          allPlaceholders.add(key);
        });
      }
    });
    
    const definedKeys = new Set(fieldDefinitions.map(f => f.field_key));
    return Array.from(allPlaceholders).filter(p => !definedKeys.has(p));
  };

  const undefinedPlaceholders = getUndefinedPlaceholders();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Left: Field Definitions */}
      <div className="space-y-4">
        <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
          <p className="text-sm text-purple-900">
            <strong>Field Definitions</strong> — Define the form fields customers will fill out to personalize their storybook.
            Use these field keys as <span className="font-mono bg-purple-100 px-1 rounded">[field_key]</span> tokens in Spread Blocks.
          </p>
        </div>

        {/* Validation Warnings */}
        {undefinedPlaceholders.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
            <p className="text-sm text-amber-800 font-medium mb-1">
              Undefined placeholders in spread blocks:
            </p>
            <div className="flex flex-wrap gap-1">
              {undefinedPlaceholders.map(p => (
                <span key={p} className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded font-mono text-xs">
                  [{p}]
                </span>
              ))}
            </div>
            <p className="text-xs text-amber-600 mt-2">
              Add field definitions for these placeholders to enable customer input.
            </p>
          </div>
        )}

      {/* Field List */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={hasPasswordField}
            onChange={e => setPasswordEnabled(e.target.checked)}
            className="w-4 h-4 mt-0.5 text-purple-600 rounded"
            data-testid="toggle-storybook-password-field"
          />
          <div>
            <p className="text-sm font-medium text-gray-700">Show storybook password field</p>
            <p className="text-xs text-gray-500">
              When enabled, customers will see a password field in personalization form.
            </p>
          </div>
        </label>
        {hasPasswordField && (
          <label className="flex items-center gap-2 cursor-pointer mt-2" style={{marginLeft: '24px'}}>
            <input
              type="checkbox"
              checked={passwordRequired}
              onChange={e => setPasswordRequired(e.target.checked)}
              className="w-3.5 h-3.5 text-red-500 rounded"
            />
            <span className="text-xs text-gray-600 font-medium">Mandatory</span>
          </label>
        )}
      </div>
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={hasVoiceNoteField}
            onChange={e => setVoiceNoteEnabled(e.target.checked)}
            className="w-4 h-4 mt-0.5 text-purple-600 rounded"
            data-testid="toggle-storybook-voice-note-field"
          />
          <div>
            <p className="text-sm font-medium text-gray-700">Show voice note field</p>
          </div>
        </label>
        {hasVoiceNoteField && (
          <label className="flex items-center gap-2 cursor-pointer mt-2" style={{marginLeft: '24px'}}>
            <input
              type="checkbox"
              checked={voiceNoteRequired}
              onChange={e => setVoiceNoteRequired(e.target.checked)}
              className="w-3.5 h-3.5 text-red-500 rounded"
            />
            <span className="text-xs text-gray-600 font-medium">Mandatory</span>
          </label>
        )}
      </div>

      {userFieldDefinitions.length > 0 ? (
        <div className="space-y-2">
          {userFieldDefinitions.map((field, idx) => (
            <div
              key={field.field_key}
              className="flex items-center gap-3 p-3 bg-gray-50 border border-gray-200 rounded-lg"
              data-testid={`field-def-${field.field_key}`}
            >
              {/* Reorder */}
              <div className="flex flex-col gap-0.5">
                <button
                  onClick={() => moveField(idx, -1)}
                  disabled={idx === 0}
                  className="p-0.5 text-gray-400 hover:text-gray-600 disabled:opacity-30"
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  onClick={() => moveField(idx, 1)}
                  disabled={idx === userFieldDefinitions.length - 1}
                  className="p-0.5 text-gray-400 hover:text-gray-600 disabled:opacity-30"
                >
                  <ChevronDown size={14} />
                </button>
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-semibold text-gray-900">{field.field_key}</span>
                  <span className="text-xs text-gray-500">{field.label}</span>
                  <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs">{field.type}</span>
                  {field.required && (
                    <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded text-xs">required</span>
                  )}
                  {getFieldUsage(field.field_key) ? (
                    <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs">used in blocks</span>
                  ) : (
                    <span className="px-2 py-0.5 bg-gray-100 text-gray-500 rounded text-xs">not used</span>
                  )}
                </div>
                {field.placeholder && (
                  <p className="text-xs text-gray-400 mt-0.5 truncate">Placeholder: {field.placeholder}</p>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1">
                <button
                  onClick={() => openEdit(idx)}
                  className="p-1.5 text-gray-500 hover:text-purple-600 hover:bg-purple-50 rounded transition-colors"
                  title="Edit"
                >
                  <Settings size={15} />
                </button>
                <button
                  onClick={() => deleteField(idx)}
                  className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                  title="Delete"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        !showAddForm && (
          <div className="text-center py-8 text-gray-400">
            <Layers size={32} className="mx-auto mb-2" />
            <p className="text-sm">No field definitions yet</p>
            <p className="text-xs mt-1">Add fields for customers to personalize their storybook</p>
          </div>
        )
      )}

      {/* Add Field Form */}
      {showAddForm && (
        <div className="border-2 border-purple-200 rounded-lg p-4 bg-purple-50 space-y-3">
          <h4 className="font-semibold text-gray-900 text-sm">
            {editIndex !== null ? 'Edit Field' : 'New Field Definition'}
          </h4>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Field Key *</label>
              <input
                type="text"
                value={form.field_key}
                onChange={e => setForm(p => ({ ...p, field_key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))}
                placeholder="dad_name"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent font-mono"
                data-testid="field-key-input"
                disabled={editIndex !== null}
              />
              <p className="text-xs text-gray-400 mt-0.5">Used as [field_key] token</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Label *</label>
              <input
                type="text"
                value={form.label}
                onChange={e => setForm(p => ({ ...p, label: e.target.value }))}
                placeholder="Father's Name"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                data-testid="field-label-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Type</label>
              <select
                value={form.type}
                onChange={e => setForm(p => ({ ...p, type: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                data-testid="field-type-select"
              >
                {FIELD_TYPES.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Max Length</label>
              <input
                type="number"
                value={form.max_length}
                onChange={e => setForm(p => ({ ...p, max_length: e.target.value }))}
                placeholder="50"
                min={1}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.required}
                  onChange={e => setForm(p => ({ ...p, required: e.target.checked }))}
                  className="w-4 h-4 text-purple-600 rounded"
                  data-testid="field-required-check"
                />
                <span className="text-sm font-medium text-gray-700">Required</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Placeholder</label>
              <input
                type="text"
                value={form.placeholder}
                onChange={e => setForm(p => ({ ...p, placeholder: e.target.value }))}
                placeholder="e.g. Enter dad's name"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Help Text</label>
              <input
                type="text"
                value={form.help_text}
                onChange={e => setForm(p => ({ ...p, help_text: e.target.value }))}
                placeholder="Shown below the input"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              />
            </div>
          </div>

          {form.type === 'select' && (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Options (comma-separated)</label>
              <input
                type="text"
                value={form.options}
                onChange={e => setForm(p => ({ ...p, options: e.target.value }))}
                placeholder="Option 1, Option 2, Option 3"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              />
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              onClick={handleSaveField}
              className="px-4 py-2 bg-purple-600 text-white text-sm rounded-lg hover:bg-purple-700 transition-colors font-medium"
              data-testid="save-field-def-btn"
            >
              {editIndex !== null ? 'Update Field' : 'Add Field'}
            </button>
            <button
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-gray-700 text-sm rounded-lg hover:bg-gray-100 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Add Button */}
      {!showAddForm && (
        <button
          onClick={openAdd}
          className="flex items-center gap-2 px-4 py-2 border-2 border-dashed border-purple-300 text-purple-600 rounded-lg hover:bg-purple-50 transition-colors w-full justify-center text-sm font-medium"
          data-testid="add-field-def-btn"
        >
          <Plus size={16} />
          Add Field Definition
        </button>
      )}
      </div>

      {/* Right: Live Form Preview */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-medium text-gray-900">Live Form Preview</h3>
          <button
            onClick={() => setShowPreview(!showPreview)}
            className="text-sm text-purple-600 hover:text-purple-700"
          >
            {showPreview ? 'Hide' : 'Show'} Preview
          </button>
        </div>
        
        {showPreview && (
          <div className="border-2 border-gray-200 rounded-xl bg-gray-50 p-4">
            <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
              {userFieldDefinitions.length === 0 && !hasPasswordField && !hasVoiceNoteField ? (
                <div className="text-center py-8 text-gray-400">
                  <Eye size={32} className="mx-auto mb-2 opacity-50" />
                  <p className="text-sm">Add fields to see preview</p>
                </div>
              ) : (
                <>
                  {/* User-defined fields preview */}
                  {userFieldDefinitions.map(field => (
                    <FormFieldPreview key={field.field_key} field={field} />
                  ))}

                  {/* Optional storybook password field */}
                  {hasPasswordField && (
                    <div className="border-t border-gray-100 pt-4 mt-4">
                      <p className="text-xs text-gray-400 mb-3">Storybook Access</p>
                      <FormFieldPreview field={STORYBOOK_PASSWORD_FIELD} />
                    </div>
                  )}
                  {hasVoiceNoteField && (
                    <div className="border-t border-gray-100 pt-4 mt-4">
                      <p className="text-xs text-gray-400 mb-3">Voice Note</p>
                      <FormFieldPreview field={STORYBOOK_VOICE_NOTE_FIELD} />
                    </div>
                  )}
                </>
              )}
            </div>
            <p className="text-xs text-gray-400 text-center mt-3">
              This is how the form will appear to customers
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// Form Field Preview Component
function FormFieldPreview({ field }) {
  const baseClass = "w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-gray-50 text-gray-400";
  
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {field.label}
        {field.required && <span className="text-red-500 ml-1">*</span>}
        {field.is_system_field && (
          <span className="ml-2 text-xs text-gray-400">(system)</span>
        )}
      </label>
      
      {(field.type === 'text' || field.type === 'password') && (
        <input
          type={field.type}
          placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
          disabled
          className={baseClass}
        />
      )}
      
      {field.type === 'textarea' && (
        <textarea
          placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
          disabled
          rows={3}
          className={`${baseClass} resize-none`}
        />
      )}
      
      {field.type === 'date' && (
        <input
          type="date"
          disabled
          className={baseClass}
        />
      )}
      
      {field.type === 'select' && (
        <select disabled className={baseClass}>
          <option>Select an option...</option>
          {(field.options || []).map(opt => (
            <option key={opt}>{opt}</option>
          ))}
        </select>
      )}
      
      {field.type === 'image' && (
        <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center bg-gray-50">
          <Upload size={20} className="mx-auto text-gray-300 mb-1" />
          <p className="text-xs text-gray-400">Click to upload image</p>
        </div>
      )}

      {field.type === 'audio' && (
        <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center bg-gray-50">
          <Upload size={20} className="mx-auto text-gray-300 mb-1" />
          <p className="text-xs text-gray-400">Click to upload audio</p>
        </div>
      )}
      
      {field.help_text && (
        <p className="text-xs text-gray-400 mt-1">{field.help_text}</p>
      )}
    </div>
  );
}

// ── Greeting Card Editor ──────────────────────────────────────────────────────
function GreetingCardEditor({ templateId, config, onChangeConfig, fields, onChangeFields, imageUrl, onImageUpload }) {
  const [uploading, setUploading] = useState(false);
  const navigate = useNavigate();

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`${API_URL}/api/admin/templates/${templateId}/greeting-card`, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) throw new Error('Upload failed');
      const data = await response.json();
      onImageUpload(data.image_url);
      toast.success('Greeting card base uploaded!');
    } catch (err) {
      toast.error('Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
        <p className="text-sm text-purple-900">
          <strong>Greeting Card Setup</strong> — Upload a base image and place the QR code, personal message, and password hint zones.
        </p>
      </div>

      {/* Upload Section */}
      <div className="bg-white border border-gray-200 rounded-xl p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">1. Base Image</h3>
        <div className="flex items-center gap-6">
          <div className="flex-1">
            <p className="text-sm text-gray-600 mb-4">
              Upload a high-quality PNG or JPG to use as the background for your greeting card.
            </p>
            <label className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors cursor-pointer disabled:opacity-50">
              <Upload size={18} />
              {uploading ? 'Uploading...' : 'Upload Base Image'}
              <input type="file" className="hidden" onChange={handleImageUpload} disabled={uploading} accept="image/*" />
            </label>
          </div>
          {imageUrl && (
            <div className="w-32 h-32 rounded-lg border border-gray-200 overflow-hidden bg-gray-50 flex items-center justify-center">
              <img src={imageUrl} alt="Base" className="max-w-full max-h-full object-contain" />
            </div>
          )}
        </div>
      </div>

      {/* Field Definitions Section */}
      <div className="bg-white border border-gray-200 rounded-xl p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">2. Field Definitions</h3>
        <p className="text-sm text-gray-600 mb-6">
          Configure the fields that will appear on the customer personalization form for the greeting card.
        </p>
        <GreetingCardFieldEditor fields={fields} onChange={onChangeFields} />
      </div>

      {/* Visual Placement Section */}
      {imageUrl && (
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">3. Visual Design</h3>
              <p className="text-sm text-gray-600 mt-1">
                Use the visual editor to place the QR code, personal message, and other elements on the greeting card.
              </p>
            </div>
          </div>
          
          <div className="flex justify-center p-8 border border-gray-200 rounded-lg bg-gray-50 border-dashed">
            <button
              onClick={() => navigate(`/admin/templates/${templateId}/spread-editor?mode=greeting_card`)}
              className="flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-sm font-medium"
            >
              <Palette size={18} />
              Design in Spread Editor
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function GreetingCardFieldEditor({ fields, onChange }) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newField, setNewField] = useState({ field_key: '', label: '', type: 'text' });

  // Initialize with default fields if empty
  useEffect(() => {
    if (!fields || fields.length === 0) {
      onChange([
        { field_key: 'greeting_note', label: 'Personal Message', type: 'textarea', placeholder: 'Enter your message...', help_text: 'This will be printed on your greeting card', required: false, show_on_form: true },
        { field_key: 'password_hint', label: 'Password Hint', type: 'text', placeholder: 'e.g. My birth year', help_text: 'Helps recipient unlock the storybook', required: false, show_on_form: true }
      ]);
    }
  }, [fields, onChange]);

  const updateField = (index, updates) => {
    const newFields = [...fields];
    newFields[index] = { ...newFields[index], ...updates };
    onChange(newFields);
  };

  const deleteField = (index) => {
    const newFields = fields.filter((_, i) => i !== index);
    onChange(newFields);
  };

  const moveField = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    const newFields = [...fields];
    [newFields[index], newFields[target]] = [newFields[target], newFields[index]];
    onChange(newFields);
  };

  const addField = () => {
    if (!newField.field_key.trim() || !newField.label.trim()) {
      toast.error('Field key and label are required');
      return;
    }
    const key = newField.field_key.trim().toLowerCase().replace(/\s+/g, '_');
    if (fields.some(f => f.field_key === key)) {
      toast.error(`Field key "${key}" already exists`);
      return;
    }
    onChange([...fields, {
      field_key: key,
      label: newField.label.trim(),
      type: newField.type,
      placeholder: '',
      help_text: '',
      required: false,
      show_on_form: true
    }]);
    setNewField({ field_key: '', label: '', type: 'text' });
    setShowAddForm(false);
    toast.success('Field added');
  };

  if (!fields || fields.length === 0) return null;

  return (
    <div className="space-y-4">
      {fields.map((field, idx) => (
        <div key={idx} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              {/* Reorder arrows */}
              <div className="flex flex-col gap-0.5">
                <button onClick={() => moveField(idx, -1)} disabled={idx === 0} className="p-0.5 text-gray-400 hover:text-gray-600 disabled:opacity-20">
                  <ChevronUp size={14} />
                </button>
                <button onClick={() => moveField(idx, fields.length - 1 === idx ? 0 : 1)} disabled={idx === fields.length - 1} className="p-0.5 text-gray-400 hover:text-gray-600 disabled:opacity-20">
                  <ChevronDown size={14} />
                </button>
              </div>
              <div className={`p-2 rounded-lg ${field.type === 'textarea' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                <Type size={18} />
              </div>
              <div>
                <h4 className="font-medium text-gray-900">{field.label || 'Untitled Field'}</h4>
                <p className="text-xs text-gray-500 font-mono">{field.field_key}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={field.show_on_form}
                  onChange={(e) => updateField(idx, { show_on_form: e.target.checked })}
                  className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500"
                />
                <span className="text-sm text-gray-700">Show on form</span>
              </label>
              <button
                onClick={() => deleteField(idx)}
                className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                title="Delete field"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wider">Label</label>
              <input
                type="text"
                value={field.label}
                onChange={(e) => updateField(idx, { label: e.target.value })}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wider">Type</label>
              <select
                value={field.type}
                onChange={(e) => updateField(idx, { type: e.target.value })}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-purple-500 outline-none"
              >
                <option value="text">Text Input</option>
                <option value="textarea">Textarea</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wider">Placeholder</label>
              <input
                type="text"
                value={field.placeholder}
                onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wider">Helping Note</label>
              <input
                type="text"
                value={field.help_text}
                onChange={(e) => updateField(idx, { help_text: e.target.value })}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
            <div className="col-span-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={(e) => updateField(idx, { required: e.target.checked })}
                  className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500"
                />
                <span className="text-sm text-gray-700 font-medium">Required field</span>
              </label>
            </div>
          </div>
        </div>
      ))}

      {/* Add field form */}
      {showAddForm ? (
        <div className="border-2 border-dashed border-purple-300 rounded-lg p-4 bg-purple-50">
          <h4 className="text-sm font-medium text-purple-800 mb-3">Add New Greeting Card Field</h4>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Field Key</label>
              <input
                type="text"
                value={newField.field_key}
                onChange={(e) => setNewField(p => ({ ...p, field_key: e.target.value }))}
                placeholder="e.g. recipient_name"
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Label</label>
              <input
                type="text"
                value={newField.label}
                onChange={(e) => setNewField(p => ({ ...p, label: e.target.value }))}
                placeholder="e.g. Recipient Name"
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Type</label>
              <select
                value={newField.type}
                onChange={(e) => setNewField(p => ({ ...p, type: e.target.value }))}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-purple-500 outline-none"
              >
                <option value="text">Text Input</option>
                <option value="textarea">Textarea</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={addField} className="px-4 py-1.5 bg-purple-600 text-white text-sm rounded-lg hover:bg-purple-700 transition-colors">
              Add
            </button>
            <button onClick={() => setShowAddForm(false)} className="px-4 py-1.5 bg-gray-200 text-gray-700 text-sm rounded-lg hover:bg-gray-300 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowAddForm(true)}
          className="w-full p-3 border-2 border-dashed border-gray-300 rounded-lg text-sm text-gray-500 hover:border-purple-400 hover:text-purple-600 hover:bg-purple-50 transition-colors flex items-center justify-center gap-2"
        >
          <Plus size={16} />
          Add Greeting Card Field
        </button>
      )}
    </div>
  );
}

function GreetingCardZoneOverlay({ zone, config, onUpdate }) {
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const startPos = useRef({ x: 0, y: 0 });
  const startRect = useRef({ x: 0, y: 0, w: 0, h: 0 });

  const currentX = config[`${zone}_x`];
  const currentY = config[`${zone}_y`];
  const currentW = config[`${zone}_width`];
  const currentH = config[`${zone}_height`];

  const handleMouseDown = (e, type) => {
    e.preventDefault();
    setIsDragging(type === 'drag');
    setIsResizing(type === 'resize');
    startPos.current = { x: e.clientX, y: e.clientY };
    startRect.current = { x: currentX, y: currentY, w: currentW, h: currentH };
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDragging && !isResizing) return;

      const dx = e.clientX - startPos.current.x;
      const dy = e.clientY - startPos.current.y;

      if (isDragging) {
        onUpdate({
          x: Math.max(0, startRect.current.x + dx),
          y: Math.max(0, startRect.current.y + dy)
        });
      } else if (isResizing) {
        onUpdate({
          width: Math.max(20, startRect.current.w + dx),
          height: Math.max(20, startRect.current.h + dy)
        });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };

    if (isDragging || isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, isResizing, onUpdate]);

  const zoneColors = {
    qr: 'border-blue-500 bg-blue-500/20',
    note: 'border-green-500 bg-green-500/20',
    password: 'border-yellow-500 bg-yellow-500/20'
  };

  const zoneLabels = {
    qr: 'QR CODE',
    note: 'PERSONAL NOTE',
    password: 'PASSWORD HINT'
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: `${currentX}px`,
        top: `${currentY}px`,
        width: `${currentW}px`,
        height: `${currentH}px`,
        cursor: isDragging ? 'grabbing' : 'grab',
      }}
      className={`border-2 ${zoneColors[zone]} flex flex-col items-center justify-center select-none group shadow-lg`}
      onMouseDown={(e) => handleMouseDown(e, 'drag')}
    >
      <div className="bg-white/90 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider pointer-events-none">
        {zoneLabels[zone]}
      </div>
      
      <div
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-center justify-center"
        onMouseDown={(e) => {
          e.stopPropagation();
          handleMouseDown(e, 'resize');
        }}
      >
        <div className="w-2 h-2 bg-white border border-gray-400 rounded-sm" />
      </div>

      <div className="absolute -top-6 left-0 flex gap-2 text-[10px] text-white font-mono bg-black/50 px-2 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity">
        <span>X: {Math.round(currentX)}</span>
        <span>Y: {Math.round(currentY)}</span>
      </div>
    </div>
  );
}

export default TemplateManagement;