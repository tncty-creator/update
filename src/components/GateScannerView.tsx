import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertOctagon,
  BellRing,
  Camera,
  CameraOff,
  CheckCircle2,
  ImagePlus,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SwitchCamera,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { today } from '../lib/constants';
import {
  buildHostOverstayWhatsAppUrl,
  checkInVisitorPassCloud,
  checkOutVisitorPassCloud,
  computeEffectivePassStatus,
  fetchAllVisitorPasses,
  formatGateTime,
  formatVisitDuration,
  getPassOverstayInfo,
  lookupVisitorPassByCode,
  normalizeVisitorPassCode,
  playOverstayAlertChime,
  sendHostOverstayNotification,
} from '../lib/visitorPass';
import type { HostelState, VisitorPass } from '../types';
import { Button, EmptyState, StatusLabel, inputCls } from './ui';

interface GateScannerViewProps {
  state: HostelState;
  cloudLinked: boolean;
  actorId: string;
  actorName: string;
  initialCode?: string | null;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type LogTab = 'inside' | 'today' | 'history';

export const GateScannerView: React.FC<GateScannerViewProps> = ({
  state,
  cloudLinked,
  actorId,
  actorName,
  initialCode = null,
  updateState,
  notify,
}) => {
  const [passes, setPasses] = useState<VisitorPass[]>(state.visitorPasses || []);
  const [loading, setLoading] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [scannedPass, setScannedPass] = useState<VisitorPass | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [gateNote, setGateNote] = useState('');
  const [logTab, setLogTab] = useState<LogTab>('inside');
  const [searchQuery, setSearchQuery] = useState('');
  const [soundAlertEnabled, setSoundAlertEnabled] = useState(true);
  const [alertingHostId, setAlertingHostId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const curfewTime = state.cfg.visitorCurfewTime || '21:00';
  const maxDurationHours = state.cfg.visitorMaxDurationHours ?? 4;
  const isSecurityMode = Boolean(state.cfg.securityModeEnabled);

  // Periodic clock to recalculate visitor overstay minutes in real-time
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(new Date());
    }, 20000);
    return () => clearInterval(timer);
  }, []);

  // Camera scanning & permission state (remembered per device via localStorage)
  const CAMERA_APPROVED_KEY = 'tncty_gate_camera_approved';
  const CAMERA_DEVICE_KEY = 'tncty_gate_camera_device_id';
  const readStoredCameraApproved = () => {
    try {
      return localStorage.getItem(CAMERA_APPROVED_KEY) === '1';
    } catch {
      return false;
    }
  };
  const readStoredCameraDeviceId = () => {
    try {
      return localStorage.getItem(CAMERA_DEVICE_KEY) || '';
    } catch {
      return '';
    }
  };
  const saveCameraApproved = (approved: boolean) => {
    try {
      if (approved) localStorage.setItem(CAMERA_APPROVED_KEY, '1');
      else localStorage.removeItem(CAMERA_APPROVED_KEY);
    } catch {
      /* ignore storage errors */
    }
  };
  const saveCameraDeviceId = (deviceId: string) => {
    try {
      if (deviceId) localStorage.setItem(CAMERA_DEVICE_KEY, deviceId);
      else localStorage.removeItem(CAMERA_DEVICE_KEY);
    } catch {
      /* ignore storage errors */
    }
  };

  type CameraPermissionState = 'checking' | 'prompt' | 'granted' | 'denied' | 'unsupported';
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraRemembered, setCameraRemembered] = useState<boolean>(() => readStoredCameraApproved());
  const [cameraPermission, setCameraPermission] = useState<CameraPermissionState>('checking');
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [showDeniedHelp, setShowDeniedHelp] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() => readStoredCameraDeviceId());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const lastScannedRef = useRef<string>('');
  const [photoBusy, setPhotoBusy] = useState(false);

  const checkCameraPermission = useCallback(async (): Promise<CameraPermissionState> => {
    const isSecure =
      window.isSecureContext ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1';
    if (!isSecure || !navigator.mediaDevices?.getUserMedia) {
      setCameraPermission('unsupported');
      return 'unsupported';
    }
    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        const mapped: CameraPermissionState =
          status.state === 'granted'
            ? 'granted'
            : status.state === 'denied'
              ? 'denied'
              : 'prompt';
        if (mapped === 'granted') {
          saveCameraApproved(true);
          setCameraRemembered(true);
        } else if (mapped === 'denied') {
          saveCameraApproved(false);
          setCameraRemembered(false);
        }
        setCameraPermission(mapped);
        return mapped;
      } catch {
        const fallback: CameraPermissionState = readStoredCameraApproved() ? 'granted' : 'prompt';
        setCameraPermission(fallback);
        return fallback;
      }
    }
    const fallback: CameraPermissionState = readStoredCameraApproved() ? 'granted' : 'prompt';
    setCameraPermission((prev) => (prev === 'denied' ? prev : fallback));
    return fallback;
  }, []);

  const refreshVideoDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      setVideoDevices(cams);
    } catch {
      /* ignore device enumeration errors */
    }
  }, []);

  useEffect(() => {
    let statusRef: PermissionStatus | null = null;
    let active = true;
    const isSecure =
      window.isSecureContext ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1';
    if (!isSecure || !navigator.mediaDevices?.getUserMedia) {
      setCameraPermission('unsupported');
      return;
    }
    const init = async () => {
      if (navigator.permissions?.query) {
        try {
          const status = await navigator.permissions.query({
            name: 'camera' as PermissionName,
          });
          if (!active) return;
          statusRef = status;
          const sync = () => {
            if (!active) return;
            const next: CameraPermissionState =
              status.state === 'granted'
                ? 'granted'
                : status.state === 'denied'
                  ? 'denied'
                  : 'prompt';
            setCameraPermission(next);
            if (next === 'granted') {
              saveCameraApproved(true);
              setCameraRemembered(true);
              setCameraError('');
              setShowDeniedHelp(false);
              void refreshVideoDevices();
            } else if (next === 'denied') {
              saveCameraApproved(false);
              setCameraRemembered(false);
            }
          };
          sync();
          status.onchange = sync;
          return;
        } catch {
          /* Permissions API doesn't support 'camera' on this browser (e.g. Safari) */
        }
      }
      if (active) {
        setCameraPermission(readStoredCameraApproved() ? 'granted' : 'prompt');
      }
    };
    void init();
    return () => {
      active = false;
      if (statusRef) statusRef.onchange = null;
    };
  }, [refreshVideoDevices]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const loadPasses = useCallback(async () => {
    if (!cloudLinked) {
      setPasses(state.visitorPasses || []);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchAllVisitorPasses();
      setPasses(list);
      updateState((d) => {
        d.visitorPasses = list;
      });
    } finally {
      setLoading(false);
    }
  }, [cloudLinked, state.visitorPasses, updateState]);

  useEffect(() => {
    void loadPasses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudLinked]);

  const verifyCode = useCallback(
    async (raw: string) => {
      const code = normalizeVisitorPassCode(raw);
      if (!code) {
        notify('Enter a valid pass code (e.g. VP-7K4M92).', 'error');
        return;
      }
      setLookupBusy(true);
      setNotFoundCode(null);
      setGateNote('');
      try {
        let found: VisitorPass | null = null;
        if (cloudLinked) {
          found = await lookupVisitorPassByCode(code);
        }
        if (!found) {
          found =
            (passes || []).find((p) => p.code.toUpperCase() === code) ||
            (state.visitorPasses || []).find((p) => p.code.toUpperCase() === code) ||
            null;
        }
        if (!found) {
          setScannedPass(null);
          setNotFoundCode(code);
          return;
        }
        setScannedPass(found);
        setGateNote(found.gateNote || '');
        setManualCode(found.code);
      } finally {
        setLookupBusy(false);
      }
    },
    [cloudLinked, passes, state.visitorPasses, notify]
  );

  // Auto-check initialCode when arriving from a scanned phone camera URL (?gatepass=VP-...)
  useEffect(() => {
    if (initialCode) {
      void verifyCode(initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const handleScanPhoto = async (file: File) => {
    setPhotoBusy(true);
    setCameraError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read image file.'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode image file.'));
        el.src = dataUrl;
      });
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Image processing is unavailable on this browser.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let rawValue = '';
      if ('BarcodeDetector' in window) {
        try {
          const detector = new (window as unknown as {
            BarcodeDetector: new (opts: { formats: string[] }) => {
              detect: (source: HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>>;
            };
          }).BarcodeDetector({ formats: ['qr_code'] });
          const hits = await detector.detect(canvas);
          rawValue = hits[0]?.rawValue || '';
        } catch {
          rawValue = '';
        }
      }
      if (!rawValue) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height);
        rawValue = decoded?.data || '';
      }
      if (!rawValue) {
        setCameraError('No QR code found in that photo. Try a clearer close-up or type the pass code below.');
        return;
      }
      const code = normalizeVisitorPassCode(rawValue);
      if (!code) {
        setCameraError('That QR code is not a valid hostel visitor pass.');
        return;
      }
      await verifyCode(code);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Could not scan photo. Please try again or type the pass code below.'
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  useEffect(() => {
    if (!cameraOpen || !streamRef.current) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    video.srcObject = streamRef.current;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    void video.play().catch(() => {
      /* autoplay fallback handled by muted + playsInline */
    });

    let detector: {
      detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
    } | null = null;
    if ('BarcodeDetector' in window) {
      try {
        detector = new (window as unknown as {
          BarcodeDetector: new (opts: { formats: string[] }) => {
            detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }

    const tick = async () => {
      if (cancelled || !streamRef.current || !videoRef.current) return;
      const vid = videoRef.current;
      if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
        try {
          let rawValue = '';
          if (detector) {
            try {
              const hits = await detector.detect(vid);
              rawValue = hits[0]?.rawValue || '';
            } catch {
              detector = null;
            }
          }
          if (!rawValue && canvasRef.current) {
            const canvas = canvasRef.current;
            canvas.width = vid.videoWidth;
            canvas.height = vid.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              rawValue = decoded?.data || '';
            }
          }
          if (rawValue && rawValue !== lastScannedRef.current) {
            const code = normalizeVisitorPassCode(rawValue);
            if (code) {
              lastScannedRef.current = rawValue;
              stopCamera();
              await verifyCode(code);
              return;
            }
          }
        } catch {
          /* ignore single frame decode errors */
        }
      }
      if (!cancelled) {
        rafRef.current = requestAnimationFrame(() => void tick());
      }
    };
    rafRef.current = requestAnimationFrame(() => void tick());

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraOpen, stopCamera, verifyCode]);

  const startCamera = async (overrideDeviceId?: string) => {
    setCameraError('');
    setShowPermissionModal(false);
    const isSecure =
      window.isSecureContext ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1';
    if (!isSecure) {
      setCameraPermission('unsupported');
      setCameraError(
        'Live camera requires a secure (HTTPS) connection. Open the app over HTTPS, use Scan Photo, or type the pass code below.'
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraPermission('unsupported');
      setCameraError(
        'Live camera access is not available in this browser view. Use Scan Photo or type the pass code below.'
      );
      return;
    }
    setCameraBusy(true);
    // Stop any previous stream cleanly before switching cameras
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    try {
      const chosenId = overrideDeviceId ?? selectedDeviceId;
      const preferredConstraints: MediaStreamConstraints = chosenId
        ? { video: { deviceId: { exact: chosenId } }, audio: false }
        : { video: { facingMode: { ideal: 'environment' } }, audio: false };

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(preferredConstraints);
      } catch (constraintErr) {
        const name = constraintErr instanceof DOMException ? constraintErr.name : '';
        if (
          name === 'OverconstrainedError' ||
          name === 'NotFoundError' ||
          name === 'ConstraintNotSatisfiedError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw constraintErr;
        }
      }
      streamRef.current = stream;
      lastScannedRef.current = '';
      saveCameraApproved(true);
      setCameraRemembered(true);
      setCameraPermission('granted');
      setShowDeniedHelp(false);
      const activeTrack = stream.getVideoTracks()[0];
      const activeId = activeTrack?.getSettings?.().deviceId;
      if (activeId) {
        setSelectedDeviceId(activeId);
        saveCameraDeviceId(activeId);
      }
      setCameraOpen(true);
      void refreshVideoDevices();
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        saveCameraApproved(false);
        setCameraRemembered(false);
        setCameraPermission('denied');
        setShowDeniedHelp(true);
        setCameraError(
          'Camera permission was denied. Follow the steps below to allow access, or use Scan Photo / manual pass code entry.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraError(
          'No camera was detected on this device. Use Scan Photo or type the pass code below.'
        );
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setCameraError(
          'The camera is currently in use by another app or tab. Close it and try again, or use Scan Photo / manual code entry.'
        );
      } else if (name === 'SecurityError') {
        saveCameraApproved(false);
        setCameraRemembered(false);
        setCameraPermission('denied');
        setShowDeniedHelp(true);
        setCameraError(
          'Camera access is blocked by browser frame permissions. Open the app directly in a new tab, use Scan Photo, or type the pass code below.'
        );
      } else {
        setCameraError(
          'Could not open camera. Please check camera permission, use Scan Photo, or type the pass code below.'
        );
      }
      stopCamera();
    } finally {
      setCameraBusy(false);
    }
  };

  const handleScanButtonClick = () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    if (cameraPermission === 'granted' || cameraRemembered) {
      void startCamera();
      return;
    }
    if (cameraPermission === 'denied') {
      setShowDeniedHelp(true);
      return;
    }
    if (cameraPermission === 'unsupported') {
      setCameraError(
        'Live camera access is unavailable in this browser view. Use Scan Photo or type the pass code below.'
      );
      return;
    }
    // Prompt user cleanly in-app once before triggering the native browser camera popup
    setShowPermissionModal(true);
  };

  const handleSwitchCamera = () => {
    if (videoDevices.length < 2) return;
    const idx = videoDevices.findIndex((d) => d.deviceId === selectedDeviceId);
    const next = videoDevices[(idx + 1) % videoDevices.length];
    if (next?.deviceId) {
      setSelectedDeviceId(next.deviceId);
      saveCameraDeviceId(next.deviceId);
      void startCamera(next.deviceId);
    }
  };

  const handleResetRememberedCamera = () => {
    stopCamera();
    saveCameraApproved(false);
    saveCameraDeviceId('');
    setCameraRemembered(false);
    setSelectedDeviceId('');
    setCameraPermission('prompt');
    notify('Saved camera preference cleared. You will be asked again next time you scan.', 'info');
  };

  const handleRecheckPermission = async () => {
    const next = await checkCameraPermission();
    if (next === 'granted') {
      setCameraError('');
      setShowDeniedHelp(false);
      notify('Camera permission is now enabled. You can scan QR passes.', 'success');
    } else if (next === 'denied') {
      notify('Camera is still blocked in browser settings.', 'error');
    } else {
      setShowDeniedHelp(false);
      setShowPermissionModal(true);
    }
  };

  const applyLocalPassUpdate = (updated: VisitorPass) => {
    setScannedPass(updated);
    setPasses((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
    updateState((d) => {
      if (!Array.isArray(d.visitorPasses)) d.visitorPasses = [];
      d.visitorPasses = [updated, ...d.visitorPasses.filter((p) => p.id !== updated.id)];
      const rel = updated.visitorRelationship ? ` (${updated.visitorRelationship})` : '';
      const hostMeta = `${updated.hostName}${updated.hostCode ? ` ${updated.hostCode}` : ''}${
        updated.hostRoom ? ` / Room ${updated.hostRoom}` : ''
      }`;
      const durationPart =
        updated.status === 'Used' && updated.checkInAt && updated.checkOutAt
          ? ` · Duration: ${formatVisitDuration(updated.checkInAt, updated.checkOutAt)}`
          : '';
      d.log.push({
        t: updated.status === 'Checked In' ? updated.checkInAt || new Date().toISOString() : updated.checkOutAt || new Date().toISOString(),
        m: `Gate ${updated.status === 'Checked In' ? 'CHECK-IN' : 'CHECK-OUT'}: ${updated.visitorName}${rel} [${updated.visitorCategory}] · Pass ${updated.code} · Responsible resident: ${hostMeta}${durationPart}`,
        actor: actorName,
        cat: 'Security',
      });
    });
  };

  const handleCheckIn = async (pass: VisitorPass) => {
    if (computeEffectivePassStatus(pass) !== 'Active') {
      notify('This pass is no longer valid for entry.', 'error');
      return;
    }
    setActionBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const updated = cloudLinked
        ? await checkInVisitorPassCloud({
            pass,
            actorId,
            actorName,
            gateNote,
          })
        : {
            ...pass,
            status: 'Checked In' as const,
            checkInAt: nowIso,
            checkInByStaffId: actorId,
            checkInByName: actorName,
            ...(gateNote.trim() ? { gateNote: gateNote.trim().slice(0, 400) } : {}),
            updatedAt: nowIso,
          };
      applyLocalPassUpdate(updated);
      notify(`Checked in ${updated.visitorName}. Pass is now active inside hostel.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not check visitor in.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCheckOut = async (pass: VisitorPass) => {
    if (pass.status !== 'Checked In') {
      notify('This visitor is not currently checked in.', 'error');
      return;
    }
    setActionBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const updated = cloudLinked
        ? await checkOutVisitorPassCloud({
            pass,
            actorId,
            actorName,
            gateNote,
          })
        : {
            ...pass,
            status: 'Used' as const,
            checkOutAt: nowIso,
            checkOutByStaffId: actorId,
            checkOutByName: actorName,
            ...(gateNote.trim() ? { gateNote: gateNote.trim().slice(0, 400) } : {}),
            updatedAt: nowIso,
          };
      applyLocalPassUpdate(updated);
      notify(`Checked out ${updated.visitorName}. One-off pass is now closed.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not check visitor out.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const todayStr = today();
  const filteredPasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...passes]
      .filter((p) => {
        if (!q) return true;
        return (
          p.code.toLowerCase().includes(q) ||
          p.visitorName.toLowerCase().includes(q) ||
          (p.visitorRelationship || '').toLowerCase().includes(q) ||
          p.hostName.toLowerCase().includes(q) ||
          (p.hostCode || '').toLowerCase().includes(q) ||
          (p.hostRoom || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  }, [passes, searchQuery]);

  const insideList = filteredPasses.filter((p) => p.status === 'Checked In');
  const overstayedInsideList = useMemo(() => {
    return insideList.filter(
      (p) => getPassOverstayInfo(p, curfewTime, maxDurationHours, nowTick).isOverstayed
    );
  }, [insideList, curfewTime, maxDurationHours, nowTick]);

  // Sound chime whenever new overstays are detected if sound alert enabled
  const prevOverstayCountRef = useRef(0);
  useEffect(() => {
    if (
      soundAlertEnabled &&
      overstayedInsideList.length > 0 &&
      overstayedInsideList.length > prevOverstayCountRef.current
    ) {
      playOverstayAlertChime();
    }
    prevOverstayCountRef.current = overstayedInsideList.length;
  }, [overstayedInsideList.length, soundAlertEnabled]);

  const handleAlertHost = async (pass: VisitorPass) => {
    setAlertingHostId(pass.id);
    try {
      await sendHostOverstayNotification({
        pass,
        curfewTime,
        state,
        updateState,
        actorName,
        cloudLinked,
      });
      notify(`Curfew overstay alert sent to resident ${pass.hostName}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not send alert to resident.', 'error');
    } finally {
      setAlertingHostId(null);
    }
  };

  const handleBroadcastOverstayAlerts = async () => {
    if (overstayedInsideList.length === 0) return;
    setActionBusy(true);
    let count = 0;
    try {
      for (const pass of overstayedInsideList) {
        await sendHostOverstayNotification({
          pass,
          curfewTime,
          state,
          updateState,
          actorName,
          cloudLinked,
        });
        count++;
      }
      notify(`Dispatched curfew overstay alerts to ${count} responsible resident(s).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error sending broadcast alerts.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const todayList = filteredPasses.filter((p) => p.validDate === todayStr && p.status === 'Active');
  const historyList = filteredPasses.filter((p) => {
    const eff = computeEffectivePassStatus(p);
    return eff === 'Used' || eff === 'Revoked' || eff === 'Expired';
  });

  const shownList =
    logTab === 'inside' ? insideList : logTab === 'today' ? todayList : historyList;

  const effectiveScanned = scannedPass ? computeEffectivePassStatus(scannedPass) : null;
  const scannedOverstay =
    scannedPass && scannedPass.status === 'Checked In'
      ? getPassOverstayInfo(scannedPass, curfewTime, maxDurationHours, nowTick)
      : null;

  return (
    <div className="space-y-6">
      {/* Security Mode Indicator Banner */}
      {isSecurityMode && (
        <section className="rounded-2xl border-2 border-red-500 bg-red-950 text-red-100 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-red-600 text-white shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-400 animate-ping inline-block" />
                SECURITY MODE: HIGH ALERT ACTIVE
              </div>
              <p className="text-xs text-red-200 mt-0.5">
                Enhanced entrance verification active. Physical national photo ID must be inspected at gate. Closing curfew strictly {curfewTime}.
              </p>
            </div>
          </div>
          <div className="text-xs text-red-300 font-mono">
            Closing Curfew: {curfewTime} · Max Visit: {maxDurationHours}h
          </div>
        </section>
      )}

      {/* Flashing Overstay Curfew Alert Banner */}
      {overstayedInsideList.length > 0 && (
        <section className="rounded-2xl border-2 border-red-500 bg-red-600 text-white p-5 shadow-2xl animate-pulse flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 bg-white/20 rounded-2xl shrink-0">
              <AlertOctagon className="w-8 h-8 text-white" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider bg-white text-red-700 px-2.5 py-0.5 rounded-full shadow-sm">
                  CRITICAL OVERSTAY DETECTED
                </span>
                <span className="text-sm font-bold">
                  {overstayedInsideList.length} Visitor{overstayedInsideList.length > 1 ? 's' : ''} Past Curfew ({curfewTime})
                </span>
              </div>
              <p className="text-xs text-red-100 leading-relaxed max-w-2xl">
                {overstayedInsideList.length === 1
                  ? `Visitor ${overstayedInsideList[0].visitorName} has remained inside past curfew/closing time.`
                  : `${overstayedInsideList.length} visitors are currently inside past closing curfew (${curfewTime}) or the ${maxDurationHours}h limit.`}{' '}
                Escort out immediately and notify the responsible resident(s).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-stretch md:self-auto justify-end shrink-0">
            <button
              type="button"
              onClick={() => setSoundAlertEnabled((v) => !v)}
              className="px-3 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Toggle audio alert chime"
            >
              {soundAlertEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {soundAlertEnabled ? 'Alarm Sound ON' : 'Alarm Muted'}
            </button>
            <Button
              variant="secondary"
              size="sm"
              disabled={actionBusy}
              onClick={() => void handleBroadcastOverstayAlerts()}
              className="bg-white text-red-700 hover:bg-red-50 font-bold border-0 cursor-pointer shadow"
            >
              <BellRing className="w-4 h-4" />
              Alert All Hosts ({overstayedInsideList.length})
            </Button>
          </div>
        </section>
      )}

      {/* Scanner & Manual Code Lookup */}
      <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--ui-heading)] flex items-center gap-2">
              Gate QR Checkpoint
              <span className="text-xs font-normal text-[var(--ui-muted)]">
                (Curfew: {curfewTime} · Limit: {maxDurationHours}h)
              </span>
            </h3>
            <p className="text-xs text-[var(--ui-muted)] mt-0.5">
              Scan the visitor’s one-off QR pass or type the 6-character code. Each pass permits 1 entry and 1 exit only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {cloudLinked && (
              <Button variant="secondary" size="sm" onClick={() => void loadPasses()} disabled={loading}>
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            )}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleScanPhoto(file);
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={photoBusy}
              onClick={() => photoInputRef.current?.click()}
            >
              <ImagePlus className="w-4 h-4" />
              {photoBusy ? 'Reading...' : 'Scan photo'}
            </Button>
            <Button
              variant={cameraOpen ? 'secondary' : 'primary'}
              size="sm"
              disabled={cameraBusy}
              onClick={handleScanButtonClick}
            >
              {cameraOpen ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
              {cameraBusy ? 'Opening...' : cameraOpen ? 'Close camera' : 'Scan QR'}
            </Button>
          </div>
        </div>

        {/* Dedicated Gate Camera Permission Status Strip */}
        <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                cameraPermission === 'granted' ||
                (cameraRemembered && cameraPermission !== 'denied' && cameraPermission !== 'unsupported')
                  ? 'bg-[#287B58]'
                  : cameraPermission === 'denied'
                    ? 'bg-[#B84B46]'
                    : cameraPermission === 'unsupported'
                      ? 'bg-[var(--ui-muted)]'
                      : 'bg-[#B47D27]'
              }`}
            />
            <span className="font-semibold text-[var(--ui-heading)]">
              {cameraPermission === 'granted' || (cameraRemembered && cameraPermission !== 'denied' && cameraPermission !== 'unsupported')
                ? 'Camera ready (remembered on this device)'
                : cameraPermission === 'denied'
                  ? 'Camera permission blocked'
                  : cameraPermission === 'unsupported'
                    ? 'Live camera unavailable in this view'
                    : cameraPermission === 'checking'
                      ? 'Checking camera availability...'
                      : 'Camera permission not enabled yet'}
            </span>
            <span className="hidden sm:inline text-[var(--ui-muted)]">
              · Only used here on the Gate Scanner; stays on your device.
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {(cameraPermission === 'granted' || cameraRemembered) && videoDevices.length > 1 && cameraOpen && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="font-semibold text-[var(--ui-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <SwitchCamera className="w-3.5 h-3.5" />
                Switch camera
              </button>
            )}
            {(cameraPermission === 'granted' || cameraRemembered) &&
              cameraPermission !== 'denied' &&
              cameraPermission !== 'unsupported' &&
              !cameraOpen && (
                <button
                  type="button"
                  onClick={handleResetRememberedCamera}
                  className="font-medium text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            {!cameraRemembered && (cameraPermission === 'prompt' || cameraPermission === 'checking') && !cameraOpen && (
              <button
                type="button"
                onClick={() => setShowPermissionModal(true)}
                className="font-semibold text-[var(--ui-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Set up camera
              </button>
            )}
            {cameraPermission === 'denied' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowDeniedHelp((v) => !v)}
                  className="font-semibold text-[#B84B46] dark:text-[#F4A5A1] hover:underline cursor-pointer"
                >
                  {showDeniedHelp ? 'Hide steps' : 'How to allow'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleRecheckPermission()}
                  className="font-semibold text-[var(--ui-heading)] hover:underline cursor-pointer"
                >
                  Recheck
                </button>
              </>
            )}
          </div>
        </div>

        {/* Guided Help When Camera Permission Is Blocked */}
        {showDeniedHelp && cameraPermission === 'denied' && (
          <div className="rounded-xl border border-[#B84B46]/35 bg-[#FAE9E8]/70 dark:bg-[#3B1E1D]/70 p-4 space-y-2.5 text-xs text-[#7F2520] dark:text-[#F8C2BF]">
            <div className="font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              How to allow camera access for the Gate Scanner
            </div>
            <ul className="list-disc pl-5 space-y-1 leading-relaxed">
              <li>
                <span className="font-semibold">Computer (Chrome / Edge):</span> Click the lock or site-settings icon on the left side of the address bar, set <span className="font-semibold">Camera</span> to <span className="font-semibold">Allow</span>, then reload this page.
              </li>
              <li>
                <span className="font-semibold">Android / iPhone:</span> Open your browser’s <span className="font-semibold">Site settings</span> (or <span className="font-semibold">Settings → Safari → Camera</span>) and allow camera access for this site.
              </li>
              <li>
                <span className="font-semibold">In an embedded preview:</span> Open the app in its own browser tab if the frame blocks live camera access.
              </li>
            </ul>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => void handleRecheckPermission()}>
                Recheck permission
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => photoInputRef.current?.click()}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Scan photo instead
              </Button>
            </div>
          </div>
        )}

        {cameraError && (
          <div className="rounded-xl bg-[#FAE9E8] dark:bg-[#3B1E1D] border border-[#B84B46]/30 text-[#8B2E29] dark:text-[#F4A5A1] text-xs px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="flex-1 min-w-[200px]">{cameraError}</span>
            <div className="flex items-center gap-3 shrink-0">
              {cameraPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer"
                >
                  Retry camera
                </button>
              )}
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer"
              >
                Scan photo
              </button>
            </div>
          </div>
        )}

        {cameraOpen && (
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] max-h-80 w-full mx-auto">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-48 h-48 rounded-2xl border-2 border-[#EBD08F] shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
            </div>
            {videoDevices.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="absolute top-3 right-3 px-2.5 py-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
              >
                <SwitchCamera className="w-3.5 h-3.5" />
                Flip
              </button>
            )}
            <div className="absolute bottom-3 inset-x-0 text-center text-xs font-medium text-white">
              Point camera at the visitor’s QR code
            </div>
          </div>
        )}

        {/* Dedicated Pre-Permission Setup Modal */}
        {showPermissionModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gate-camera-perm-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] shadow-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] flex items-center justify-center text-[var(--ui-primary)] shrink-0">
                    <Camera className="w-5 h-5" />
                  </div>
                  <div>
                    <h4
                      id="gate-camera-perm-title"
                      className="font-display text-base font-semibold text-[var(--ui-heading)]"
                    >
                      Allow camera for Gate Scanner
                    </h4>
                    <p className="text-xs text-[var(--ui-muted)]">
                      Requested only when you scan visitor passes
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPermissionModal(false)}
                  aria-label="Close camera setup"
                  className="p-1 text-[var(--ui-muted)] hover:text-[var(--ui-heading)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3.5 space-y-2 text-xs text-[var(--ui-ink)] leading-relaxed">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#287B58] shrink-0 mt-0.5" />
                  <span>
                    <span className="font-semibold text-[var(--ui-heading)]">Private &amp; on-device:</span>{' '}
                    Live video is only used to read the QR pass code right now. No photos or videos are recorded or uploaded.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Lock className="w-4 h-4 text-[var(--ui-muted)] shrink-0 mt-0.5" />
                  <span>
                    <span className="font-semibold text-[var(--ui-heading)]">Gate staff only:</span>{' '}
                    Camera access is never requested on the resident portal or other sections of the app.
                  </span>
                </div>
              </div>

              <p className="text-xs text-[var(--ui-muted)]">
                After tapping <span className="font-semibold text-[var(--ui-heading)]">Allow &amp; Start Scanner</span>, your browser will show its permission prompt — choose <span className="font-semibold text-[var(--ui-heading)]">Allow</span>.
              </p>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  className="flex-1 justify-center"
                  disabled={cameraBusy}
                  onClick={() => void startCamera()}
                >
                  <Camera className="w-4 h-4" />
                  Allow &amp; Start Scanner
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="justify-center"
                  onClick={() => {
                    setShowPermissionModal(false);
                    photoInputRef.current?.click();
                  }}
                >
                  <ImagePlus className="w-4 h-4" />
                  Scan photo
                </Button>
              </div>
              <button
                type="button"
                onClick={() => setShowPermissionModal(false)}
                className="w-full text-center text-xs text-[var(--ui-muted)] hover:text-[var(--ui-heading)] py-1 cursor-pointer"
              >
                Not now — I’ll type the pass code manually
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verifyCode(manualCode);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--ui-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="Enter code (e.g. VP-7K4M92)"
              aria-label="Visitor pass code"
              className={`${inputCls} pl-10 font-mono tracking-wider uppercase`}
            />
          </div>
          <Button variant="primary" type="submit" disabled={lookupBusy}>
            {lookupBusy ? 'Checking...' : 'Verify pass'}
          </Button>
        </form>
      </section>

      {/* Not Found State */}
      {notFoundCode && (
        <section className="rounded-2xl border border-[#B84B46]/50 bg-[#FAE9E8] dark:bg-[#3B1E1D] p-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 text-[#B84B46] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-display text-base font-bold text-[#7F2520] dark:text-[#F8C2BF]">
                ACCESS DENIED — Pass not found
              </div>
              <p className="text-xs text-[#7F2520]/90 dark:text-[#F8C2BF]/90">
                No pass matched code <span className="font-mono font-semibold">{notFoundCode}</span>. Do not admit without contacting the resident or administrator.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNotFoundCode(null)}
            aria-label="Clear result"
            className="p-1 text-[#7F2520] dark:text-[#F8C2BF] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* High-Contrast Gate Decision Card */}
      {scannedPass && effectiveScanned && (
        <section
          className={`rounded-2xl border p-6 space-y-5 ${
            scannedOverstay?.isOverstayed
              ? 'border-red-500 bg-red-50/90 dark:bg-red-950/60 ring-2 ring-red-500'
              : effectiveScanned === 'Active'
                ? 'border-[#287B58]/50 bg-[#EAF5F0] dark:bg-[#132E24]'
                : effectiveScanned === 'Checked In'
                  ? 'border-[#B47D27]/50 bg-[#FBF3E2] dark:bg-[#342812]'
                  : 'border-[#B84B46]/50 bg-[#FAE9E8] dark:bg-[#3B1E1D]'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {scannedOverstay?.isOverstayed ? (
                <AlertOctagon className="w-7 h-7 text-red-600 shrink-0 mt-0.5 animate-pulse" />
              ) : effectiveScanned === 'Active' ? (
                <ShieldCheck className="w-7 h-7 text-[#287B58] shrink-0 mt-0.5" />
              ) : effectiveScanned === 'Checked In' ? (
                <CheckCircle2 className="w-7 h-7 text-[#B47D27] shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-7 h-7 text-[#B84B46] shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-display text-lg font-bold text-[var(--ui-heading)] flex items-center gap-2">
                  {scannedOverstay?.isOverstayed ? (
                    <span className="text-red-600 dark:text-red-400">
                      CRITICAL OVERSTAY — CHECK-OUT &amp; ESCORT REQUIRED
                    </span>
                  ) : effectiveScanned === 'Active' ? (
                    'VALID FOR 1-TIME ENTRY'
                  ) : effectiveScanned === 'Checked In' ? (
                    'CURRENTLY INSIDE — READY FOR EXIT'
                  ) : effectiveScanned === 'Used' ? (
                    'ACCESS DENIED — ALREADY USED'
                  ) : effectiveScanned === 'Revoked' ? (
                    'ACCESS DENIED — PASS REVOKED'
                  ) : (
                    'ACCESS DENIED — PASS EXPIRED'
                  )}
                </div>
                <div className="font-mono text-sm font-semibold text-[var(--ui-ink)]">
                  {scannedPass.code} · {scannedPass.visitorCategory}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setScannedPass(null)}
              aria-label="Clear scanned pass"
              className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Overstay Warning Banner in Decision Card */}
          {scannedOverstay?.isOverstayed && (
            <div className="rounded-xl border border-red-500 bg-red-600 text-white p-3.5 flex flex-wrap items-center justify-between gap-3 animate-pulse">
              <div className="flex items-center gap-2">
                <AlertOctagon className="w-5 h-5 shrink-0 text-white" />
                <span className="text-xs font-bold leading-tight">
                  OVERSTAY FLAG (+{scannedOverstay.minutesOverdue}m): {scannedOverstay.description}
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleAlertHost(scannedPass)}
                disabled={alertingHostId === scannedPass.id}
                className="bg-white text-red-700 hover:bg-red-50 border-0 font-bold shrink-0 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                {alertingHostId === scannedPass.id ? 'Sending...' : 'Alert Host Resident'}
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-black/10 dark:border-white/10 text-sm">
            <div>
              <div className="text-xs text-[var(--ui-muted)]">Visitor &amp; Relationship</div>
              <div className="font-semibold text-[var(--ui-heading)]">{scannedPass.visitorName}</div>
              <div className="text-xs font-medium text-[var(--ui-accent)]">
                {scannedPass.visitorRelationship || 'Relationship not specified'} · {scannedPass.visitorCategory}
              </div>
              {scannedPass.visitorPhone && (
                <div className="text-xs text-[var(--ui-muted)] font-mono">{scannedPass.visitorPhone}</div>
              )}
            </div>
            <div>
              <div className="text-xs text-[var(--ui-muted)]">Responsible Resident</div>
              <div className="font-semibold text-[var(--ui-heading)]">
                {scannedPass.hostName}
                {scannedPass.hostCode ? ` (${scannedPass.hostCode})` : ''}
              </div>
              <div className="text-xs text-[var(--ui-muted)]">
                {scannedPass.hostRoom ? `Room ${scannedPass.hostRoom}` : 'Room not assigned'}
                {scannedPass.purpose ? ` · ${scannedPass.purpose}` : ''}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--ui-muted)]">Window, Duration &amp; Curfew</div>
              <div className="text-xs font-medium text-[var(--ui-heading)] tabular-nums">
                {scannedPass.validDate}
                {scannedPass.validFrom || scannedPass.validUntil
                  ? ` · ${scannedPass.validFrom || '00:00'}–${scannedPass.validUntil || '23:59'}`
                  : ''}
              </div>
              {scannedPass.checkInAt && (
                <div className="text-xs text-[var(--ui-muted)] tabular-nums">
                  In: {formatGateTime(scannedPass.checkInAt)}
                  {scannedPass.checkInByName ? ` · Staff: ${scannedPass.checkInByName}` : ''}
                </div>
              )}
              {scannedPass.checkOutAt && (
                <div className="text-xs text-[var(--ui-muted)] tabular-nums">
                  Out: {formatGateTime(scannedPass.checkOutAt)}
                  {scannedPass.checkOutByName ? ` · Staff: ${scannedPass.checkOutByName}` : ''}
                </div>
              )}
              {scannedPass.checkInAt && (
                <div className="text-xs font-semibold text-[var(--ui-heading)] tabular-nums">
                  Time inside: {formatVisitDuration(scannedPass.checkInAt, scannedPass.checkOutAt)}
                </div>
              )}
            </div>
          </div>

          {(effectiveScanned === 'Active' || effectiveScanned === 'Checked In') && (
            <div className="space-y-3 pt-2">
              <input
                value={gateNote}
                onChange={(e) => setGateNote(e.target.value)}
                placeholder="Optional guard note (e.g. left ID at gate, vehicle plate)"
                maxLength={400}
                className={inputCls}
              />
              <div className="flex flex-wrap items-center gap-3">
                {effectiveScanned === 'Active' ? (
                  <Button
                    variant="primary"
                    size="lg"
                    disabled={actionBusy}
                    onClick={() => void handleCheckIn(scannedPass)}
                    className="w-full sm:w-auto min-h-[48px]"
                  >
                    <LogIn className="w-4 h-4" />
                    {actionBusy ? 'Saving...' : 'Check In (1-Time Entry)'}
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      size="lg"
                      disabled={actionBusy}
                      onClick={() => void handleCheckOut(scannedPass)}
                      className="w-full sm:w-auto min-h-[48px]"
                    >
                      <LogOut className="w-4 h-4" />
                      {actionBusy ? 'Closing pass...' : 'Check Out (Close One-Off Pass)'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={alertingHostId === scannedPass.id}
                      onClick={() => void handleAlertHost(scannedPass)}
                      className="min-h-[48px]"
                    >
                      <BellRing className="w-4 h-4" />
                      {alertingHostId === scannedPass.id ? 'Sending...' : 'Notify Host Resident'}
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Visitor Log Tabs */}
      <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] overflow-hidden">
        <div className="p-4 border-b border-[var(--ui-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
            {(
              [
                {
                  id: 'inside',
                  label: (
                    <span className="flex items-center gap-1.5">
                      Inside ({insideList.length})
                      {overstayedInsideList.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-red-600 text-white animate-pulse">
                          {overstayedInsideList.length} OVERSTAY
                        </span>
                      )}
                    </span>
                  ),
                },
                { id: 'today', label: `Expected Today (${todayList.length})` },
                { id: 'history', label: `Closed (${historyList.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLogTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                  logTab === t.id
                    ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] font-semibold shadow-sm'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by visitor, code, or room..."
            className={`${inputCls} sm:max-w-xs`}
          />
        </div>

        {shownList.length === 0 ? (
          <EmptyState
            title={
              logTab === 'inside'
                ? 'No visitors currently inside'
                : logTab === 'today'
                  ? 'No unused passes scheduled for today'
                  : 'No closed passes yet'
            }
            description="Verified visitor passes will appear here automatically as residents generate them."
          />
        ) : (
          <div className="divide-y divide-[var(--ui-border)]">
            {shownList.map((pass) => {
              const eff = computeEffectivePassStatus(pass);
              const isInside = pass.status === 'Checked In';
              const overstay = isInside
                ? getPassOverstayInfo(pass, curfewTime, maxDurationHours, nowTick)
                : null;
              const hostResident = state.students.find(
                (s) => s.id === pass.sid || s.un === pass.sid || s.un === pass.hostCode
              );

              return (
                <div
                  key={pass.id}
                  className={`p-4 flex flex-wrap items-center justify-between gap-3 text-xs transition-colors ${
                    overstay?.isOverstayed
                      ? 'bg-red-50/80 dark:bg-red-950/40 border-l-4 border-l-red-600 border-red-200 dark:border-red-900'
                      : ''
                  }`}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--ui-heading)] text-sm">
                        {pass.visitorName}
                      </span>
                      <span className="font-mono text-[var(--ui-muted)] text-xs font-semibold">
                        · {pass.code}
                      </span>
                      {overstay?.isOverstayed && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-black bg-red-600 text-white animate-pulse">
                          OVERSTAYED +{overstay.minutesOverdue}m
                        </span>
                      )}
                    </div>
                    <div className="text-[var(--ui-muted)] tabular-nums">
                      {pass.visitorCategory}
                      {pass.visitorRelationship ? ` · ${pass.visitorRelationship}` : ''} · Responsible: {pass.hostName}
                      {pass.hostRoom ? ` (Room ${pass.hostRoom})` : ''}
                      {pass.checkInAt ? ` · In ${formatGateTime(pass.checkInAt)}` : ''}
                      {pass.checkOutAt ? ` · Out ${formatGateTime(pass.checkOutAt)}` : ''}
                      {pass.checkInAt ? ` (${formatVisitDuration(pass.checkInAt, pass.checkOutAt)})` : ''}
                    </div>
                    {overstay?.isOverstayed && (
                      <div className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                        ⚠️ {overstay.description}
                      </div>
                    )}
                    {(pass.checkInByName || pass.checkOutByName) && (
                      <div className="text-[11px] text-[var(--ui-muted)]">
                        Gate staff: {pass.checkInByName ? `In: ${pass.checkInByName}` : ''}
                        {pass.checkInByName && pass.checkOutByName ? ' · ' : ''}
                        {pass.checkOutByName ? `Out: ${pass.checkOutByName}` : ''}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {overstay?.isOverstayed && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={alertingHostId === pass.id}
                          onClick={() => void handleAlertHost(pass)}
                          className="bg-red-600 hover:bg-red-700 text-white border-0 font-semibold"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          {alertingHostId === pass.id ? 'Alerting...' : 'Alert Host'}
                        </Button>
                        <a
                          href={buildHostOverstayWhatsAppUrl(
                            pass,
                            state.cfg.name,
                            curfewTime,
                            hostResident?.phone || hostResident?.phone2,
                            state.cfg.cc
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-hover)] text-[var(--ui-heading)] font-semibold text-xs inline-flex items-center gap-1.5 transition-colors"
                        >
                          WhatsApp
                        </a>
                      </>
                    )}
                    <StatusLabel
                      tone={
                        overstay?.isOverstayed
                          ? 'red'
                          : eff === 'Active'
                            ? 'teal'
                            : eff === 'Checked In'
                              ? 'amber'
                              : eff === 'Used'
                                ? 'neutral'
                                : 'red'
                      }
                    >
                      {eff === 'Checked In' ? 'Inside' : eff}
                    </StatusLabel>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setScannedPass(pass);
                        setGateNote(pass.gateNote || '');
                      }}
                    >
                      Open
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
