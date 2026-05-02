import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  Loader2, CheckCircle, AlertCircle, Upload, X, Image as ImageIcon,
  Lock, Send, BookOpen, Eye, EyeOff, ExternalLink, Copy, Key, Crop, Play, Pause, DownloadCloud, Gift
} from 'lucide-react';
import { toast } from 'sonner';
import ReactCrop from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';

const API_URL = process.env.REACT_APP_BACKEND_URL || '';

// Polling constants for post-submit status check
const STATUS_POLL_INTERVAL_MS = 2000;
const STATUS_MAX_POLLS = 60; // 2 minutes max

// Brand
const BRAND_NAME = "Keepsake Gifts";
const SUPPORT_EMAIL = "orchidsplanner@gmail.com";

// Image crop aspect ratio (1:1 square)
const IMAGE_ASPECT_RATIO = 1 / 1;

function PersonalizationForm() {
  const { token } = useParams();
  const navigate = useNavigate();
  
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [session, setSession] = useState(null);
  const [error, setError] = useState(null);
  
  const [formData, setFormData] = useState({});
  const [formErrors, setFormErrors] = useState({});
  const [uploadingField, setUploadingField] = useState(null);
  
  // Image crop modal state
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropFieldKey, setCropFieldKey] = useState(null);
  const [cropImageSrc, setCropImageSrc] = useState(null);
  const [crop, setCrop] = useState(null);
  const [completedCrop, setCompletedCrop] = useState(null);
  const cropImageRef = useRef(null);
  const originalFileRef = useRef(null);
  
  // Post-submit polling state
  const [isPollingStatus, setIsPollingStatus] = useState(false);
  const [generationComplete, setGenerationComplete] = useState(false);
  const [finalViewUrl, setFinalViewUrl] = useState(null);
  
  // Store submitted data for success page display
  const [submittedData, setSubmittedData] = useState(null);
  const statusAnchorRef = useRef(null);
  
  // Load session data
  useEffect(() => {
    const loadSession = async () => {
      try {
        const response = await fetch(`${API_URL}/api/personalization/session/${token}`);
        
        if (!response.ok) {
          if (response.status === 404) {
            setError('Session not found. Please check your link.');
          } else if (response.status === 410) {
            setError('This session has expired. Please contact support.');
          } else {
            setError('Failed to load session. Please try again.');
          }
          return;
        }
        
        const data = await response.json();
        setSession(data);
        
        // Check if already completed
        if (data.status === 'completed' && data.customer_view_url) {
          setGenerationComplete(true);
          setFinalViewUrl(data.customer_view_url);
          // Store the personalization data for display
          if (data.personalization_data) {
            setSubmittedData(data.personalization_data);
          }
        }
        
        // Pre-fill form if data exists (for viewing submitted data)
        if (data.personalization_data && Object.keys(data.personalization_data).length > 0) {
          setFormData(data.personalization_data);
          setSubmittedData(data.personalization_data);
        }
        
      } catch (err) {
        console.error('Error loading session:', err);
        setError('Network error. Please check your connection.');
      } finally {
        setLoading(false);
      }
    };
    
    loadSession();
  }, [token]);
  
  // Poll for generation status after submission
  const pollStatus = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/personalization/session/${token}/status`);
      if (!response.ok) return false;
      
      const data = await response.json();
      
      if (data.status === 'completed' && data.customer_view_url) {
        setGenerationComplete(true);
        setFinalViewUrl(data.customer_view_url);
        setSession(prev => ({
          ...prev,
          status: 'completed',
          customer_view_url: data.customer_view_url,
          greeting_card_url: data.greeting_card_url || prev?.greeting_card_url
        }));
        return true; // Stop polling
      }
      
      if (data.status === 'failed') {
        toast.error(data.error_message || 'Storybook generation failed. Please contact support.');
        setSession(prev => ({ ...prev, status: 'failed' }));
        return true; // Stop polling
      }
      
      return false; // Continue polling
    } catch {
      return false;
    }
  }, [token]);
  
  // Start polling after successful submission
  useEffect(() => {
    if (!isPollingStatus) return;
    
    let pollCount = 0;
    let timer = null;
    let stopped = false;
    
    const runPoll = async () => {
      if (stopped) return;
      pollCount++;
      
      const done = await pollStatus();
      if (done || stopped) {
        setIsPollingStatus(false);
        return;
      }
      
      if (pollCount >= STATUS_MAX_POLLS) {
        setIsPollingStatus(false);
        toast.info('Your storybook is still being generated. Please refresh the page in a few minutes.');
        return;
      }
      
      timer = setTimeout(runPoll, STATUS_POLL_INTERVAL_MS);
    };
    
    runPoll();
    
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [isPollingStatus, pollStatus]);

  // Auto-scroll to status area after submit so users see progress immediately.
  useEffect(() => {
    if ((isPollingStatus || generationComplete) && statusAnchorRef.current) {
      statusAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [isPollingStatus, generationComplete]);
  
  // Handle text input changes
  const handleInputChange = (fieldKey, value) => {
    setFormData(prev => ({ ...prev, [fieldKey]: value }));
    // Clear error when user types
    if (formErrors[fieldKey]) {
      setFormErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[fieldKey];
        return newErrors;
      });
    }
  };
  
  // Open crop modal when image is selected
  const handleImageSelect = (fieldKey, file) => {
    if (!file) return;
    
    // Validate file type
    if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
      toast.error('Please upload a JPG or PNG image');
      return;
    }
    
    // Validate file size (5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be 5MB or less');
      return;
    }
    
    // Store original file reference
    originalFileRef.current = file;
    
    // Create preview URL and open crop modal
    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result);
      setCropFieldKey(fieldKey);
      setCropModalOpen(true);
      // Initialize crop to center with 4:3 aspect ratio
      setCrop(null);
      setCompletedCrop(null);
    };
    reader.readAsDataURL(file);
  };
  
  // Handle when image loads in crop modal
  const onCropImageLoad = useCallback((e) => {
    cropImageRef.current = e.currentTarget;
    const { width, height } = e.currentTarget;
    
    // Calculate initial crop area (centered, 4:3 aspect ratio)
    const aspectRatio = IMAGE_ASPECT_RATIO;
    let cropWidth, cropHeight;
    
    if (width / height > aspectRatio) {
      // Image is wider than 4:3
      cropHeight = height * 0.9;
      cropWidth = cropHeight * aspectRatio;
    } else {
      // Image is taller than 4:3
      cropWidth = width * 0.9;
      cropHeight = cropWidth / aspectRatio;
    }
    
    const initialCrop = {
      unit: 'px',
      x: (width - cropWidth) / 2,
      y: (height - cropHeight) / 2,
      width: cropWidth,
      height: cropHeight,
    };
    
    setCrop(initialCrop);
  }, []);
  
  // Create cropped image blob
  const getCroppedImageBlob = useCallback(() => {
    return new Promise((resolve, reject) => {
      if (!cropImageRef.current || !completedCrop) {
        reject(new Error('No crop data'));
        return;
      }
      
      const canvas = document.createElement('canvas');
      const image = cropImageRef.current;
      const scaleX = image.naturalWidth / image.width;
      const scaleY = image.naturalHeight / image.height;
      
      // Set canvas size to cropped area
      canvas.width = completedCrop.width * scaleX;
      canvas.height = completedCrop.height * scaleY;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }
      
      ctx.drawImage(
        image,
        completedCrop.x * scaleX,
        completedCrop.y * scaleY,
        completedCrop.width * scaleX,
        completedCrop.height * scaleY,
        0,
        0,
        canvas.width,
        canvas.height
      );
      
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Failed to create blob'));
          }
        },
        'image/jpeg',
        0.9
      );
    });
  }, [completedCrop]);
  
  // Confirm crop and upload
  const handleCropConfirm = async () => {
    if (!completedCrop || !cropFieldKey) {
      toast.error('Please select a crop area');
      return;
    }
    
    setUploadingField(cropFieldKey);
    
    try {
      const croppedBlob = await getCroppedImageBlob();
      const originalFile = originalFileRef.current;
      
      // Create a new file from the cropped blob
      const croppedFile = new File(
        [croppedBlob],
        originalFile.name,
        { type: 'image/jpeg' }
      );
      
      const formDataUpload = new FormData();
      formDataUpload.append('file', croppedFile);
      formDataUpload.append('field_key', cropFieldKey);
      
      const response = await fetch(
        `${API_URL}/api/personalization/session/${token}/upload-image`,
        {
          method: 'POST',
          body: formDataUpload
        }
      );
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Upload failed');
      }
      
      const result = await response.json();
      
      // Store image data in form
      setFormData(prev => ({
        ...prev,
        [cropFieldKey]: {
          url: result.url,
          filename: result.filename,
          display_name: originalFile.name
        }
      }));
      
      toast.success('Image cropped and uploaded successfully!');
      
      // Close modal and reset
      setCropModalOpen(false);
      setCropImageSrc(null);
      setCropFieldKey(null);
      setCrop(null);
      setCompletedCrop(null);
      originalFileRef.current = null;
      
    } catch (err) {
      console.error('Upload error:', err);
      toast.error(err.message || 'Failed to upload image');
    } finally {
      setUploadingField(null);
    }
  };
  
  // Cancel crop
  const handleCropCancel = () => {
    setCropModalOpen(false);
    setCropImageSrc(null);
    setCropFieldKey(null);
    setCrop(null);
    setCompletedCrop(null);
    originalFileRef.current = null;
  };
  
  // Handle image upload (legacy - now redirects to crop)
  const handleImageUpload = async (fieldKey, file) => {
    handleImageSelect(fieldKey, file);
  };

  const handleAudioUpload = async (fieldKey, file) => {
    if (!file) return;

    const allowed = [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/mp4',
      'audio/x-m4a'
    ];
    if (!allowed.includes(file.type)) {
      toast.error('Please upload MP3, M4A, or WAV audio');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Audio must be 15MB or less');
      return;
    }

    setUploadingField(fieldKey);
    try {
      const formDataUpload = new FormData();
      formDataUpload.append('file', file);
      formDataUpload.append('field_key', fieldKey);

      const response = await fetch(
        `${API_URL}/api/personalization/session/${token}/upload-audio`,
        { method: 'POST', body: formDataUpload }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Upload failed');
      }

      const result = await response.json();
      setFormData(prev => ({
        ...prev,
        [fieldKey]: {
          url: result.url,
          filename: result.filename,
          display_name: file.name,
          size: file.size,
          content_type: file.type
        }
      }));
      toast.success('Audio uploaded successfully!');
    } catch (err) {
      toast.error(err.message || 'Failed to upload audio');
    } finally {
      setUploadingField(null);
    }
  };
  
  // Remove uploaded image
  const handleRemoveImage = (fieldKey) => {
    setFormData(prev => {
      const newData = { ...prev };
      delete newData[fieldKey];
      return newData;
    });
  };
  
  // Download greeting card forcefully
  const handleDownloadCard = async (e) => {
    e.preventDefault();
    try {
      const url = `${API_URL}${session.greeting_card_url}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch image');
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = blobUrl;
      a.download = `greeting-card-${session.order_id || 'download'}.png`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(blobUrl);
      document.body.removeChild(a);
    } catch (err) {
      console.error('Download failed:', err);
      // Fallback: just open the image in a new tab
      window.open(`${API_URL}${session.greeting_card_url}`, '_blank');
    }
  };
  
  // Validate form
  const validateForm = () => {
    const errors = {};
    const fieldDefs = [...(session?.field_definitions || []), ...(session?.greeting_card_fields || [])];
    
    fieldDefs.forEach(field => {
      const value = formData[field.field_key];
      
      // Skip validation for optional system fields (like view_password)
      if (field.is_system_field && !field.required) {
        return;
      }
      
      if (field.required) {
        if (field.type === 'image' || field.type === 'audio') {
          if (!value || !value.url) {
            errors[field.field_key] = `${field.label} is required`;
          }
        } else if (!value || (typeof value === 'string' && !value.trim())) {
          errors[field.field_key] = `${field.label} is required`;
        }
      }
      
      if (value && field.max_length && typeof value === 'string') {
        if (value.length > field.max_length) {
          errors[field.field_key] = `${field.label} must be ${field.max_length} characters or less`;
        }
      }
    });
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };
  
  // Submit form
  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) {
      toast.error('Please fix the errors before submitting');
      return;
    }
    
    // Confirm submission (one-time only)
    const confirmed = window.confirm(
      'Are you sure you want to submit? You can only submit once and cannot make changes afterward.'
    );
    
    if (!confirmed) return;
    
    setSubmitting(true);
    
    // Store the form data for success screen
    setSubmittedData({ ...formData });
    
    try {
      const response = await fetch(
        `${API_URL}/api/personalization/session/${token}/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ personalization_data: formData })
        }
      );
      
      if (!response.ok) {
        const error = await response.json();
        
        if (response.status === 409) {
          toast.error('This form has already been submitted');
          // Reload to show locked state
          window.location.reload();
          return;
        }
        
        if (error.detail?.validation_errors) {
          const validationErrors = {};
          error.detail.validation_errors.forEach(err => {
            // Try to extract field name from error message
            const fieldDef = session.field_definitions.find(f => 
              err.toLowerCase().includes(f.label.toLowerCase())
            );
            if (fieldDef) {
              validationErrors[fieldDef.field_key] = err;
            }
          });
          setFormErrors(validationErrors);
          toast.error('Please fix the validation errors');
          return;
        }
        
        throw new Error(error.detail?.error || error.detail || 'Submission failed');
      }
      
      toast.success('Personalization submitted! Your storybook is being generated.');
      
      // Update session state to show generating
      setSession(prev => ({
        ...prev,
        status: 'submitted',
        form_locked: true
      }));
      
      // Start polling for completion
      setIsPollingStatus(true);
      
    } catch (err) {
      console.error('Submit error:', err);
      toast.error(err.message || 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  };
  
  // Copy password to clipboard
  const copyPassword = () => {
    const password = submittedData?.view_password;
    if (password) {
      navigator.clipboard.writeText(password);
      toast.success('Password copied to clipboard!');
    }
  };
  
  // Render loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-pink-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 text-purple-600 animate-spin mx-auto mb-4" />
          <p className="text-gray-600">Loading your personalization form...</p>
        </div>
      </div>
    );
  }
  
  // Render error state
  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-pink-50 to-blue-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-8 text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Oops!</h2>
          <p className="text-gray-600 mb-4">{error}</p>
          <p className="text-sm text-gray-500">
            Need help? Contact us at <a href={`mailto:${SUPPORT_EMAIL}`} className="text-purple-600">{SUPPORT_EMAIL}</a>
          </p>
        </div>
      </div>
    );
  }
  
  const isLocked = session?.form_locked || session?.status === 'submitted' || session?.status === 'completed' || session?.status === 'processing';
  const fieldDefinitions = session?.field_definitions || [];
  
  // Check if there are no fields configured at all
  const hasNoFields = fieldDefinitions.length === 0;
  
  // Separate user fields and system fields
  const userFields = fieldDefinitions.filter(f => !f.is_system_field);
  const systemFields = fieldDefinitions.filter(f => f.is_system_field);
  
  // Get submitted password for success display
  const submittedPassword = submittedData?.view_password;
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-pink-50 to-blue-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-purple-100 rounded-full mb-4">
            <BookOpen className="w-8 h-8 text-purple-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            {session?.product_title || 'Your Storybook'}
          </h1>
          <p className="text-gray-500">
            Order Reference: <span className="font-mono">{session?.order_reference}</span>
          </p>
        </div>
        
        {/* Form Card */}
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          <div ref={statusAnchorRef} />
          {/* No Fields Error State */}
          {hasNoFields && !isLocked && (
            <div className="bg-yellow-50 border-b border-yellow-100 px-6 py-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-6 h-6 text-yellow-600 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-semibold text-yellow-800 mb-1">
                    No personalization fields configured
                  </h3>
                  <p className="text-yellow-700 text-sm">
                    This storybook template doesn't have any personalization fields set up yet. 
                    Please contact us at <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">{SUPPORT_EMAIL}</a>.
                  </p>
                </div>
              </div>
            </div>
          )}
          
          {/* Instructions Banner */}
          {!isLocked && !hasNoFields && (
            <div className="bg-purple-50 border-b border-purple-100 px-6 py-4">
              <p className="text-purple-800 text-sm">
                <strong>Fill in the details below</strong> to personalize your storybook. 
                <span className="text-purple-600"> You can only submit once</span>, so please make sure everything is correct.
              </p>
            </div>
          )}
          
          {/* Generation Complete - Success State */}
          {generationComplete && finalViewUrl && (
            <div className="p-6 space-y-6">
              {/* Success Banner */}
              <div className="bg-green-50 border border-green-200 rounded-xl p-6 text-center">
                <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-3" />
                <h2 className="text-2xl font-bold text-green-800 mb-2">Your storybook is ready!</h2>
                <a 
                  href={finalViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-8 py-4 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition-colors mt-2"
                  data-testid="view-storybook-link"
                >
                  <ExternalLink className="w-5 h-5" />
                  View Your Storybook
                </a>
              </div>
              
              {/* Greeting Card Download */}
              {session?.greeting_card_url && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-6 text-center">
                  <div className="flex items-center justify-center w-12 h-12 bg-blue-100 rounded-full mx-auto mb-3">
                    <DownloadCloud className="w-6 h-6 text-blue-600" />
                  </div>
                  <h3 className="text-xl font-bold text-blue-900 mb-1">Your greeting card is ready!</h3>
                  <p className="text-blue-700 text-sm mb-4">Download and share your personalized greeting card.</p>
                  <button 
                    onClick={handleDownloadCard}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    <DownloadCloud className="w-5 h-5" />
                    Download Greeting Card (PNG)
                  </button>
                </div>
              )}
              
              {/* Password Display */}
              {submittedPassword && (
                <div className="bg-purple-50 border border-purple-200 rounded-xl p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Key className="w-5 h-5 text-purple-600" />
                    <span className="font-semibold text-purple-900">Storybook password</span>
                  </div>
                  <div className="flex items-center gap-3 bg-white rounded-lg px-4 py-3 border border-purple-200">
                    <code className="flex-1 text-lg font-mono text-purple-800 tracking-wider">
                      {submittedPassword}
                    </code>
                    <button
                      onClick={copyPassword}
                      className="p-2 hover:bg-purple-100 rounded-lg transition-colors"
                      title="Copy password"
                    >
                      <Copy className="w-5 h-5 text-purple-600" />
                    </button>
                  </div>
                  <p className="text-sm text-purple-700 mt-2">
                    Save this password to open your storybook later.
                  </p>
                </div>
              )}
              
              {/* Personalization Details */}
              {submittedData && userFields.length > 0 && (
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <div className="bg-gray-50 px-5 py-3 border-b border-gray-200">
                    <h3 className="font-semibold text-gray-800">Your personalization details</h3>
                  </div>
                  <div className="divide-y divide-gray-100">
                    {userFields.map(field => {
                      const value = submittedData[field.field_key];
                      if (!value) return null;
                      
                      // Handle image values
                      const displayValue = typeof value === 'object' && value.display_name 
                        ? value.display_name 
                        : typeof value === 'string' ? value : '';
                      
                      if (!displayValue) return null;
                      
                      return (
                        <div key={field.field_key} className="px-5 py-3 flex justify-between items-start">
                          <span className="text-gray-600 text-sm">{field.label}</span>
                          <span className="text-gray-900 font-medium text-sm text-right max-w-[60%]">
                            {displayValue}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              
              {/* Support Note */}
              <p className="text-center text-sm text-gray-500">
                Need help? Contact us at <a href={`mailto:${SUPPORT_EMAIL}`} className="text-purple-600">{SUPPORT_EMAIL}</a>
              </p>
            </div>
          )}
          
          {/* Generating State */}
          {isPollingStatus && !generationComplete && (
            <div className="bg-blue-50 border-b border-blue-100 px-6 py-6">
              <div className="flex items-center gap-3">
                <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                <div>
                  <span className="font-semibold text-blue-800">Generating your storybook...</span>
                  <p className="text-blue-600 text-sm mt-1">
                    This usually takes less than a minute. Please don't close this page.
                  </p>
                </div>
              </div>
            </div>
          )}
          
          {/* Locked Banner (submitted but not generation complete yet) */}
          {isLocked && !generationComplete && !isPollingStatus && (
            <div className="bg-amber-50 border-b border-amber-100 px-6 py-4">
              <div className="flex items-center gap-2 text-amber-800">
                <Lock className="w-5 h-5" />
                <span className="font-medium">
                  {session?.status === 'processing' 
                    ? 'Your storybook is being generated...' 
                    : session?.status === 'failed'
                    ? `Generation failed. Please contact us at ${SUPPORT_EMAIL}`
                    : 'Form submitted. Processing your storybook...'}
                </span>
              </div>
              {session?.customer_view_url && (
                <a 
                  href={session.customer_view_url}
                  className="inline-flex items-center gap-2 mt-3 text-amber-700 hover:text-amber-800 font-medium"
                >
                  <CheckCircle className="w-4 h-4" />
                  View Your Storybook
                </a>
              )}
            </div>
          )}
          
          {/* Form - Only show if not complete */}
          {!generationComplete && (
            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              {/* Section 1: Storybook Personalization */}
              {fieldDefinitions.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-purple-700 mb-4 flex items-center gap-2 uppercase tracking-wider">
                    <BookOpen className="w-4 h-4" />
                    Storybook Personalization
                  </h3>
                  <div className="space-y-5">
                    {fieldDefinitions.map(field => (
                      <FieldInput
                        key={field.field_key}
                        field={field}
                        value={formData[field.field_key]}
                        error={formErrors[field.field_key]}
                        disabled={isLocked}
                        uploading={uploadingField === field.field_key}
                        onChange={(value) => handleInputChange(field.field_key, value)}
                        onUpload={(file) => {
                          if (field.type === 'audio') {
                            handleAudioUpload(field.field_key, file);
                          } else {
                            handleImageUpload(field.field_key, file);
                          }
                        }}
                        onRemoveImage={() => handleRemoveImage(field.field_key)}
                        token={token}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Section 2: Greeting Card Personalization */}
              {session?.greeting_card_fields?.filter(f => f.show_on_form).length > 0 && (
                <div className="border-t border-gray-200 pt-6 mt-6">
                  <h3 className="text-sm font-semibold text-amber-700 mb-4 flex items-center gap-2 uppercase tracking-wider">
                    <Gift className="w-4 h-4" />
                    Greeting Card Personalization
                  </h3>
                  <div className="space-y-5">
                    {session.greeting_card_fields.filter(f => f.show_on_form).map(field => (
                      <FieldInput
                        key={field.field_key}
                        field={field}
                        value={formData[field.field_key]}
                        error={formErrors[field.field_key]}
                        disabled={isLocked}
                        uploading={uploadingField === field.field_key}
                        onChange={(value) => handleInputChange(field.field_key, value)}
                        onUpload={(file) => {
                          if (field.type === 'audio') {
                            handleAudioUpload(field.field_key, file);
                          } else {
                            handleImageUpload(field.field_key, file);
                          }
                        }}
                        onRemoveImage={() => handleRemoveImage(field.field_key)}
                        token={token}
                      />
                    ))}
                  </div>
                </div>
              )}
              
              {/* Submit Button */}
              {!isLocked && !hasNoFields && (
                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-purple-600 text-white font-semibold rounded-xl hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    data-testid="submit-personalization-btn"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <Send className="w-5 h-5" />
                        Submit & Generate My Storybook
                      </>
                    )}
                  </button>
                  <p className="text-center text-xs text-gray-400 mt-3">
                    By submitting, you confirm all details are correct. This cannot be undone.
                  </p>
                </div>
              )}
            </form>
          )}
        </div>
        
        {/* Footer */}
        <div className="text-center mt-8">
          <p className="text-sm text-gray-500">
            Made with love by <span className="text-purple-600 font-medium">{BRAND_NAME}</span>
          </p>
        </div>
      </div>
      
      {/* Image Crop Modal */}
      {cropModalOpen && cropImageSrc && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl overflow-hidden max-w-2xl w-full max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 bg-gray-50">
              <div className="flex items-center gap-2">
                <Crop className="w-5 h-5 text-purple-600" />
                <h3 className="font-semibold text-gray-900">Crop Image (4:3)</h3>
              </div>
              <button
                onClick={handleCropCancel}
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            
            {/* Crop Area */}
            <div className="flex-1 overflow-auto p-4 bg-gray-100 flex items-center justify-center min-h-[300px]">
              <ReactCrop
                crop={crop}
                onChange={(c) => setCrop(c)}
                onComplete={(c) => setCompletedCrop(c)}
                aspect={IMAGE_ASPECT_RATIO}
                className="max-w-full max-h-[60vh]"
              >
                <img
                  src={cropImageSrc}
                  alt="Crop preview"
                  onLoad={onCropImageLoad}
                  className="max-w-full max-h-[60vh] object-contain"
                  style={{ maxHeight: '60vh' }}
                />
              </ReactCrop>
            </div>
            
            {/* Info */}
            <div className="px-5 py-2 bg-purple-50 border-t border-purple-100">
              <p className="text-xs text-purple-700 flex items-center gap-1">
                <ImageIcon size={12} />
                Drag to position the crop area. Image will be cropped to 4:3 aspect ratio for optimal display.
              </p>
            </div>
            
            {/* Actions */}
            <div className="flex items-center justify-end gap-3 px-5 py-3 border-t border-gray-200">
              <button
                onClick={handleCropCancel}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCropConfirm}
                disabled={!completedCrop || uploadingField}
                className="flex items-center gap-2 px-5 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {uploadingField ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <CheckCircle size={16} />
                    Crop & Upload
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Field Input Component
function FieldInput({ 
  field, value, error, disabled, uploading, 
  onChange, onUpload, onRemoveImage, token 
}) {
  const fileInputRef = useRef(null);
  const audioRef = useRef(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  
  const baseInputClass = `w-full px-4 py-3 border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-purple-500 ${
    error ? 'border-red-300 bg-red-50' : 'border-gray-200'
  } ${disabled ? 'bg-gray-100 cursor-not-allowed' : 'bg-white'}`;
  
  // Password input (for system view_password field)
  if (field.type === 'password') {
    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </label>
        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            placeholder={field.placeholder}
            maxLength={field.max_length}
            className={`${baseInputClass} pr-12`}
            data-testid={`field-${field.field_key}`}
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            tabIndex={-1}
          >
            {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>
        {field.help_text && !error && (
          <p className="text-xs text-gray-400 mt-1">{field.help_text}</p>
        )}
        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    );
  }
  
  // Text input
  if (field.type === 'text') {
    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </label>
        <input
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={field.placeholder}
          maxLength={field.max_length}
          className={baseInputClass}
          data-testid={`field-${field.field_key}`}
        />
        {field.help_text && !error && (
          <p className="text-xs text-gray-400 mt-1">{field.help_text}</p>
        )}
        {field.max_length && (
          <p className="text-xs text-gray-400 mt-1 text-right">
            {(value || '').length} / {field.max_length}
          </p>
        )}
        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    );
  }
  
  // Textarea
  if (field.type === 'textarea') {
    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </label>
        <textarea
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={field.placeholder}
          maxLength={field.max_length}
          rows={4}
          className={`${baseInputClass} resize-none`}
          data-testid={`field-${field.field_key}`}
        />
        {field.help_text && !error && (
          <p className="text-xs text-gray-400 mt-1">{field.help_text}</p>
        )}
        {field.max_length && (
          <p className="text-xs text-gray-400 mt-1 text-right">
            {(value || '').length} / {field.max_length}
          </p>
        )}
        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    );
  }
  
  // Date input
  if (field.type === 'date') {
    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </label>
        <input
          type="date"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className={baseInputClass}
          data-testid={`field-${field.field_key}`}
        />
        {field.help_text && !error && (
          <p className="text-xs text-gray-400 mt-1">{field.help_text}</p>
        )}
        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    );
  }
  
  // Select dropdown
  if (field.type === 'select') {
    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </label>
        <select
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className={baseInputClass}
          data-testid={`field-${field.field_key}`}
        >
          <option value="">Select an option...</option>
          {(field.options || []).map(opt => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
        {field.help_text && !error && (
          <p className="text-xs text-gray-400 mt-1">{field.help_text}</p>
        )}
        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    );
  }
  
  // Image upload
  if (field.type === 'image') {
    const imageUrl = value?.url ? `${API_URL}${value.url}` : null;
    
    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </label>
        
        {!imageUrl && !disabled && (
          <div
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
              error ? 'border-red-300 bg-red-50' : 'border-gray-200 hover:border-purple-300 hover:bg-purple-50'
            }`}
          >
            {uploading ? (
              <Loader2 className="w-10 h-10 text-purple-600 mx-auto mb-2 animate-spin" />
            ) : (
              <Upload className="w-10 h-10 text-gray-400 mx-auto mb-2" />
            )}
            <p className="text-sm text-gray-600">
              {uploading ? 'Uploading...' : 'Click to upload image'}
            </p>
            <p className="text-xs text-gray-400 mt-1">
              JPG or PNG, max 5MB
            </p>
          </div>
        )}
        
        {imageUrl && (
          <div className="relative inline-block">
            <img
              src={imageUrl}
              alt="Preview"
              className="max-w-xs h-auto rounded-lg border border-gray-200"
            />
            {!disabled && (
              <button
                type="button"
                onClick={onRemoveImage}
                className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full hover:bg-red-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {value?.display_name && (
              <p className="text-xs text-gray-500 mt-1">{value.display_name}</p>
            )}
          </div>
        )}
        
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/jpg"
          onChange={(e) => onUpload(e.target.files?.[0])}
          className="hidden"
          disabled={disabled || uploading}
          data-testid={`field-${field.field_key}`}
        />
        
        {field.help_text && !error && (
          <p className="text-xs text-gray-400 mt-2">{field.help_text}</p>
        )}
        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    );
  }

  // Audio upload
  if (field.type === 'audio') {
    const audioUrl = value?.url ? `${API_URL}${value.url}` : null;

    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </label>

        {!audioUrl && !disabled && (
          <div
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
              error ? 'border-red-300 bg-red-50' : 'border-gray-200 hover:border-purple-300 hover:bg-purple-50'
            }`}
          >
            {uploading ? (
              <Loader2 className="w-10 h-10 text-purple-600 mx-auto mb-2 animate-spin" />
            ) : (
              <Upload className="w-10 h-10 text-gray-400 mx-auto mb-2" />
            )}
            <p className="text-sm text-gray-600">
              {uploading ? 'Uploading...' : 'Click to upload audio'}
            </p>
            <p className="text-xs text-gray-400 mt-1">
              MP3, M4A, or WAV, max 15MB
            </p>
          </div>
        )}

        {audioUrl && (
          <div className="rounded-lg border border-gray-200 p-4 bg-gray-50">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (!audioRef.current) return;
                  if (isPlaying) {
                    audioRef.current.pause();
                    setIsPlaying(false);
                  } else {
                    audioRef.current.play();
                    setIsPlaying(true);
                  }
                }}
                className="p-2 rounded-full bg-purple-100 text-purple-700 hover:bg-purple-200 transition-colors"
              >
                {isPlaying ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-700 truncate">
                  {value?.display_name || 'Voice note'}
                </p>
              </div>
              {!disabled && (
                <button
                  type="button"
                  onClick={onRemoveImage}
                  className="ml-auto p-1.5 bg-red-500 text-white rounded-full hover:bg-red-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <audio
              ref={audioRef}
              src={audioUrl}
              onEnded={() => setIsPlaying(false)}
              className="hidden"
            />
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
          onChange={(e) => onUpload(e.target.files?.[0])}
          className="hidden"
          disabled={disabled || uploading}
          data-testid={`field-${field.field_key}`}
        />

        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    );
  }
  
  // Unknown field type
  return (
    <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
      <p className="text-sm text-yellow-800">
        Unknown field type: {field.type}
      </p>
    </div>
  );
}

export default PersonalizationForm;
