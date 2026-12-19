import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  Plus,
  RefreshCw,
  Table2,
  Unlink,
} from 'lucide-react';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
} from '../lib/firebase';
import {
  GoogleApiError,
  buildSpreadsheetUrl,
  createHostelSpreadsheet,
  getSpreadsheetMetadata,
  listUserSpreadsheets,
  readSheetValues,
  syncHostelSpreadsheet,
  type DriveSpreadsheetFile,
  type SpreadsheetMetadata,
} from '../lib/googleSheets';
import type { HostelState } from '../types';
import { Button, Modal } from './ui';

const LINKED_SHEET_KEY = 'tncty_linked_sheet_v1';

interface LinkedSheetRef {
  id: string;
  title: string;
  lastSyncedAt?: string;
}

function loadLinkedSheet(): LinkedSheetRef | null {
  try {
    const raw = localStorage.getItem(LINKED_SHEET_KEY);
    return raw ? (JSON.parse(raw) as LinkedSheetRef) : null;
  } catch {
    return null;
  }
}

function saveLinkedSheet(ref: LinkedSheetRef | null) {
  try {
    if (!ref) localStorage.removeItem(LINKED_SHEET_KEY);
    else localStorage.setItem(LINKED_SHEET_KEY, JSON.stringify(ref));
  } catch {
    // Non-fatal
  }
}

/** Official Google "G" mark button for Workspace authorization. */
const GoogleConnectButton: React.FC<{
  onClick: () => void;
  busy: boolean;
  label?: string;
}> = ({ onClick, busy, label = 'Sign in with Google' }) => (
  <button
    type="button"
    disabled={busy}
    onClick={onClick}
    className="inline-flex items-center justify-center gap-2.5 rounded-lg border border-[#DADCE0] bg-white px-4 py-2 text-sm font-medium text-[#3C4043] shadow-xs transition-all hover:bg-[#F8F9FA] hover:border-[#C6C9CE] disabled:opacity-60 cursor-pointer"
  >
    {busy ? (
      <Loader2 className="w-4 h-4 animate-spin text-[#17665E]" />
    ) : (
      <svg
        width="18"
        height="18"
        viewBox="0 0 48 48"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
    )}
    <span>{busy ? 'Connecting...' : label}</span>
  </button>
);

interface GoogleSheetsCardProps {
  state: HostelState;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const GoogleSheetsCard: React.FC<GoogleSheetsCardProps> = ({
  state,
  notify,
}) => {
  // Token stays strictly in memory (pulled from firebase.ts cache, never localStorage).
  const [token, setToken] = useState<string | null>(() => getWorkspaceAccessToken());
  const [connectedEmail, setConnectedEmail] = useState<string | null>(null);
  const [linkedSheet, setLinkedSheet] = useState<LinkedSheetRef | null>(() =>
    loadLinkedSheet()
  );

  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Drive picker modal state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  // Preview modal state
  const [previewMeta, setPreviewMeta] = useState<SpreadsheetMetadata | null>(null);
  const [activeTab, setActiveTab] = useState('');
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Mandatory confirmation dialog before overwriting an existing Google Sheet
  const [confirmSyncTarget, setConfirmSyncTarget] = useState<LinkedSheetRef | null>(
    null
  );

  useEffect(() => {
    setToken(getWorkspaceAccessToken());
  }, []);

  const handleApiError = (err: unknown, fallbackMsg: string) => {
    if (err instanceof GoogleApiError && err.status === 401) {
      clearWorkspaceAccessToken();
      setToken(null);
      setAuthError('Your Google Sheets session expired. Reconnect to continue.');
      notify('Google Sheets session expired. Please reconnect.', 'error');
      return;
    }
    const msg = err instanceof Error ? err.message : fallbackMsg;
    setAuthError(msg);
    notify(msg, 'error');
  };

  const handleConnect = async () => {
    setConnecting(true);
    setAuthError(null);
    try {
      const { user, accessToken } = await connectGoogleWorkspace();
      setToken(accessToken);
      setConnectedEmail(user.email || null);
      notify('Google Sheets & Drive connected.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google connection failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(
          'Could not connect Google Sheets. Allow pop-ups and try again.'
        );
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearWorkspaceAccessToken();
    setToken(null);
    setConnectedEmail(null);
    setAuthError(null);
    notify('Disconnected Google Sheets session.', 'info');
  };

  const handleCreateSheet = async () => {
    if (!token) return;
    setBusy(true);
    setAuthError(null);
    try {
      const meta = await createHostelSpreadsheet(token, state);
      const ref: LinkedSheetRef = {
        id: meta.spreadsheetId,
        title: meta.title,
        lastSyncedAt: new Date().toISOString(),
      };
      setLinkedSheet(ref);
      saveLinkedSheet(ref);
      notify(`Created Google Sheet "${meta.title}" with all 5 tabs.`, 'success');
    } catch (err) {
      handleApiError(err, 'Could not create Google Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSync = async () => {
    if (!token || !confirmSyncTarget) return;
    const target = confirmSyncTarget;
    setConfirmSyncTarget(null);
    setBusy(true);
    setAuthError(null);
    try {
      const meta = await syncHostelSpreadsheet(token, target.id, state);
      const ref: LinkedSheetRef = {
        id: meta.spreadsheetId,
        title: meta.title,
        lastSyncedAt: new Date().toISOString(),
      };
      setLinkedSheet(ref);
      saveLinkedSheet(ref);
      notify(`Updated "${meta.title}" with latest hostel accounts.`, 'success');
    } catch (err) {
      handleApiError(err, 'Could not update Google Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const openDrivePicker = async () => {
    if (!token) return;
    setPickerOpen(true);
    setLoadingFiles(true);
    setAuthError(null);
    try {
      const files = await listUserSpreadsheets(token);
      setDriveFiles(files);
    } catch (err) {
      setPickerOpen(false);
      handleApiError(err, 'Could not load spreadsheets from Google Drive.');
    } finally {
      setLoadingFiles(false);
    }
  };

  const openSheetPreview = async (sheetId: string, titleHint?: string) => {
    if (!token) return;
    setPickerOpen(false);
    setLoadingPreview(true);
    setPreviewRows([]);
    setPreviewMeta({
      spreadsheetId: sheetId,
      title: titleHint || 'Loading...',
      sheetTitles: [],
      spreadsheetUrl: buildSpreadsheetUrl(sheetId),
    });
    try {
      const meta = await getSpreadsheetMetadata(token, sheetId);
      setPreviewMeta(meta);
      const firstTab = meta.sheetTitles[0] || '';
      setActiveTab(firstTab);
      if (firstTab) {
        const rows = await readSheetValues(token, sheetId, firstTab);
        setPreviewRows(rows);
      }
    } catch (err) {
      setPreviewMeta(null);
      handleApiError(err, 'Could not read spreadsheet.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const switchPreviewTab = async (tabName: string) => {
    if (!token || !previewMeta) return;
    setActiveTab(tabName);
    setLoadingPreview(true);
    try {
      const rows = await readSheetValues(token, previewMeta.spreadsheetId, tabName);
      setPreviewRows(rows);
    } catch (err) {
      handleApiError(err, 'Could not read selected tab.');
    } finally {
      setLoadingPreview(false);
    }
  };

  return (
    <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ui-heading)] flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[var(--ui-accent)]" />
            Google Sheets & Drive backup
          </h3>
          <p className="text-xs text-[var(--ui-muted)] mt-1 leading-relaxed">
            Export live reconciled hostel accounts (Summary, Residents, Payments,
            Expenses, and Journal Ledger) straight into a Google Sheet you own, or
            browse existing spreadsheets from Google Drive.
          </p>
        </div>
        {token && (
          <span className="shrink-0 rounded-lg border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] px-2 py-0.5 text-[11px] font-medium text-[#226B4C] dark:text-[#7AD3A8]">
            Connected
          </span>
        )}
      </div>

      {authError && (
        <div
          role="alert"
          className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]"
        >
          {authError}
        </div>
      )}

      {!token ? (
        <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-[var(--ui-muted)] leading-relaxed">
            Connect your Google account with permission to access Google Sheets and
            Drive. Only administrators can export hostel accounts.
          </div>
          <GoogleConnectButton
            onClick={handleConnect}
            busy={connecting}
            label="Connect Google Sheets"
          />
        </div>
      ) : (
        <div className="space-y-3">
          {connectedEmail && (
            <div className="text-[11px] text-[var(--ui-muted)]">
              Google account: <strong className="text-[var(--ui-heading)]">{connectedEmail}</strong>
            </div>
          )}

          {linkedSheet ? (
            <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-[var(--ui-heading)] truncate">
                  {linkedSheet.title}
                </div>
                {linkedSheet.lastSyncedAt && (
                  <div className="text-[11px] text-[var(--ui-subtle)] tabular-nums">
                    Last updated: {new Date(linkedSheet.lastSyncedAt).toLocaleString()}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirmSyncTarget(linkedSheet)}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Update sheet
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => openSheetPreview(linkedSheet.id, linkedSheet.title)}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  Preview
                </Button>
                <a
                  href={buildSpreadsheetUrl(linkedSheet.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button variant="ghost" size="sm">
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open
                  </Button>
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-[var(--ui-border-strong)] bg-[var(--ui-surface-subtle)] px-3.5 py-3 text-xs text-[var(--ui-subtle)]">
              No Google Sheet linked yet. Create a new formatted workbook or choose an
              existing spreadsheet from Google Drive.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={handleCreateSheet}
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              New hostel sheet
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={openDrivePicker}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Browse Drive sheets
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDisconnect}
              className="ml-auto"
            >
              <Unlink className="w-3.5 h-3.5" />
              Disconnect
            </Button>
          </div>
        </div>
      )}

      {/* Mandatory Confirmation Modal before overwriting an existing Google Sheet */}
      <Modal
        open={!!confirmSyncTarget}
        onClose={() => setConfirmSyncTarget(null)}
        title="Overwrite Google Sheet tabs?"
        subtitle="Please confirm before updating your spreadsheet."
        maxWidth="max-w-md"
      >
        {confirmSyncTarget && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
              This will clear and replace the contents of these 5 tabs inside{' '}
              <strong className="text-[var(--ui-heading)]">{confirmSyncTarget.title}</strong> with
              your current hostel records:
            </p>
            <ul className="grid grid-cols-2 gap-1.5 text-xs font-medium text-[var(--ui-heading)] bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] rounded-lg p-3">
              <li>Summary</li>
              <li>Residents</li>
              <li>Payments</li>
              <li>Expenses</li>
              <li>Journal Ledger</li>
            </ul>
            <p className="text-[11px] text-[var(--ui-subtle)]">
              Other custom tabs you added to that spreadsheet will not be modified.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
              <Button variant="secondary" onClick={() => setConfirmSyncTarget(null)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleConfirmSync}>
                Confirm update
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Drive Spreadsheet Picker Modal */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Select a Google Sheet"
        subtitle="Live spreadsheets from your Google Drive"
        maxWidth="max-w-lg"
      >
        {loadingFiles ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--ui-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--ui-accent)]" />
            Loading your Google Drive spreadsheets...
          </div>
        ) : driveFiles.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--ui-subtle)]">
            No Google Sheets found in your Google Drive yet. Create one using{' '}
            <strong>New hostel sheet</strong>.
          </div>
        ) : (
          <div className="divide-y divide-[var(--ui-divider)] max-h-80 overflow-y-auto">
            {driveFiles.map((file) => (
              <div
                key={file.id}
                className="py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--ui-heading)] truncate">
                    {file.name}
                  </div>
                  {file.modifiedTime && (
                    <div className="text-[11px] text-[var(--ui-subtle)] tabular-nums">
                      Modified {new Date(file.modifiedTime).toLocaleDateString()}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openSheetPreview(file.id, file.name)}
                  >
                    Preview
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const ref: LinkedSheetRef = { id: file.id, title: file.name };
                      setPickerOpen(false);
                      setLinkedSheet(ref);
                      saveLinkedSheet(ref);
                      setConfirmSyncTarget(ref);
                    }}
                  >
                    Link & sync
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Spreadsheet Live Tab Preview Modal */}
      <Modal
        open={!!previewMeta}
        onClose={() => setPreviewMeta(null)}
        title={previewMeta?.title || 'Spreadsheet preview'}
        subtitle="Showing up to 20 rows from the selected tab"
        maxWidth="max-w-3xl"
      >
        {previewMeta && (
          <div className="space-y-3">
            {previewMeta.sheetTitles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {previewMeta.sheetTitles.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => switchPreviewTab(tab)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                      activeTab === tab
                        ? 'bg-[var(--ui-accent)] text-[var(--ui-on-accent)] border-[var(--ui-accent)]'
                        : 'bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-[var(--ui-border)] hover:border-[var(--ui-accent)]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            )}

            {loadingPreview ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--ui-muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--ui-accent)]" />
                Reading tab data...
              </div>
            ) : previewRows.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--ui-subtle)] bg-[var(--ui-surface-subtle)] rounded-lg border border-[var(--ui-border)]">
                This tab is currently empty.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[var(--ui-border)] rounded-lg max-h-80">
                <table className="w-full text-xs text-left border-collapse">
                  <tbody>
                    {previewRows.map((row, ri) => (
                      <tr
                        key={ri}
                        className={
                          ri === 0
                            ? 'bg-[var(--ui-accent-soft)] font-semibold text-[var(--ui-heading)]'
                            : ri % 2 === 1
                              ? 'bg-[var(--ui-surface)]'
                              : 'bg-[var(--ui-surface-subtle)]'
                        }
                      >
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            className="px-2.5 py-1.5 border-b border-r border-[var(--ui-divider)] whitespace-nowrap max-w-[220px] truncate"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[var(--ui-border)]">
              <a
                href={previewMeta.spreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-[var(--ui-accent)] hover:underline inline-flex items-center gap-1"
              >
                Open in Google Sheets
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <Button variant="secondary" size="sm" onClick={() => setPreviewMeta(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
