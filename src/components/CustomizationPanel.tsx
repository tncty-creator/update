import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Moon,
  Palette,
  RotateCcw,
  Save,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  THEME_PRESETS,
  compressProfilePhoto,
  getDefaultTheme,
  normalizeHex,
  resolveTheme,
  switchThemeMode,
} from '../lib/theme';
import { humanizeSyncError } from '../lib/firebase';
import type { InterfaceThemePrefs, SyncOutcome, ThemeMode } from '../types';
import { Button, Field, ProfileAvatar, inputCls } from './ui';

interface CustomizationPanelProps {
  role: 'admin' | 'student';
  displayName: string;
  subtitle: string;
  initialPhoto?: string;
  initialTheme?: InterfaceThemePrefs;
  onPreviewTheme: (theme: InterfaceThemePrefs) => void;
  onRevertPreview: () => void;
  onSave: (payload: {
    name?: string;
    photo: string;
    theme: InterfaceThemePrefs;
  }) => Promise<SyncOutcome>;
}

const COLOR_ROLES: Array<{
  key: keyof Pick<
    InterfaceThemePrefs,
    'accent' | 'secondary' | 'sidebar' | 'canvas' | 'surface'
  >;
  label: string;
  hint: string;
}> = [
  {
    key: 'accent',
    label: 'Primary accent',
    hint: 'Main buttons, active tabs, and highlights',
  },
  {
    key: 'secondary',
    label: 'Secondary highlight',
    hint: 'Accent highlights and gold controls',
  },
  {
    key: 'sidebar',
    label: 'Navigation & header',
    hint: 'Sidebar or top bar backdrop',
  },
  {
    key: 'canvas',
    label: 'Page background',
    hint: 'Outer workspace background',
  },
  {
    key: 'surface',
    label: 'Card & panel surface',
    hint: 'Cards, tables, inputs, and dialogs',
  },
];

export const CustomizationPanel: React.FC<CustomizationPanelProps> = ({
  role,
  displayName,
  subtitle,
  initialPhoto = '',
  initialTheme,
  onPreviewTheme,
  onRevertPreview,
  onSave,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [nameDraft, setNameDraft] = useState(displayName);
  const [photoDraft, setPhotoDraft] = useState(initialPhoto);
  const [themeDraft, setThemeDraft] = useState<InterfaceThemePrefs>(() =>
    resolveTheme(initialTheme)
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const savedThemeRef = useRef<InterfaceThemePrefs>(resolveTheme(initialTheme));
  const savedThemeJsonRef = useRef<string>(JSON.stringify(resolveTheme(initialTheme)));
  const prevDisplayNameRef = useRef<string>(displayName);
  const prevInitialPhotoRef = useRef<string>(initialPhoto);
  const accountKey = `${role}:${subtitle}`;
  const prevAccountKeyRef = useRef<string>(accountKey);
  const savedOnUnmountRef = useRef(true);

  useEffect(() => {
    if (prevAccountKeyRef.current !== accountKey) {
      prevAccountKeyRef.current = accountKey;
      prevDisplayNameRef.current = displayName;
      prevInitialPhotoRef.current = initialPhoto;
      const resolved = resolveTheme(initialTheme);
      savedThemeRef.current = resolved;
      savedThemeJsonRef.current = JSON.stringify(resolved);
      setNameDraft(displayName);
      setPhotoDraft(initialPhoto);
      setThemeDraft(resolved);
      setSaveNotice(null);
      return;
    }

    if (prevDisplayNameRef.current !== displayName) {
      prevDisplayNameRef.current = displayName;
      setNameDraft(displayName);
    }

    if (prevInitialPhotoRef.current !== initialPhoto) {
      prevInitialPhotoRef.current = initialPhoto;
      setPhotoDraft(initialPhoto);
    }

    const resolved = resolveTheme(initialTheme);
    const nextJson = JSON.stringify(resolved);
    if (savedThemeJsonRef.current !== nextJson) {
      savedThemeRef.current = resolved;
      savedThemeJsonRef.current = nextJson;
      setThemeDraft(resolved);
    }
  }, [accountKey, displayName, initialPhoto, initialTheme]);

  // Apply live preview when editing; revert if user leaves without saving
  useEffect(() => {
    savedOnUnmountRef.current = false;
    return () => {
      if (!savedOnUnmountRef.current) {
        onRevertPreview();
      }
    };
  }, [onRevertPreview]);

  const updateDraftTheme = (next: InterfaceThemePrefs) => {
    setThemeDraft(next);
    setSaveNotice(null);
    onPreviewTheme(next);
  };

  const handleModeChange = (mode: ThemeMode) => {
    updateDraftTheme(switchThemeMode(themeDraft, mode));
  };

  const handlePreset = (presetId: string) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const next =
      themeDraft.mode === 'dark' ? { ...preset.dark } : { ...preset.light };
    updateDraftTheme(next);
  };

  const handleColorPick = (
    key: 'accent' | 'secondary' | 'sidebar' | 'canvas' | 'surface',
    value: string
  ) => {
    updateDraftTheme({
      ...themeDraft,
      presetId: 'custom',
      [key]: normalizeHex(value, themeDraft[key]),
    });
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setSaveNotice(null);
    try {
      const compressed = await compressProfilePhoto(file);
      setPhotoDraft(compressed);
    } catch (err) {
      setSaveNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not process image.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleResetDefault = () => {
    const def = getDefaultTheme(themeDraft.mode);
    updateDraftTheme(def);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setSaveNotice(null);
    try {
      const outcome = await onSave({
        name: role === 'admin' ? nameDraft.trim() || 'Administrator' : undefined,
        photo: photoDraft,
        theme: themeDraft,
      });
      if (!outcome.localOk) {
        setSaveNotice({ tone: 'error', text: humanizeSyncError(outcome.message) });
        return;
      }
      savedOnUnmountRef.current = true;
      savedThemeRef.current = themeDraft;
      savedThemeJsonRef.current = JSON.stringify(themeDraft);
      prevInitialPhotoRef.current = photoDraft;
      if (role === 'admin') {
        prevDisplayNameRef.current = nameDraft.trim() || 'Administrator';
      }
      onRevertPreview();
      if (outcome.cloudStatus === 'synced') {
        setSaveNotice({
          tone: 'success',
          text: 'Customization saved and synced to the cloud.',
        });
      } else if (outcome.cloudStatus === 'queued') {
        setSaveNotice({
          tone: 'warning',
          text: 'Saved on this device and queued to sync when online.',
        });
      } else if (outcome.cloudStatus === 'local_only') {
        setSaveNotice({
          tone: 'warning',
          text:
            role === 'student'
              ? 'Saved on this device. Connect Google Sync in your portal to keep your photo & colors across devices.'
              : 'Saved on this device. Connect Google Cloud Sync to sync across devices.',
        });
      } else {
        setSaveNotice({ tone: 'error', text: humanizeSyncError(outcome.message) });
      }
    } finally {
      setSaving(false);
    }
  };

  const hasUnsavedTheme =
    JSON.stringify(themeDraft) !== JSON.stringify(savedThemeRef.current);
  const hasUnsavedPhoto = photoDraft !== initialPhoto;
  const hasUnsavedName = role === 'admin' && nameDraft.trim() !== displayName;
  const hasUnsavedChanges = hasUnsavedTheme || hasUnsavedPhoto || hasUnsavedName;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--ui-heading)]">
            Customize your interface
          </h2>
          <p className="text-xs text-[var(--ui-muted)] mt-0.5">
            Personalize light or dark mode, interface colors, and your profile photo. Your settings save per account.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedChanges && (
            <span className="text-xs font-medium text-[var(--ui-muted)] mr-1">
              Unsaved changes
            </span>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={handleResetDefault}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset colors
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={saving}
            onClick={handleSave}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save customization'}
          </Button>
        </div>
      </div>

      {saveNotice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            saveNotice.tone === 'success'
              ? 'bg-[#E6F4ED] dark:bg-[#173528] border-[#CBE4D7] dark:border-[#2B5E47] text-[#226B4C] dark:text-[#7AD3A8]'
              : saveNotice.tone === 'warning'
                ? 'bg-[#FCF2DF] dark:bg-[#3A2B12] border-[#E6D5AE] dark:border-[#6E5322] text-[#8E5B16] dark:text-[#F4C46B]'
                : 'bg-[#FAE9E8] dark:bg-[#3B1E1D] border-[#E7C8C6] dark:border-[#6E3532] text-[#A23B36] dark:text-[#F49B96]'
          }`}
        >
          <div className="flex-1">
            {saveNotice.text}
          </div>
          <button
            type="button"
            onClick={() => setSaveNotice(null)}
            className="text-xs font-semibold underline opacity-75 hover:opacity-100 cursor-pointer ml-3 shrink-0"
            title="Dismiss notice"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Profile Photo & Identity */}
        <section className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Profile photo
              </h3>
              <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                Shown in your portal header and profile. Automatically resized for fast cloud sync.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <ProfileAvatar
              photo={photoDraft}
              name={nameDraft || displayName}
              size="xl"
            />
            <div className="flex-1 min-w-[180px] space-y-2">
              <div className="text-sm font-semibold text-[var(--ui-heading)]">
                {nameDraft || displayName}
              </div>
              <div className="text-xs text-[var(--ui-muted)]">{subtitle}</div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={photoBusy || saving}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera className="w-3.5 h-3.5" />
                  {photoBusy
                    ? 'Processing...'
                    : photoDraft
                      ? 'Change photo'
                      : 'Upload photo'}
                </Button>
                {photoDraft && (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={photoBusy || saving}
                    onClick={() => {
                      setPhotoDraft('');
                      setSaveNotice(null);
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </div>

          {role === 'admin' && (
            <div className="pt-2 border-t border-[var(--ui-border)]">
              <Field label="Administrator display name">
                <input
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    setSaveNotice(null);
                  }}
                  placeholder="Administrator"
                  maxLength={80}
                  className={inputCls}
                />
              </Field>
            </div>
          )}
        </section>

        {/* Light & Dark Mode + Presets */}
        <section className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Interface appearance
            </h3>
            <p className="text-xs text-[var(--ui-muted)] mt-0.5">
              Switch between light and dark mode or pick a curated color palette.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Interface mode"
            className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={themeDraft.mode === 'light'}
              onClick={() => handleModeChange('light')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                themeDraft.mode === 'light'
                  ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-sm border border-[var(--ui-border)]'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              <Sun className="w-4 h-4" />
              <span>Light mode</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={themeDraft.mode === 'dark'}
              onClick={() => handleModeChange('dark')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                themeDraft.mode === 'dark'
                  ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-sm border border-[var(--ui-border)]'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              <Moon className="w-4 h-4" />
              <span>Dark mode</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--ui-muted)]">
              Color presets
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {THEME_PRESETS.map((preset) => {
                const variant =
                  themeDraft.mode === 'dark' ? preset.dark : preset.light;
                const active = themeDraft.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePreset(preset.id)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]'
                        : 'border-[var(--ui-border)] bg-[var(--ui-surface)] hover:border-[var(--ui-border-strong)]'
                    }`}
                  >
                    <span className="flex items-center -space-x-1 shrink-0">
                      <span
                        className="w-4 h-4 rounded-full border border-white/60"
                        style={{ backgroundColor: variant.sidebar }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/60"
                        style={{ backgroundColor: variant.accent }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/60"
                        style={{ backgroundColor: variant.secondary }}
                      />
                    </span>
                    <span className="min-w-0 flex-1 text-xs font-medium text-[var(--ui-heading)] truncate">
                      {preset.name}
                    </span>
                    {active && (
                      <Check className="w-3.5 h-3.5 text-[var(--ui-accent)] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Custom Color Pickers */}
      <section className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-[var(--ui-accent)]" />
          <div>
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Custom interface colors
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              Fine-tune any part of your workspace. Contrast adjusts automatically so text stays legible.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {COLOR_ROLES.map(({ key, label, hint }) => {
            const val = themeDraft[key];
            return (
              <div
                key={key}
                className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--ui-heading)]">
                      {label}
                    </div>
                    <div className="text-[11px] text-[var(--ui-muted)] truncate">
                      {hint}
                    </div>
                  </div>
                  <input
                    type="color"
                    aria-label={label}
                    value={val}
                    onChange={(e) => handleColorPick(key, e.target.value)}
                    className="w-9 h-9 rounded-lg border border-[var(--ui-border-strong)] bg-transparent cursor-pointer shrink-0 p-0.5"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-[var(--ui-muted)]">
                    Hex
                  </span>
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (/^#?[0-9A-Fa-f]{0,6}$/.test(raw)) {
                        const nextHex = raw.startsWith('#') ? raw : `#${raw}`;
                        if (/^#[0-9A-Fa-f]{6}$/.test(nextHex)) {
                          handleColorPick(key, nextHex);
                        } else {
                          setThemeDraft((prev) => ({
                            ...prev,
                            presetId: 'custom',
                            [key]: nextHex.toUpperCase(),
                          }));
                        }
                      }
                    }}
                    onBlur={(e) => handleColorPick(key, e.target.value)}
                    className="w-full rounded-md border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2 py-1 text-xs font-mono text-[var(--ui-ink)]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
