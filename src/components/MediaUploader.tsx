import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  Crop,
  Eye,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Link2,
  Mic,
  Paperclip,
  Presentation,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiRequest, resolveApiUrl } from '../lib/apiClient';
import { formatDurationSec } from '../lib/formatters';
import { soundSystem } from '../lib/soundSystem';
import { AudioPlayer } from './AudioPlayer';
import {
  autoDetectProfileCropForFile,
  classifyFile,
  extractVideoThumbnail,
  formatBytes,
  processImageWithPreset,
  renderCropPreviewComparison,
  validateFileMagicBytes,
  type CropTransform,
  type ImageUsePreset,
  type MediaCategory,
  type ProfileVariantBlob,
} from '../lib/mediaProcessor';
import { parseVideoEmbedUrl } from '../lib/storageUtils';
import { useToast } from './ToastProvider';

export interface UploadedFileInfo {
  url: string;
  thumbnailUrl?: string;
  thumbUrl?: string;
  mediumUrl?: string;
  storagePath?: string;
  thumbnailStoragePath?: string;
  videoSource?: 'upload' | 'youtube' | 'vimeo';
  fileName: string;
  mimeType: string;
  fileSize: number;
  category: MediaCategory;
}

interface QueuedItem {
  id: string;
  file: File;
  category: MediaCategory;
  previewUrl: string;
  thumbnailUrl?: string;
  processedBlob?: Blob;
  processedThumbBlob?: Blob;
  profileThumb?: ProfileVariantBlob;
  profileMedium?: ProfileVariantBlob;
  faceDetected?: boolean;
  finalName: string;
  finalMime: string;
  progress: number;
  status: 'pending' | 'processing' | 'uploading' | 'done' | 'error' | 'cancelled';
  errorMsg?: string;
  result?: UploadedFileInfo;
  crop: CropTransform;
}

function FileCategoryIcon({ category }: { category: MediaCategory }) {
  switch (category) {
    case 'image':
      return <ImageIcon className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />;
    case 'video':
      return <FileVideo className="h-5 w-5 text-pink-600 dark:text-pink-400" />;
    case 'audio':
      return <FileAudio className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />;
    case 'pdf':
      return <FileText className="h-5 w-5 text-rose-600 dark:text-rose-400" />;
    case 'word':
      return <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />;
    case 'excel':
      return <FileSpreadsheet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />;
    case 'powerpoint':
      return <Presentation className="h-5 w-5 text-amber-600 dark:text-amber-400" />;
    case 'zip':
      return <FileArchive className="h-5 w-5 text-violet-600 dark:text-violet-400" />;
    case 'text':
      return <FileText className="h-5 w-5 text-teal-600 dark:text-teal-400" />;
    default:
      return <Paperclip className="h-5 w-5 text-slate-600 dark:text-slate-400" />;
  }
}

// ============================================================================
// EDITAR AQUÍ: CONFIGURACIÓN DEL CARGADOR MULTIMEDIA (Tamaños y formatos)
// ============================================================================
const MAX_UPLOAD_MB = 20;
const SUPPORTED_UPLOAD_HINT =
  'Imágenes (JPG, PNG, HEIC, WebP, SVG, AVIF, BMP), video (MP4, WebM, MOV, AVI, MKV), audio (MP3, WAV, OGG, OGA, OPUS, AAC, M4A, FLAC, WEBA, AIFF, AMR, 3GP), PDF, Office, TXT/MD, CSV y ZIP/RAR/7Z.';

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4',
  ];
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
}

export function MediaUploader({
  storageFolder,
  imagePreset = 'gallery',
  multiple = false,
  allowExternalVideo = false,
  label = 'Subir archivos, fotos o videos',
  helperText,
  onUploaded,
}: {
  storageFolder: string;
  imagePreset?: ImageUsePreset;
  multiple?: boolean;
  allowExternalVideo?: boolean;
  label?: string;
  helperText?: string;
  onUploaded: (files: UploadedFileInfo[]) => void;
}) {
  const { showToast } = useToast();
  const [queue, setQueue] = useState<QueuedItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [editingCropId, setEditingCropId] = useState<string | null>(null);
  const [cropDraft, setCropDraft] = useState<CropTransform>({
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    autoEnhance: false,
  });
  const [cropPreviewSrc, setCropPreviewSrc] = useState<string>('');
  const [cropCompareUrls, setCropCompareUrls] = useState<{
    originalUrl: string;
    enhancedUrl: string;
  } | null>(null);
  const [showBeforeOriginal, setShowBeforeOriginal] = useState(false);
  const [dragPanStart, setDragPanStart] = useState<{ x: number; y: number } | null>(null);
  const [externalVideoUrl, setExternalVideoUrl] = useState('');
  const [expandedVideoIds, setExpandedVideoIds] = useState<Record<string, boolean>>({});

  // Grabadora de audio integrada
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioStartMsRef = useRef<number>(0);

  // Modal de cámara en vivo (con fallback a input nativo si no hay permisos o WebRTC)
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>(
    imagePreset === 'profile' ? 'user' : 'environment'
  );
  const [cameraReady, setCameraReady] = useState(false);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const cancelledIdsRef = useRef<Set<string>>(new Set());

  const maxMbAllowed = MAX_UPLOAD_MB;

  const presetLabel =
    imagePreset === 'profile'
      ? 'Foto de perfil (1:1 · 96/256/512px WebP + auto-encuadre facial)'
      : imagePreset === 'cover'
      ? 'Portada / Banner (16:9 · 1600×900 WebP)'
      : imagePreset === 'logo'
      ? 'Logo con transparencia (WebP)'
      : 'Galería / Noticias (Máx. 1920px WebP + miniatura)';

  const addFiles = useCallback(
    async (incomingFiles: FileList | File[]) => {
      const list = Array.from(incomingFiles);
      if (!list.length) return;
      const selected = multiple ? list : [list[0]];

      const newItems: QueuedItem[] = [];
      for (const file of selected) {
        const magicCheck = await validateFileMagicBytes(file);
        if (!magicCheck.valid) {
          soundSystem.play('uploadError');
          showToast('Archivo bloqueado por seguridad', 'error', magicCheck.reason);
          continue;
        }

        const category = classifyFile(file);
        if (file.size > maxMbAllowed * 1024 * 1024 && category !== 'image') {
          soundSystem.play('uploadError');
          showToast(
            `${file.name} supera ${maxMbAllowed} MB`,
            'error',
            'Reduce el peso del archivo o usa un enlace de YouTube/Vimeo si es video largo.'
          );
          continue;
        }
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const initialPreview =
          category === 'image' || category === 'video' || category === 'audio'
            ? URL.createObjectURL(file)
            : '';

        newItems.push({
          id,
          file,
          category,
          previewUrl: initialPreview,
          finalName: file.name,
          finalMime: file.type || 'application/octet-stream',
          progress: 0,
          status: 'processing',
          crop: {
            zoom: 1,
            offsetX: 0,
            offsetY: imagePreset === 'profile' ? -0.2 : 0,
            autoEnhance: false,
          },
        });
      }

      if (!newItems.length) return;
      setQueue((prev) => (multiple ? [...prev, ...newItems] : newItems));

      for (const item of newItems) {
        try {
          if (item.category === 'image') {
            let initialCrop: CropTransform | undefined;
            if (imagePreset === 'profile') {
              const detected = await autoDetectProfileCropForFile(item.file);
              initialCrop = { ...detected.crop, autoEnhance: false };
            }
            const processed = await processImageWithPreset(item.file, imagePreset, initialCrop);
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      crop: initialCrop || q.crop,
                      faceDetected: processed.faceDetected,
                      processedBlob: processed.blob,
                      processedThumbBlob: processed.thumbnailBlob,
                      profileThumb: processed.profileThumb,
                      profileMedium: processed.profileMedium,
                      previewUrl: processed.previewUrl,
                      thumbnailUrl: processed.thumbnailPreviewUrl,
                      finalName: processed.fileName,
                      finalMime: processed.mimeType,
                      status: 'pending',
                    }
                  : q
              )
            );
          } else if (item.category === 'video') {
            const thumb = await extractVideoThumbnail(item.file);
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      processedBlob: item.file,
                      processedThumbBlob: thumb.thumbnailBlob,
                      thumbnailUrl: thumb.thumbnailPreviewUrl,
                      status: 'pending',
                    }
                  : q
              )
            );
          } else {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? { ...q, processedBlob: item.file, status: 'pending' }
                  : q
              )
            );
          }
        } catch (err) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: 'error',
                    errorMsg:
                      err instanceof Error
                        ? err.message
                        : 'No se pudo preparar el archivo.',
                  }
                : q
            )
          );
        }
      }
    },
    [imagePreset, maxMbAllowed, multiple, showToast]
  );

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (!files || files.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        // Only intercept paste inside inputs if actual image/file items exist
        const hasRealFile = Array.from(files).some((f) => f.size > 0);
        if (!hasRealFile) return;
      }
      addFiles(files);
      showToast('Archivo pegado desde el portapapeles', 'info');
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addFiles, showToast]);

  // Limpiar cámara y grabadora si se desmonta el componente
  useEffect(() => {
    return () => {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Contador en vivo mientras graba audio
  useEffect(() => {
    if (!recordingAudio) return;
    const timer = window.setInterval(() => {
      setRecordElapsedSec(Math.floor((Date.now() - audioStartMsRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [recordingAudio]);

  const stopCameraStream = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    setCameraReady(false);
  }, []);

  const openCameraCapture = useCallback(
    async (facing: 'user' | 'environment' = cameraFacingMode) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        cameraInputRef.current?.click();
        return;
      }
      stopCameraStream();
      setCameraFacingMode(facing);
      setCameraModalOpen(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          await cameraVideoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        setCameraModalOpen(false);
        stopCameraStream();
        cameraInputRef.current?.click();
      }
    },
    [cameraFacingMode, stopCameraStream]
  );

  const captureCameraSnapshot = async () => {
    const video = cameraVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
    );
    if (!blob) return;
    const file = new File([blob], `captura_camara_${Date.now()}.jpg`, { type: 'image/jpeg' });
    soundSystem.play('click');
    setCameraModalOpen(false);
    stopCameraStream();
    await addFiles([file]);
  };

  const toggleAudioRecording = async () => {
    if (recordingAudio) {
      if (audioRecorderRef.current && audioRecorderRef.current.state !== 'inactive') {
        audioRecorderRef.current.stop();
      }
      setRecordingAudio(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Grabación directa no disponible', 'error', 'Usa "Seleccionar archivo" para subir MP3, WAV, OGG, M4A u OPUS.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;
      const mime = pickSupportedAudioMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      audioRecorderRef.current = recorder;
      audioChunksRef.current = [];
      audioStartMsRef.current = Date.now();
      setRecordElapsedSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        audioStreamRef.current = null;
        const outMime = (recorder.mimeType || mime || 'audio/webm').split(';')[0];
        const ext = outMime.includes('mp4') ? 'm4a' : outMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: outMime });
        if (blob.size < 250) {
          showToast('Audio muy corto', 'info', 'Graba al menos un segundo de voz.');
          return;
        }
        const file = new File([blob], `audio_cmj_${Date.now()}.${ext}`, { type: outMime });
        soundSystem.play('click');
        void addFiles([file]);
      };

      recorder.start(200);
      setRecordingAudio(true);
    } catch {
      showToast('No se concedió acceso al micrófono', 'error');
    }
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
      reader.readAsDataURL(blob);
    });

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  const uploadBlobSmart = async (
    itemId: string,
    blob: Blob,
    fileName: string,
    mimeType: string,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ): Promise<{ url: string; storagePath: string }> => {
    const DIRECT_LIMIT = 2.4 * 1024 * 1024; // ~3.2 MB JSON Base64 (safe under Vercel 4.5 MB limit)
    if (blob.size <= DIRECT_LIMIT) {
      const base64Data = await blobToBase64(blob);
      if (cancelledIdsRef.current.has(itemId) || signal?.aborted) {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      onProgress?.(60);
      const res = await apiRequest<{ url: string; storagePath: string }>('/api/media/upload', {
        method: 'POST',
        body: {
          folder: storageFolder,
          fileName,
          mimeType,
          fileSize: blob.size,
          base64Data,
        },
        signal,
        skipRefresh: true,
      });
      onProgress?.(90);
      return res;
    }

    // Chunked upload for files > 2.4 MB (each 1.5 MB binary slice ≈ 2.0 MB JSON Base64)
    const CHUNK_SIZE = 1.5 * 1024 * 1024;
    const totalChunks = Math.ceil(blob.size / CHUNK_SIZE);
    onProgress?.(8);
    const initRes = await apiRequest<{ sessionId: string }>('/api/media/upload/init', {
      method: 'POST',
      body: {
        folder: storageFolder,
        fileName,
        mimeType,
        fileSize: blob.size,
        totalChunks,
      },
      signal,
      skipRefresh: true,
    });

    for (let idx = 0; idx < totalChunks; idx += 1) {
      if (cancelledIdsRef.current.has(itemId) || signal?.aborted) {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      const start = idx * CHUNK_SIZE;
      const end = Math.min(blob.size, start + CHUNK_SIZE);
      const chunkB64 = await blobToBase64(blob.slice(start, end));
      await apiRequest<{ ok: boolean }>('/api/media/upload/chunk', {
        method: 'POST',
        body: {
          sessionId: initRes.sessionId,
          chunkIndex: idx,
          base64Data: chunkB64,
        },
        signal,
        skipRefresh: true,
      });
      const pct = Math.min(88, Math.round(10 + ((idx + 1) / totalChunks) * 78));
      onProgress?.(pct);
    }

    if (cancelledIdsRef.current.has(itemId) || signal?.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }

    const doneRes = await apiRequest<{ url: string; storagePath: string }>(
      '/api/media/upload/complete',
      {
        method: 'POST',
        body: { sessionId: initRes.sessionId },
        signal,
        skipRefresh: true,
      }
    );
    onProgress?.(95);
    return doneRes;
  };

  const uploadSingleItem = async (item: QueuedItem): Promise<UploadedFileInfo | null> => {
    const blobToUpload = item.processedBlob || item.file;
    cancelledIdsRef.current.delete(item.id);
    const controller = new AbortController();
    abortControllersRef.current.set(item.id, controller);

    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id ? { ...q, status: 'uploading', progress: 5, errorMsg: undefined } : q
      )
    );

    try {
      const mainRes = await uploadBlobSmart(
        item.id,
        blobToUpload,
        item.finalName,
        item.finalMime,
        (pct) =>
          setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q))),
        controller.signal
      );

      let thumbUrl: string | undefined;
      let thumbStoragePath: string | undefined;
      if (item.processedThumbBlob) {
        const thumbB64 = await blobToBase64(item.processedThumbBlob);
        const thumbRes = await apiRequest<{ url: string; storagePath: string }>('/api/media/upload', {
          method: 'POST',
          body: {
            folder: storageFolder,
            fileName: `thumb_${item.finalName}.webp`,
            mimeType: 'image/webp',
            fileSize: item.processedThumbBlob.size,
            base64Data: thumbB64,
          },
          signal: controller.signal,
          skipRefresh: true,
        });
        thumbUrl = resolveApiUrl(thumbRes.url);
        thumbStoragePath = thumbRes.storagePath;
      }

      // Variantes de foto de perfil (96px y 256px)
      let profileThumbUrl: string | undefined;
      let profileMediumUrl: string | undefined;
      if (imagePreset === 'profile' && item.profileThumb && item.profileMedium) {
        setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, progress: 92 } : q)));
        const [b96, b256] = await Promise.all([
          blobToBase64(item.profileThumb.blob),
          blobToBase64(item.profileMedium.blob),
        ]);
        const [r96, r256] = await Promise.all([
          apiRequest<{ url: string }>('/api/media/upload', {
            method: 'POST',
            body: {
              folder: storageFolder,
              fileName: item.profileThumb.fileName,
              mimeType: item.profileThumb.mimeType,
              fileSize: item.profileThumb.blob.size,
              base64Data: b96,
            },
            signal: controller.signal,
            skipRefresh: true,
          }),
          apiRequest<{ url: string }>('/api/media/upload', {
            method: 'POST',
            body: {
              folder: storageFolder,
              fileName: item.profileMedium.fileName,
              mimeType: item.profileMedium.mimeType,
              fileSize: item.profileMedium.blob.size,
              base64Data: b256,
            },
            signal: controller.signal,
            skipRefresh: true,
          }),
        ]);
        profileThumbUrl = resolveApiUrl(r96.url);
        profileMediumUrl = resolveApiUrl(r256.url);
        thumbUrl = profileThumbUrl;
      }

      const info: UploadedFileInfo = {
        url: resolveApiUrl(mainRes.url),
        thumbnailUrl: thumbUrl,
        thumbUrl: profileThumbUrl,
        mediumUrl: profileMediumUrl,
        storagePath: mainRes.storagePath,
        thumbnailStoragePath: thumbStoragePath,
        videoSource: item.category === 'video' ? 'upload' : undefined,
        fileName: item.finalName,
        mimeType: item.finalMime,
        fileSize: blobToUpload.size,
        category: item.category,
      };
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: 'done', progress: 100, result: info } : q
        )
      );
      return info;
    } catch (error) {
      if (cancelledIdsRef.current.has(item.id) || (error instanceof DOMException && error.name === 'AbortError')) {
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'cancelled', progress: 0 } : q))
        );
        return null;
      }
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: 'error',
                errorMsg:
                  error instanceof Error ? error.message : 'No fue posible subir el archivo.',
              }
            : q
        )
      );
      return null;
    } finally {
      abortControllersRef.current.delete(item.id);
    }
  };

  const handleUploadAll = async () => {
    const ready = queue.filter(
      (q) => q.status === 'pending' || q.status === 'error' || q.status === 'cancelled'
    );
    if (!ready.length) return;
    const uploadedResults: UploadedFileInfo[] = [];
    for (const item of ready) {
      const res = await uploadSingleItem(item);
      if (res) uploadedResults.push(res);
    }
    if (uploadedResults.length > 0) {
      soundSystem.play('uploadSuccess');
      onUploaded(uploadedResults);
      showToast(
        uploadedResults.length === 1
          ? 'Archivo guardado correctamente'
          : `${uploadedResults.length} archivos guardados correctamente`,
        'success'
      );
    } else {
      soundSystem.play('uploadError');
    }
  };

  const handleAttachExternalVideo = () => {
    const parsed = parseVideoEmbedUrl(externalVideoUrl);
    if (!parsed) {
      showToast('Enlace no reconocido', 'error', 'Pega una URL válida de YouTube o Vimeo.');
      return;
    }
    onUploaded([
      {
        url: parsed.embedUrl,
        thumbnailUrl: parsed.thumbnailUrl,
        videoSource: parsed.source,
        fileName: `Video de ${parsed.source === 'youtube' ? 'YouTube' : 'Vimeo'}`,
        mimeType: 'video/embed',
        fileSize: 0,
        category: 'video',
      },
    ]);
    setExternalVideoUrl('');
    showToast('Enlace de video agregado', 'success');
  };

  const cancelUpload = (id: string) => {
    cancelledIdsRef.current.add(id);
    setQueue((prev) =>
      prev.map((q) => (q.id === id ? { ...q, status: 'cancelled', progress: 0 } : q))
    );
  };

  const openCropEditor = async (item: QueuedItem) => {
    setEditingCropId(item.id);
    setCropDraft(item.crop);
    setShowBeforeOriginal(false);
    setCropCompareUrls(null);
    setCropPreviewSrc(URL.createObjectURL(item.file));
    try {
      const comp = await renderCropPreviewComparison(item.file, imagePreset, item.crop);
      setCropCompareUrls(comp);
    } catch {
      // Optional comparison preview
    }
  };

  const refreshEnhanceComparison = async (nextCrop: CropTransform) => {
    if (!editingCropId) return;
    const target = queue.find((q) => q.id === editingCropId);
    if (!target) return;
    try {
      const comp = await renderCropPreviewComparison(target.file, imagePreset, nextCrop);
      setCropCompareUrls(comp);
    } catch {
      // ignore
    }
  };

  const handleAutoDetectInModal = async () => {
    if (!editingCropId) return;
    const target = queue.find((q) => q.id === editingCropId);
    if (!target) return;
    try {
      const res = await autoDetectProfileCropForFile(target.file);
      const next = { ...res.crop, autoEnhance: cropDraft.autoEnhance };
      setCropDraft(next);
      await refreshEnhanceComparison(next);
      showToast(
        res.faceDetected ? 'Rostro detectado y centrado' : 'Encuadre de retrato superior aplicado',
        'info'
      );
    } catch {
      showToast('No se pudo analizar la imagen', 'error');
    }
  };

  const applyCrop = async () => {
    if (!editingCropId) return;
    const target = queue.find((q) => q.id === editingCropId);
    if (!target) return;
    try {
      const processed = await processImageWithPreset(target.file, imagePreset, cropDraft);
      setQueue((prev) =>
        prev.map((q) =>
          q.id === target.id
            ? {
                ...q,
                crop: cropDraft,
                processedBlob: processed.blob,
                processedThumbBlob: processed.thumbnailBlob,
                profileThumb: processed.profileThumb,
                profileMedium: processed.profileMedium,
                previewUrl: processed.previewUrl,
                thumbnailUrl: processed.thumbnailPreviewUrl,
                finalName: processed.fileName,
                finalMime: processed.mimeType,
                status: 'pending',
              }
            : q
        )
      );
      setEditingCropId(null);
      showToast('Recorte aplicado y optimizado', 'success');
    } catch {
      showToast('No se pudo recortar la imagen', 'error');
    }
  };

  const pendingCount = queue.filter(
    (q) => q.status === 'pending' || q.status === 'error' || q.status === 'cancelled'
  ).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {presetLabel} · Máx {maxMbAllowed} MB
        </span>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-2xl border-2 border-dashed p-5 text-center transition-all ${
          dragActive
            ? 'border-cyan-500 bg-cyan-50/70 dark:bg-cyan-950/30 scale-[1.01]'
            : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 hover:border-blue-400 dark:hover:border-cyan-500'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={imagePreset === 'profile' ? 'image/*,.heic,.heif' : '*/*'}
          multiple={multiple}
          onChange={(e) => e.target.files && addFiles(e.target.files)}
          className="hidden"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*,video/*"
          capture={imagePreset === 'profile' ? 'user' : 'environment'}
          onChange={(e) => e.target.files && addFiles(e.target.files)}
          className="hidden"
        />

        <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-100 text-blue-600 dark:bg-blue-950/70 dark:text-cyan-400">
          <UploadCloud className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
          Arrastra archivos aquí, pega con <kbd className="px-1.5 py-0.5 text-xs rounded bg-slate-200 dark:bg-slate-800">Ctrl+V</kbd> o selecciona desde tu dispositivo
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {helperText || SUPPORTED_UPLOAD_HINT}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--cmj-accent-contrast)] transition-colors cursor-pointer whitespace-nowrap shadow-xs"
          >
            <Paperclip className="h-3.5 w-3.5" />
            Seleccionar archivo{multiple ? 's' : ''}
          </button>
          <button
            type="button"
            onClick={() => openCameraCapture(imagePreset === 'profile' ? 'user' : 'environment')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Camera className="h-3.5 w-3.5" />
            Usar cámara
          </button>
          {imagePreset !== 'profile' && (
            <button
              type="button"
              onClick={toggleAudioRecording}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                recordingAudio
                  ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm'
                  : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {recordingAudio ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Detener ({formatDurationSec(recordElapsedSec)})
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5 text-rose-500" />
                  Grabar audio
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {allowExternalVideo && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
            <Link2 className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
            O enlazar YouTube / Vimeo:
          </div>
          <input
            type="url"
            value={externalVideoUrl}
            onChange={(e) => setExternalVideoUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={handleAttachExternalVideo}
            className="rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            Usar enlace
          </button>
        </div>
      )}

      {/* Queue List */}
      <AnimatePresence>
        {queue.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-2.5"
          >
            {queue.map((item) => (
              <motion.div
                key={item.id}
                layout
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5"
              >
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    {item.category === 'image' && item.previewUrl ? (
                      <img src={item.previewUrl} alt={item.finalName} className="h-full w-full object-cover" />
                    ) : item.category === 'video' && item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt={item.finalName} className="h-full w-full object-cover" />
                    ) : (
                      <FileCategoryIcon category={item.category} />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {item.finalName}
                      </p>
                      <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                        {formatBytes(item.processedBlob?.size || item.file.size)}
                      </span>
                    </div>

                    {item.faceDetected && item.status === 'pending' && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                        Rostro centrado automáticamente (96 / 256 / 512 px)
                      </p>
                    )}

                    {item.status === 'processing' && (
                      <p className="text-[11px] text-cyan-600 dark:text-cyan-400 mt-1">
                        Optimizando, detectando encuadre y corrigiendo orientación...
                      </p>
                    )}

                    {item.status === 'uploading' && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full bg-gradient-to-r from-blue-600 to-cyan-500 transition-all duration-200"
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                        <span className="font-mono-num text-[11px] font-medium text-blue-600 dark:text-cyan-400">
                          {item.progress}%
                        </span>
                      </div>
                    )}

                    {item.status === 'done' && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3 w-3" /> Guardado correctamente
                      </p>
                    )}

                    {item.status === 'error' && (
                      <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 leading-snug">
                        {item.errorMsg}
                      </p>
                    )}

                    {item.status === 'cancelled' && (
                      <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                        Subida cancelada
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {item.category === 'video' && item.previewUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedVideoIds((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }))
                        }
                        title={expandedVideoIds[item.id] ? 'Ocultar vista previa' : 'Previsualizar video'}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 cursor-pointer"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    )}

                    {item.category === 'image' && item.status !== 'uploading' && item.status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => openCropEditor(item)}
                        title="Recortar, mejorar luz y ajustar zoom"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 cursor-pointer"
                      >
                        <Crop className="h-4 w-4" />
                      </button>
                    )}

                    {item.status === 'uploading' && (
                      <button
                        type="button"
                        onClick={() => cancelUpload(item.id)}
                        title="Cancelar subida"
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}

                    {(item.status === 'error' || item.status === 'cancelled') && (
                      <button
                        type="button"
                        onClick={() => uploadSingleItem(item).then((r) => r && onUploaded([r]))}
                        title="Reintentar"
                        className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                    )}

                    {item.status !== 'uploading' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
                          setQueue((prev) => prev.filter((q) => q.id !== item.id));
                        }}
                        title="Quitar de la cola"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {item.category === 'audio' && item.previewUrl && (
                  <AudioPlayer
                    src={item.previewUrl}
                    mimeType={item.finalMime}
                    title={item.finalName}
                  />
                )}

                {item.category === 'video' && item.previewUrl && expandedVideoIds[item.id] && (
                  <video
                    src={item.previewUrl}
                    controls
                    preload="metadata"
                    className="w-full max-h-56 rounded-xl bg-black"
                  />
                )}
              </motion.div>
            ))}

            {pendingCount > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleUploadAll}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
                >
                  <UploadCloud className="h-4 w-4" />
                  Subir {pendingCount === 1 ? 'archivo' : `${pendingCount} archivos`}
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Crop & Zoom & Auto-Enhance Modal */}
      <AnimatePresence>
        {editingCropId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-white">
                    Encuadre, zoom y mejora visual
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Arrastra para centrar el rostro y ajusta los controles.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCropId(null)}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div
                className={`relative mx-auto overflow-hidden rounded-2xl bg-slate-950 select-none cursor-grab active:cursor-grabbing ${
                  imagePreset === 'profile'
                    ? 'w-64 h-64 rounded-3xl ring-2 ring-emerald-500/70'
                    : imagePreset === 'cover'
                    ? 'w-full aspect-video'
                    : 'w-full aspect-[4/3]'
                }`}
                onPointerDown={(e) => setDragPanStart({ x: e.clientX, y: e.clientY })}
                onPointerMove={(e) => {
                  if (!dragPanStart) return;
                  const dx = (dragPanStart.x - e.clientX) / 140;
                  const dy = (dragPanStart.y - e.clientY) / 140;
                  setDragPanStart({ x: e.clientX, y: e.clientY });
                  setCropDraft((prev) => ({
                    ...prev,
                    offsetX: Math.max(-1, Math.min(1, prev.offsetX + dx)),
                    offsetY: Math.max(-1, Math.min(1, prev.offsetY + dy)),
                  }));
                }}
                onPointerUp={() => setDragPanStart(null)}
                onPointerLeave={() => setDragPanStart(null)}
              >
                {cropPreviewSrc && (
                  <img
                    src={
                      cropDraft.autoEnhance && cropCompareUrls && !showBeforeOriginal
                        ? cropCompareUrls.enhancedUrl
                        : cropPreviewSrc
                    }
                    alt="Vista de recorte"
                    draggable={false}
                    className="w-full h-full object-cover pointer-events-none"
                    style={
                      cropDraft.autoEnhance && cropCompareUrls && !showBeforeOriginal
                        ? undefined
                        : {
                            transform: `scale(${cropDraft.zoom}) translate(${-cropDraft.offsetX * 18}%, ${-cropDraft.offsetY * 18}%)`,
                          }
                    }
                  />
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <ZoomOut className="h-4 w-4 text-slate-400" />
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={cropDraft.zoom}
                    onChange={(e) => {
                      const next = { ...cropDraft, zoom: Number(e.target.value) };
                      setCropDraft(next);
                    }}
                    className="flex-1 accent-blue-600 cursor-pointer"
                  />
                  <ZoomIn className="h-4 w-4 text-slate-400" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(cropDraft.autoEnhance)}
                      onChange={(e) => {
                        const next = { ...cropDraft, autoEnhance: e.target.checked };
                        setCropDraft(next);
                        refreshEnhanceComparison(next);
                      }}
                      className="rounded border-slate-300 text-emerald-600 cursor-pointer"
                    />
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    Mejorar foto (luz, contraste y nitidez)
                  </label>

                  {cropDraft.autoEnhance && (
                    <button
                      type="button"
                      onPointerDown={() => setShowBeforeOriginal(true)}
                      onPointerUp={() => setShowBeforeOriginal(false)}
                      onPointerLeave={() => setShowBeforeOriginal(false)}
                      onClick={() => setShowBeforeOriginal((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <Eye className="h-3 w-3" />
                      {showBeforeOriginal ? 'Viendo: Antes' : 'Comparar: Antes/Después'}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {imagePreset === 'profile' ? (
                    <button
                      type="button"
                      onClick={handleAutoDetectInModal}
                      className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                    >
                      Auto-centrar rostro
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCropDraft({ zoom: 1, offsetX: 0, offsetY: 0, autoEnhance: false })}
                      className="rounded-xl px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Restablecer
                    </button>
                    <button
                      type="button"
                      onClick={applyCrop}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      Aplicar recorte
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Modal de cámara web en vivo */}
      <AnimatePresence>
        {cameraModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-[var(--cmj-accent)]" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Cámara en vivo CMJ
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCameraModalOpen(false);
                    stopCameraStream();
                  }}
                  aria-label="Cerrar cámara"
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative overflow-hidden rounded-2xl bg-slate-950 aspect-video flex items-center justify-center">
                <video
                  ref={cameraVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraFacingMode === 'user' ? '-scale-x-100' : ''}`}
                />
                {!cameraReady && (
                  <p className="absolute text-xs text-slate-300">Activando cámara...</p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    openCameraCapture(cameraFacingMode === 'user' ? 'environment' : 'user')
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Cambiar cámara
                </button>
                <button
                  type="button"
                  disabled={!cameraReady}
                  onClick={captureCameraSnapshot}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--cmj-accent-contrast)] disabled:opacity-50 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Capturar foto
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
