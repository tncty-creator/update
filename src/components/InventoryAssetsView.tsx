import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Package,
  Wrench,
  Boxes,
  ArrowUpDown,
  Plus,
  Edit3,
  Trash2,
  Camera,
  ShieldAlert,
} from 'lucide-react';
import { fmtMoney, today, uid } from '../lib/constants';
import {
  buildDefaultRoomTemplate,
  compareCheckInAndCheckOut,
  compressPhotoFile,
  isLowStock,
} from '../lib/inventory';
import type {
  ConsumableItem,
  DiscrepancyAction,
  HostelAsset,
  HostelAssetStatus,
  HostelState,
  InventoryInspection,
  InventoryItemCondition,
  MaintenancePriority,
  MaintenanceStatus,
  MaintenanceTask,
  RoomInventoryItem,
  RoomInventoryTemplate,
  StockMovementType,
} from '../types';
import { Button, EmptyState, Field, Modal, StatCard, StatusLabel, inputCls } from './ui';

type InvSubTab =
  | 'templates'
  | 'inspections'
  | 'assets'
  | 'consumables'
  | 'movements'
  | 'maintenance';

export const InventoryAssetsView: React.FC<{
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onReferToDamage: (residentId: string, desc: string, evidence: string) => void;
}> = ({ state, updateState, notify, onReferToDamage }) => {
  const [subTab, setSubTab] = useState<InvSubTab>('inspections');
  const cur = state.cfg.cur;

  const templates = useMemo(
    () =>
      state.inventoryTemplates && state.inventoryTemplates.length > 0
        ? state.inventoryTemplates
        : [buildDefaultRoomTemplate(today())],
    [state.inventoryTemplates]
  );
  const inspections = state.inventoryInspections || [];
  const assets = state.assets || [];
  const consumables = state.consumables || [];
  const movements = state.stockMovements || [];
  const tasks = state.maintenanceTasks || [];
  const lowStockCount = consumables.filter(isLowStock).length;

  // ---- 1. Room Templates State ----
  const [selectedTplId, setSelectedTplId] = useState<string>(templates[0]?.id || 'tpl_default');
  const activeTemplate =
    templates.find((t) => t.id === selectedTplId) || templates[0];
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingTplItem, setEditingTplItem] = useState<RoomInventoryItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemCond, setItemCond] = useState<InventoryItemCondition>('Good');
  const [itemMandatory, setItemMandatory] = useState(true);
  const [itemPhoto, setItemPhoto] = useState('');
  const [newTplRoomId, setNewTplRoomId] = useState('');

  const ensureTemplateSaved = (d: HostelState, tplId: string): RoomInventoryTemplate => {
    if (!d.inventoryTemplates || d.inventoryTemplates.length === 0) {
      d.inventoryTemplates = [buildDefaultRoomTemplate(today())];
    }
    let found = d.inventoryTemplates.find((t) => t.id === tplId);
    if (!found) {
      found = d.inventoryTemplates[0];
    }
    return found;
  };

  const handleSaveTemplateItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !activeTemplate) return;
    const ok = updateState((d) => {
      const tpl = ensureTemplateSaved(d, activeTemplate.id);
      const nextItem: RoomInventoryItem = {
        id: editingTplItem ? editingTplItem.id : `inv_${uid()}`,
        name: itemName.trim(),
        description: itemDesc.trim() || undefined,
        expectedQty: Math.max(1, Number(itemQty) || 1),
        condition: itemCond,
        mandatory: itemMandatory,
        active: true,
        photo: itemPhoto || undefined,
      };
      const idx = tpl.items.findIndex((i) => i.id === nextItem.id);
      if (idx >= 0) tpl.items[idx] = nextItem;
      else tpl.items.push(nextItem);
      tpl.updatedAt = today();
    });
    if (ok) {
      setItemModalOpen(false);
      notify(editingTplItem ? 'Template item updated.' : 'Item added to room template.', 'success');
    }
  };

  const handleCreateRoomTemplate = () => {
    if (!newTplRoomId) return;
    const existing = templates.find((t) => t.roomId === newTplRoomId);
    if (existing) {
      setSelectedTplId(existing.id);
      return;
    }
    const room = state.rooms.find((r) => r.id === newTplRoomId);
    const id = `tpl_${newTplRoomId}`;
    updateState((d) => {
      if (!d.inventoryTemplates) d.inventoryTemplates = [buildDefaultRoomTemplate(today())];
      const baseItems =
        (activeTemplate || d.inventoryTemplates[0]).items
          .filter((i) => i.active)
          .map((i) => ({ ...i })) || [];
      d.inventoryTemplates.push({
        id,
        roomId: newTplRoomId,
        name: `${room ? room.name : newTplRoomId} Inventory Template`,
        items: baseItems,
        updatedAt: today(),
      });
    });
    setSelectedTplId(id);
    setNewTplRoomId('');
    notify('Room-specific template created from active template.', 'success');
  };

  // ---- 2. Inspection Review & Check-Out Comparison ----
  const [inspectFilter, setInspectFilter] = useState<'all' | 'check_in' | 'check_out' | 'issues'>('all');
  const [reviewingInspectionId, setReviewingInspectionId] = useState<string | null>(null);
  const reviewingInspection = inspections.find((i) => i.id === reviewingInspectionId) || null;
  const [reviewItemNote, setReviewItemNote] = useState<Record<string, string>>({});

  const filteredInspections = useMemo(() => {
    return [...inspections]
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
      .filter((insp) => {
        if (inspectFilter === 'check_in' && insp.type !== 'check_in') return false;
        if (inspectFilter === 'check_out' && insp.type !== 'check_out') return false;
        if (
          inspectFilter === 'issues' &&
          !insp.items.some(
            (x) => x.declaration === 'Present but damaged' || x.declaration === 'Missing'
          )
        ) {
          return false;
        }
        return true;
      });
  }, [inspections, inspectFilter]);

  const applyDiscrepancyDecision = (
    inspection: InventoryInspection,
    itemId: string,
    action: DiscrepancyAction,
    noteVal: string
  ) => {
    if (action === 'Ignored with reason' && !noteVal.trim()) {
      notify('Enter a recorded reason when ignoring a discrepancy.', 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    const res = state.students.find((s) => s.id === inspection.sid);
    const room = state.rooms.find((r) => r.id === inspection.roomId);

    const ok = updateState((d) => {
      const target = (d.inventoryInspections || []).find((x) => x.id === inspection.id);
      if (!target) return;
      const item = target.items.find((x) => x.itemId === itemId);
      if (!item) return;

      item.reviewAction = action;
      item.reviewNote = noteVal.trim() || action;
      item.reviewedBy = 'Administrator';
      item.reviewedAt = nowIso;
      item.decisionHistory = [
        ...(item.decisionHistory || []),
        { at: nowIso, by: 'Administrator', action, note: noteVal.trim() || undefined },
      ];

      if (action === 'Maintenance created') {
        if (!d.maintenanceTasks) d.maintenanceTasks = [];
        d.maintenanceTasks.unshift({
          id: `mnt_${uid()}`,
          title: `Inspection issue: ${item.itemName} (${room?.name || inspection.roomId})`,
          category: 'Room Inventory',
          roomId: inspection.roomId,
          sid: inspection.sid,
          ownerUid: res?.ownerUid,
          ownerEmail: res?.email?.toLowerCase(),
          reportedBy: 'admin',
          priority: item.declaration === 'Missing' ? 'High' : 'Medium',
          status: 'Open',
          description: noteVal.trim() || `${item.declaration}: ${item.comment || item.itemName}`,
          inspectionId: inspection.id,
          createdAt: today(),
          updatedAt: today(),
        });
      }

      if (action === 'Template corrected') {
        const tpl = (d.inventoryTemplates || []).find((t) => t.id === target.templateId) ||
          (d.inventoryTemplates || [])[0];
        if (tpl) {
          const tItem = tpl.items.find((x) => x.id === itemId);
          if (tItem && item.declaration === 'Missing') {
            tItem.active = false;
            tpl.updatedAt = today();
          }
        }
      }

      const allHandled = target.items
        .filter((x) => x.declaration === 'Present but damaged' || x.declaration === 'Missing')
        .every((x) => x.reviewAction && x.reviewAction !== 'Pending review');
      target.status = allHandled ? 'Resolved' : 'Under Review';

      d.log.push({
        t: nowIso,
        m: `Inventory review (${res?.name || inspection.sid} · ${item.itemName}): ${action}`,
        actor: 'Administrator',
        cat: 'Room',
      });
    });

    if (ok) {
      notify(`Decision recorded: ${action}`, 'success');
      setReviewItemNote((prev) => ({ ...prev, [itemId]: '' }));
    }
  };

  // ---- 3. General Hostel Assets State ----
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<HostelAsset | null>(null);
  const [aNo, setANo] = useState('');
  const [aName, setAName] = useState('');
  const [aCat, setACat] = useState('Furniture');
  const [aQty, setAQty] = useState('1');
  const [aDate, setADate] = useState(today());
  const [aPrice, setAPrice] = useState('');
  const [aSupplier, setASupplier] = useState('');
  const [aSerial, setASerial] = useState('');
  const [aWarranty, setAWarranty] = useState('');
  const [aLocation, setALocation] = useState('Common Area');
  const [aCond, setACond] = useState<InventoryItemCondition>('Good');
  const [aStatus, setAStatus] = useState<HostelAssetStatus>('Active');
  const [aReceipt, setAReceipt] = useState('');
  const [aPhoto, setAPhoto] = useState('');
  const [aEventNote, setAEventNote] = useState('');

  const openAssetModal = (existing?: HostelAsset) => {
    setEditingAsset(existing || null);
    setANo(existing?.assetNo || `AST-${String(assets.length + 1).padStart(3, '0')}`);
    setAName(existing?.name || '');
    setACat(existing?.category || 'Furniture');
    setAQty(String(existing?.qty || 1));
    setADate(existing?.purchaseDate || today());
    setAPrice(existing ? String(existing.purchasePrice) : '');
    setASupplier(existing?.supplier || '');
    setASerial(existing?.serialNo || '');
    setAWarranty(existing?.warranty || '');
    setALocation(existing?.location || 'Common Area');
    setACond(existing?.condition || 'Good');
    setAStatus(existing?.status || 'Active');
    setAReceipt(existing?.receiptNote || '');
    setAPhoto(existing?.photo || '');
    setAEventNote('');
    setAssetModalOpen(true);
  };

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aNo.trim() || !aName.trim()) {
      notify('Asset ID number and name are required.', 'error');
      return;
    }
    const ok = updateState((d) => {
      if (!d.assets) d.assets = [];
      const nowIso = new Date().toISOString();
      const record: HostelAsset = {
        id: editingAsset ? editingAsset.id : `ast_${uid()}`,
        assetNo: aNo.trim(),
        name: aName.trim(),
        category: aCat,
        qty: Math.max(1, Number(aQty) || 1),
        purchaseDate: aDate || today(),
        purchasePrice: Math.max(0, Number(aPrice) || 0),
        supplier: aSupplier.trim() || undefined,
        serialNo: aSerial.trim() || undefined,
        warranty: aWarranty.trim() || undefined,
        location: aLocation.trim() || 'Hostel',
        condition: aCond,
        status: aStatus,
        receiptNote: aReceipt.trim() || undefined,
        photo: aPhoto || undefined,
        history: [
          ...(editingAsset?.history || []),
          {
            at: nowIso,
            by: 'Administrator',
            event: editingAsset ? `Updated (${aStatus}, ${aLocation})` : 'Registered asset',
            note: aEventNote.trim() || undefined,
          },
        ],
      };
      const idx = d.assets.findIndex((x) => x.id === record.id);
      if (idx >= 0) d.assets[idx] = record;
      else d.assets.unshift(record);
    });
    if (ok) {
      setAssetModalOpen(false);
      notify(editingAsset ? 'Asset updated with history log.' : 'Asset added to register.', 'success');
    }
  };

  // ---- 4 & 5. Consumable Stock & Movements State ----
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cCat, setCCat] = useState('Cleaning materials');
  const [cUnit, setCUnit] = useState('Units');
  const [cOpening, setCOpening] = useState('0');
  const [cThreshold, setCThreshold] = useState('5');

  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<ConsumableItem | null>(null);
  const [moveType, setMoveType] = useState<StockMovementType>('Purchase');
  const [moveQty, setMoveQty] = useState('1');
  const [moveNote, setMoveNote] = useState('');

  const handleAddConsumable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    const openQty = Math.max(0, Number(cOpening) || 0);
    const id = `cns_${uid()}`;
    const ok = updateState((d) => {
      if (!d.consumables) d.consumables = [];
      if (!d.stockMovements) d.stockMovements = [];
      d.consumables.unshift({
        id,
        name: cName.trim(),
        category: cCat,
        unit: cUnit.trim() || 'Units',
        openingStock: openQty,
        currentStock: openQty,
        reorderThreshold: Math.max(0, Number(cThreshold) || 0),
        updatedAt: today(),
      });
      if (openQty > 0) {
        d.stockMovements.unshift({
          id: `mov_${uid()}`,
          consumableId: id,
          itemName: cName.trim(),
          date: today(),
          type: 'Received',
          qtyDelta: openQty,
          balanceAfter: openQty,
          note: 'Opening stock balance',
          recordedBy: 'Administrator',
        });
      }
    });
    if (ok) {
      setStockModalOpen(false);
      setCName('');
      notify('Consumable item added.', 'success');
    }
  };

  const handleRecordMovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget) return;
    const qtyNum = Number(moveQty);
    if (!qtyNum || (moveType !== 'Adjustment' && qtyNum <= 0)) {
      notify('Enter a valid non-zero quantity.', 'error');
      return;
    }
    const delta =
      moveType === 'Issued'
        ? -Math.abs(qtyNum)
        : moveType === 'Adjustment'
          ? qtyNum
          : Math.abs(qtyNum);
    const nextBalance = Math.max(0, Number(moveTarget.currentStock) + delta);

    const ok = updateState((d) => {
      const target = (d.consumables || []).find((x) => x.id === moveTarget.id);
      if (!target) return;
      target.currentStock = nextBalance;
      target.updatedAt = today();
      if (!d.stockMovements) d.stockMovements = [];
      d.stockMovements.unshift({
        id: `mov_${uid()}`,
        consumableId: target.id,
        itemName: target.name,
        date: today(),
        type: moveType,
        qtyDelta: delta,
        balanceAfter: nextBalance,
        note: moveNote.trim() || `${moveType} recorded`,
        recordedBy: 'Administrator',
      });
      d.log.push({
        t: new Date().toISOString(),
        m: `Stock ${moveType}: ${target.name} (${delta > 0 ? `+${delta}` : delta} ${target.unit}) → Balance ${nextBalance}`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    if (ok) {
      setMoveModalOpen(false);
      setMoveTarget(null);
      setMoveNote('');
      notify('Stock movement recorded.', 'success');
    }
  };

  // ---- 6. Maintenance Modal ----
  const [maintModalOpen, setMaintModalOpen] = useState(false);
  const [mTitle, setMTitle] = useState('');
  const [mRoomId, setMRoomId] = useState('');
  const [mCat, setMCat] = useState('Plumbing / Water');
  const [mPrio, setMPrio] = useState<MaintenancePriority>('Medium');
  const [mDesc, setMDesc] = useState('');
  const [mWearTear, setMWearTear] = useState(false);

  const handleAddMaintenance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || !mDesc.trim()) return;
    const ok = updateState((d) => {
      if (!d.maintenanceTasks) d.maintenanceTasks = [];
      d.maintenanceTasks.unshift({
        id: `mnt_${uid()}`,
        title: mTitle.trim(),
        category: mCat,
        roomId: mRoomId || undefined,
        reportedBy: 'admin',
        priority: mPrio,
        status: 'Open',
        description: mDesc.trim(),
        wearAndTear: mWearTear,
        createdAt: today(),
        updatedAt: today(),
      });
    });
    if (ok) {
      setMaintModalOpen(false);
      setMTitle('');
      setMDesc('');
      notify('Maintenance task recorded.', 'success');
    }
  };

  const updateTaskStatus = (task: MaintenanceTask, status: MaintenanceStatus) => {
    updateState((d) => {
      const target = (d.maintenanceTasks || []).find((x) => x.id === task.id);
      if (target) {
        target.status = status;
        target.updatedAt = today();
      }
    });
    notify(`Task updated to ${status}.`, 'info');
  };

  return (
    <div className="space-y-6 animate-view-in">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Submitted inspections"
          value={String(inspections.length)}
          meta={`${inspections.filter((i) => i.status !== 'Resolved').length} awaiting/in review`}
          icon={<ClipboardCheck className="w-4 h-4" />}
          onClick={() => setSubTab('inspections')}
        />
        <StatCard
          label="Registered assets"
          value={String(assets.length)}
          meta={`${assets.filter((a) => a.status === 'In Repair' || a.status === 'Missing').length} in repair/missing`}
          icon={<Package className="w-4 h-4" />}
          onClick={() => setSubTab('assets')}
        />
        <StatCard
          label="Low-stock alerts"
          value={String(lowStockCount)}
          meta={`${consumables.length} consumables tracked`}
          tone={lowStockCount > 0 ? 'amber' : 'green'}
          icon={<Boxes className="w-4 h-4" />}
          onClick={() => setSubTab('consumables')}
        />
        <StatCard
          label="Open maintenance"
          value={String(tasks.filter((t) => t.status === 'Open' || t.status === 'In Progress').length)}
          meta={`${tasks.length} total tasks`}
          icon={<Wrench className="w-4 h-4" />}
          onClick={() => setSubTab('maintenance')}
        />
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['inspections', `Inspections & check-out (${inspections.length})`, <ClipboardCheck key="i" className="w-3.5 h-3.5" />],
            ['templates', `Room templates (${templates.length})`, <Edit3 key="t" className="w-3.5 h-3.5" />],
            ['assets', `General assets (${assets.length})`, <Package key="a" className="w-3.5 h-3.5" />],
            ['consumables', `Consumable stock (${consumables.length})`, <Boxes key="c" className="w-3.5 h-3.5" />],
            ['movements', `Stock movements (${movements.length})`, <ArrowUpDown key="m" className="w-3.5 h-3.5" />],
            ['maintenance', `Maintenance (${tasks.length})`, <Wrench key="w" className="w-3.5 h-3.5" />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              subTab === id
                ? 'bg-[var(--ui-accent)] text-white'
                : 'bg-[var(--ui-surface)] border border-[var(--ui-border)] text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: INSPECTIONS & CHECK-OUT COMPARISON */}
      {subTab === 'inspections' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] px-4 py-2.5 text-xs text-[#7D5E23] dark:text-[#F4C46B]">
            Inventory discrepancies <b>never automatically create financial charges</b>. To charge a resident for confirmed damage, click{' '}
            <b>Refer to Damage Charge Approval</b> to open the official accounting workflow.
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'All inspections'],
                ['check_in', 'Check-in'],
                ['check_out', 'Check-out'],
                ['issues', 'With discrepancies'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setInspectFilter(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  inspectFilter === k
                    ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] border border-[var(--ui-accent)]'
                    : 'bg-[var(--ui-surface)] border border-[var(--ui-border)] text-[var(--ui-muted)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {filteredInspections.length === 0 ? (
            <EmptyState
              title="No room inspections recorded yet"
              description="Residents can submit room Check-In and Check-Out checklists from their portal after room allocation."
            />
          ) : (
            <div className="space-y-3">
              {filteredInspections.map((insp) => {
                const res = state.students.find((s) => s.id === insp.sid);
                const rm = state.rooms.find((r) => r.id === insp.roomId);
                const issuesCount = insp.items.filter(
                  (i) => i.declaration === 'Present but damaged' || i.declaration === 'Missing'
                ).length;
                return (
                  <div
                    key={insp.id}
                    className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--ui-heading)]">
                          {res?.name || insp.sid} · {rm?.name || insp.roomId}
                        </span>
                        <StatusLabel tone={insp.type === 'check_out' ? 'amber' : 'teal'}>
                          {insp.type === 'check_out' ? 'Check-Out' : 'Check-In'}
                        </StatusLabel>
                        <StatusLabel
                          tone={
                            issuesCount > 0 && insp.status !== 'Resolved'
                              ? 'red'
                              : insp.status === 'Resolved'
                                ? 'green'
                                : 'neutral'
                          }
                        >
                          {issuesCount > 0
                            ? `${issuesCount} issue(s) · ${insp.status}`
                            : insp.status}
                        </StatusLabel>
                      </div>
                      <div className="text-xs text-[var(--ui-muted)]">
                        Submitted {insp.submittedAt.slice(0, 16).replace('T', ' ')} ·{' '}
                        {insp.items.length} item(s) inspected
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setReviewingInspectionId(insp.id)}
                    >
                      Review &amp; compare
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: ROOM INVENTORY TEMPLATES */}
      {subTab === 'templates' && (
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeTemplate?.id || ''}
                onChange={(e) => setSelectedTplId(e.target.value)}
                className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-2 text-xs font-medium"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.items.filter((i) => i.active).length} active items)
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                <select
                  value={newTplRoomId}
                  onChange={(e) => setNewTplRoomId(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-2 text-xs"
                >
                  <option value="">Create room-specific template...</option>
                  {state.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                {newTplRoomId && (
                  <Button variant="secondary" size="sm" onClick={handleCreateRoomTemplate}>
                    Create
                  </Button>
                )}
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingTplItem(null);
                setItemName('');
                setItemDesc('');
                setItemQty('1');
                setItemCond('Good');
                setItemMandatory(true);
                setItemPhoto('');
                setItemModalOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" /> Add room item
            </Button>
          </div>

          <p className="text-xs text-[var(--ui-muted)]">
            Removing an item from a template marks it inactive for future inspections without deleting historical check-in or check-out records.
          </p>

          <div className="divide-y divide-[var(--ui-border)]">
            {(activeTemplate?.items || []).map((item) => (
              <div
                key={item.id}
                className={`py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  item.active ? '' : 'opacity-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.photo && (
                    <img
                      src={item.photo}
                      alt={item.name}
                      className="w-10 h-10 rounded-lg object-cover border border-[var(--ui-border)]"
                    />
                  )}
                  <div>
                    <div className="font-semibold text-sm text-[var(--ui-heading)]">
                      {item.name}{' '}
                      <span className="font-mono text-xs text-[var(--ui-muted)]">
                        × {item.expectedQty}
                      </span>
                    </div>
                    <div className="text-[var(--ui-muted)]">
                      Condition: {item.condition} ·{' '}
                      {item.mandatory ? 'Mandatory' : 'Optional'}
                      {item.description ? ` · ${item.description}` : ''}
                      {!item.active ? ' · Removed from future templates' : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditingTplItem(item);
                      setItemName(item.name);
                      setItemDesc(item.description || '');
                      setItemQty(String(item.expectedQty));
                      setItemCond(item.condition);
                      setItemMandatory(item.mandatory);
                      setItemPhoto(item.photo || '');
                      setItemModalOpen(true);
                    }}
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      updateState((d) => {
                        const tpl = ensureTemplateSaved(d, activeTemplate.id);
                        const target = tpl.items.find((x) => x.id === item.id);
                        if (target) {
                          target.active = !target.active;
                          tpl.updatedAt = today();
                        }
                      });
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {item.active ? 'Remove from future' : 'Restore'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: GENERAL ASSETS */}
      {subTab === 'assets' && (
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                General hostel asset register
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                Track hostel equipment, purchase prices, warranties, transfers, repairs, missing items, and disposal history.
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={() => openAssetModal()}>
              <Plus className="w-3.5 h-3.5" /> Register asset
            </Button>
          </div>

          {assets.length === 0 ? (
            <EmptyState
              title="No assets registered"
              description="Add solar inverters, water tanks, refrigerators, beds, printers, or tools to track warranty and maintenance history."
            />
          ) : (
            <div className="divide-y divide-[var(--ui-border)]">
              {assets.map((a) => (
                <div key={a.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                  <div className="flex items-start gap-3">
                    {a.photo && (
                      <img
                        src={a.photo}
                        alt={a.name}
                        className="w-12 h-12 rounded-lg object-cover border border-[var(--ui-border)]"
                      />
                    )}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[var(--ui-accent)]">{a.assetNo}</span>
                        <span className="font-semibold text-sm text-[var(--ui-heading)]">
                          {a.name} (×{a.qty})
                        </span>
                        <StatusLabel
                          tone={
                            a.status === 'Active'
                              ? 'green'
                              : a.status === 'In Repair'
                                ? 'amber'
                                : 'red'
                          }
                        >
                          {a.status}
                        </StatusLabel>
                      </div>
                      <div className="text-[var(--ui-muted)]">
                        {a.category} · Location: <b>{a.location}</b> · Condition: {a.condition}
                        {a.serialNo ? ` · S/N: ${a.serialNo}` : ''}
                        {a.warranty ? ` · Warranty: ${a.warranty}` : ''}
                      </div>
                      <div className="text-[var(--ui-subtle)]">
                        Purchased {a.purchaseDate} · {fmtMoney(a.purchasePrice, cur)}
                        {a.supplier ? ` from ${a.supplier}` : ''}
                        {a.receiptNote ? ` · Receipt: ${a.receiptNote}` : ''}
                      </div>
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => openAssetModal(a)}>
                    <Edit3 className="w-3.5 h-3.5" /> Update / transfer
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: CONSUMABLE STOCK */}
      {subTab === 'consumables' && (
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Consumable stock levels
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                Track detergents, cleaning materials, light bulbs, toiletries, and reorder alerts.
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={() => setStockModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Add consumable item
            </Button>
          </div>

          {consumables.length === 0 ? (
            <EmptyState
              title="No consumable items added yet"
              description="Add cleaning materials, bulbs, or toiletries to track issues and low-stock thresholds."
            />
          ) : (
            <div className="divide-y divide-[var(--ui-border)]">
              {consumables.map((c) => {
                const low = isLowStock(c);
                return (
                  <div
                    key={c.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--ui-heading)]">
                          {c.name}
                        </span>
                        <StatusLabel tone={low ? 'red' : 'green'}>
                          {low ? 'Low stock' : 'In stock'}
                        </StatusLabel>
                      </div>
                      <div className="text-[var(--ui-muted)]">
                        {c.category} · Remaining: <b>{c.currentStock} {c.unit}</b> · Reorder threshold: {c.reorderThreshold} {c.unit}
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setMoveTarget(c);
                        setMoveType('Purchase');
                        setMoveQty('1');
                        setMoveNote('');
                        setMoveModalOpen(true);
                      }}
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" /> Record movement
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: STOCK MOVEMENTS */}
      {subTab === 'movements' && (
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
            Consumable stock movement audit trail
          </h3>
          {movements.length === 0 ? (
            <EmptyState
              title="No stock movements recorded"
              description="Every purchase, receipt, stock issue, and inventory adjustment appears here with balance after transaction."
            />
          ) : (
            <div className="divide-y divide-[var(--ui-border)] text-xs">
              {movements.map((m) => (
                <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[var(--ui-heading)]">{m.itemName}</span> ·{' '}
                    <StatusLabel
                      tone={m.qtyDelta >= 0 ? 'green' : 'amber'}
                    >
                      {m.type} ({m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta})
                    </StatusLabel>
                    <div className="text-[var(--ui-muted)] mt-0.5">
                      {m.date} · {m.note} · By {m.recordedBy}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-[var(--ui-heading)]">
                    Bal: {m.balanceAfter}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 6: MAINTENANCE TASKS */}
      {subTab === 'maintenance' && (
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Maintenance register &amp; resident repair requests
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                Normal wear-and-tear repairs are logged cleanly separately from attributable damage charges.
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={() => setMaintModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> New maintenance task
            </Button>
          </div>

          {tasks.length === 0 ? (
            <EmptyState
              title="No maintenance tasks open"
              description="Residents can submit maintenance requests from their portal or you can log tasks directly."
            />
          ) : (
            <div className="divide-y divide-[var(--ui-border)] text-xs">
              {tasks.map((t) => {
                const rm = t.roomId ? state.rooms.find((r) => r.id === t.roomId) : null;
                const res = t.sid ? state.students.find((s) => s.id === t.sid) : null;
                return (
                  <div key={t.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-[220px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-sm text-[var(--ui-heading)]">
                          {t.title}
                        </span>
                        <StatusLabel
                          tone={
                            t.status === 'Completed'
                              ? 'green'
                              : t.status === 'In Progress'
                                ? 'teal'
                                : 'amber'
                          }
                        >
                          {t.status}
                        </StatusLabel>
                        <StatusLabel tone={t.priority === 'Urgent' || t.priority === 'High' ? 'red' : 'neutral'}>
                          {t.priority}
                        </StatusLabel>
                        {t.wearAndTear && <StatusLabel tone="neutral">Wear &amp; tear</StatusLabel>}
                      </div>
                      <p className="text-[var(--ui-muted)]">{t.description}</p>
                      <div className="text-[11px] text-[var(--ui-subtle)]">
                        {rm ? rm.name : 'General Hostel'}
                        {res ? ` · Resident: ${res.name}` : ''} · Reported by {t.reportedBy} ·{' '}
                        {t.createdAt}
                      </div>
                    </div>
                    <select
                      value={t.status}
                      onChange={(e) => updateTaskStatus(t, e.target.value as MaintenanceStatus)}
                      className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs"
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Deferred">Deferred</option>
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: Inspection Review & Check-Out Comparison */}
      <Modal
        open={Boolean(reviewingInspection)}
        onClose={() => setReviewingInspectionId(null)}
        title={
          reviewingInspection
            ? `${reviewingInspection.type === 'check_out' ? 'Check-out comparison' : 'Check-in inventory review'}`
            : 'Inspection review'
        }
        subtitle="Decisions are logged with full history. Refer justified damage to the approved Damage Charge workflow."
        maxWidth="max-w-3xl"
      >
        {reviewingInspection && (() => {
          const res = state.students.find((s) => s.id === reviewingInspection.sid);
          const rm = state.rooms.find((r) => r.id === reviewingInspection.roomId);
          const matchingCheckIn =
            reviewingInspection.type === 'check_out'
              ? inspections.find(
                  (i) =>
                    i.sid === reviewingInspection.sid &&
                    i.roomId === reviewingInspection.roomId &&
                    i.type === 'check_in'
                )
              : undefined;
          const comparison =
            reviewingInspection.type === 'check_out'
              ? compareCheckInAndCheckOut(matchingCheckIn, reviewingInspection)
              : [];

          return (
            <div className="space-y-4">
              <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  Resident: <b>{res?.name || reviewingInspection.sid}</b> · Room:{' '}
                  <b>{rm?.name || reviewingInspection.roomId}</b>
                </div>
                <div>Submitted: {reviewingInspection.submittedAt.slice(0, 10)}</div>
              </div>

              {reviewingInspection.type === 'check_out' && (
                <div className="rounded-lg border border-[var(--ui-border)] p-3 space-y-2 text-xs">
                  <div className="font-semibold text-[var(--ui-heading)]">
                    Check-In vs Check-Out Comparison{' '}
                    {matchingCheckIn
                      ? `(against Check-In on ${matchingCheckIn.submittedAt.slice(0, 10)})`
                      : '(no prior Check-In checklist on file)'}
                  </div>
                  <div className="divide-y divide-[var(--ui-border)]">
                    {comparison.map((row) => (
                      <div key={row.itemId} className="py-1.5 flex flex-wrap justify-between gap-2">
                        <span>{row.itemName}</span>
                        <span>
                          In: <b>{row.checkInDeclaration}</b> → Out: <b>{row.checkOutDeclaration}</b>{' '}
                          {row.deltaStatus === 'new_damage' && (
                            <StatusLabel tone="red">New damage</StatusLabel>
                          )}
                          {row.deltaStatus === 'missing_at_checkout' && (
                            <StatusLabel tone="red">Newly missing</StatusLabel>
                          )}
                          {row.deltaStatus === 'already_noted_at_checkin' && (
                            <StatusLabel tone="neutral">Pre-existing at check-in</StatusLabel>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="divide-y divide-[var(--ui-border)]">
                {reviewingInspection.items.map((item) => {
                  const isIssue =
                    item.declaration === 'Present but damaged' ||
                    item.declaration === 'Missing';
                  const noteVal = reviewItemNote[item.itemId] ?? '';
                  return (
                    <div key={item.itemId} className="py-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-sm text-[var(--ui-heading)]">
                            {item.itemName}
                          </span>{' '}
                          <span className="text-[var(--ui-muted)]">
                            (Expected ×{item.expectedQty}, {item.expectedCondition})
                          </span>
                        </div>
                        <StatusLabel
                          tone={
                            isIssue
                              ? 'red'
                              : item.declaration === 'Present and satisfactory'
                                ? 'green'
                                : 'neutral'
                          }
                        >
                          {item.declaration}
                        </StatusLabel>
                      </div>
                      {item.comment && (
                        <div className="text-[var(--ui-muted)]">
                          Resident comment: “{item.comment}”
                        </div>
                      )}
                      {item.photo && (
                        <img
                          src={item.photo}
                          alt={item.itemName}
                          className="max-h-36 rounded-lg border border-[var(--ui-border)]"
                        />
                      )}
                      {item.reviewAction && (
                        <div className="rounded bg-[var(--ui-accent-soft)] px-2.5 py-1.5 text-[11px] text-[var(--ui-heading)]">
                          Admin decision: <b>{item.reviewAction}</b>
                          {item.reviewNote ? ` — ${item.reviewNote}` : ''}
                        </div>
                      )}

                      {isIssue && (
                        <div className="space-y-2 pt-1">
                          <input
                            value={noteVal}
                            onChange={(e) =>
                              setReviewItemNote({ ...reviewItemNote, [item.itemId]: e.target.value })
                            }
                            placeholder="Optional admin note (required to ignore discrepancy)"
                            className={inputCls}
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                'Accepted discrepancy',
                                'Clarification requested',
                                'Physical inspection arranged',
                                'Item replaced',
                                'Maintenance created',
                                'Template corrected',
                                'Ignored with reason',
                              ] as DiscrepancyAction[]
                            ).map((act) => (
                              <Button
                                key={act}
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  applyDiscrepancyDecision(
                                    reviewingInspection,
                                    item.itemId,
                                    act,
                                    noteVal
                                  )
                                }
                              >
                                {act}
                              </Button>
                            ))}
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => {
                                applyDiscrepancyDecision(
                                  reviewingInspection,
                                  item.itemId,
                                  'Referred to damage approval',
                                  noteVal || `Referred to Damage Charge workflow (${item.itemName})`
                                );
                                setReviewingInspectionId(null);
                                onReferToDamage(
                                  reviewingInspection.sid,
                                  `${rm?.name || reviewingInspection.roomId} — ${item.itemName} (${item.declaration})`,
                                  `From ${reviewingInspection.type.replace('_', '-')} inspection (${reviewingInspection.submittedAt.slice(0, 10)}): ${item.comment || noteVal || 'Verified room discrepancy'}`
                                );
                              }}
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              Refer to Damage Charge Approval
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* MODAL: Add / Edit Room Template Item */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingTplItem ? 'Edit template item' : 'Add room inventory item'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveTemplateItem} className="space-y-3">
          <Field label="Item name *">
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Study desk, Mattress, Wardrobe"
              className={inputCls}
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expected quantity">
              <input
                type="number"
                min="1"
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Expected condition">
              <select
                value={itemCond}
                onChange={(e) => setItemCond(e.target.value as InventoryItemCondition)}
                className={inputCls}
              >
                <option value="New">New</option>
                <option value="Good">Good</option>
                <option value="Fair">Fair</option>
                <option value="Damaged">Damaged</option>
                <option value="Needs Replacement">Needs Replacement</option>
              </select>
            </Field>
          </div>
          <Field label="Description / specification">
            <input
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              placeholder="Optional colour, size, or lock details"
              className={inputCls}
            />
          </Field>
          <Field label="Reference photograph (optional)">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-accent)] cursor-pointer">
              <Camera className="w-4 h-4" /> Upload photo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setItemPhoto(await compressPhotoFile(f));
                }}
              />
            </label>
            {itemPhoto && (
              <img
                src={itemPhoto}
                alt="Preview"
                className="mt-2 max-h-28 rounded border border-[var(--ui-border)]"
              />
            )}
          </Field>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={itemMandatory}
              onChange={(e) => setItemMandatory(e.target.checked)}
            />
            Mandatory item during resident check-in / check-out
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setItemModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save item
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Register / Update General Asset */}
      <Modal
        open={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        title={editingAsset ? `Update asset ${editingAsset.assetNo}` : 'Register hostel asset'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveAsset} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Asset ID number *">
              <input value={aNo} onChange={(e) => setANo(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="Asset name *">
              <input value={aName} onChange={(e) => setAName(e.target.value)} className={inputCls} required />
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Category">
              <input value={aCat} onChange={(e) => setACat(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Quantity">
              <input type="number" min="1" value={aQty} onChange={(e) => setAQty(e.target.value)} className={inputCls} />
            </Field>
            <Field label={`Purchase price (${cur})`}>
              <input type="number" min="0" value={aPrice} onChange={(e) => setAPrice(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Purchase date">
              <input type="date" value={aDate} onChange={(e) => setADate(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Supplier">
              <input value={aSupplier} onChange={(e) => setASupplier(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Serial number">
              <input value={aSerial} onChange={(e) => setASerial(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Warranty details">
              <input value={aWarranty} onChange={(e) => setAWarranty(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Location">
              <input value={aLocation} onChange={(e) => setALocation(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Condition">
              <select
                value={aCond}
                onChange={(e) => setACond(e.target.value as InventoryItemCondition)}
                className={inputCls}
              >
                <option value="New">New</option>
                <option value="Good">Good</option>
                <option value="Fair">Fair</option>
                <option value="Damaged">Damaged</option>
                <option value="Needs Replacement">Needs Replacement</option>
              </select>
            </Field>
            <Field label="Status">
              <select
                value={aStatus}
                onChange={(e) => setAStatus(e.target.value as HostelAssetStatus)}
                className={inputCls}
              >
                <option value="Active">Active</option>
                <option value="In Repair">In Repair</option>
                <option value="Transferred">Transferred</option>
                <option value="Missing">Missing</option>
                <option value="Disposed">Disposed</option>
              </select>
            </Field>
          </div>
          <Field label="Purchase receipt reference / photo note">
            <input
              value={aReceipt}
              onChange={(e) => setAReceipt(e.target.value)}
              placeholder="e.g. Inv #INV-2026-041"
              className={inputCls}
            />
          </Field>
          <Field label="Photo (optional)">
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setAPhoto(await compressPhotoFile(f));
              }}
              className={inputCls}
            />
          </Field>
          {editingAsset && (
            <Field label="Transfer / repair / status note">
              <input
                value={aEventNote}
                onChange={(e) => setAEventNote(e.target.value)}
                placeholder="Reason for status or location change"
                className={inputCls}
              />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setAssetModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save asset
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Add Consumable */}
      <Modal
        open={stockModalOpen}
        onClose={() => setStockModalOpen(false)}
        title="Add consumable supply"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddConsumable} className="space-y-3">
          <Field label="Supply name *">
            <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="e.g. Floor detergent, LED Bulb 12W" className={inputCls} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <select value={cCat} onChange={(e) => setCCat(e.target.value)} className={inputCls}>
                <option>Cleaning materials</option>
                <option>Detergents</option>
                <option>Light bulbs</option>
                <option>Toiletries</option>
                <option>Other supplies</option>
              </select>
            </Field>
            <Field label="Unit">
              <input value={cUnit} onChange={(e) => setCUnit(e.target.value)} placeholder="Litres, Packs, Pieces" className={inputCls} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Opening stock">
              <input type="number" min="0" value={cOpening} onChange={(e) => setCOpening(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Low-stock reorder threshold">
              <input type="number" min="0" value={cThreshold} onChange={(e) => setCThreshold(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setStockModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save consumable</Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Stock Movement */}
      <Modal
        open={moveModalOpen && Boolean(moveTarget)}
        onClose={() => setMoveModalOpen(false)}
        title={`Record stock movement · ${moveTarget?.name || ''}`}
        subtitle={`Current remaining stock: ${moveTarget?.currentStock || 0} ${moveTarget?.unit || ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRecordMovement} className="space-y-3">
          <Field label="Movement type">
            <select
              value={moveType}
              onChange={(e) => setMoveType(e.target.value as StockMovementType)}
              className={inputCls}
            >
              <option value="Purchase">Purchase (+)</option>
              <option value="Received">Stock received (+)</option>
              <option value="Issued">Stock issued (-)</option>
              <option value="Adjustment">Manual count adjustment (+/-)</option>
            </select>
          </Field>
          <Field label={moveType === 'Adjustment' ? 'Quantity delta (+ or -)' : 'Quantity'}>
            <input
              type="number"
              value={moveQty}
              onChange={(e) => setMoveQty(e.target.value)}
              className={inputCls}
              required
            />
          </Field>
          <Field label="Note / destination *">
            <input
              value={moveNote}
              onChange={(e) => setMoveNote(e.target.value)}
              placeholder="e.g. Issued to cleaning staff or Receipt #104"
              className={inputCls}
              required
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setMoveModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Record movement</Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: New Maintenance Task */}
      <Modal
        open={maintModalOpen}
        onClose={() => setMaintModalOpen(false)}
        title="Log maintenance task"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddMaintenance} className="space-y-3">
          <Field label="Task title *">
            <input value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="e.g. Leaking tap in Shower 2" className={inputCls} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Room (optional)">
              <select value={mRoomId} onChange={(e) => setMRoomId(e.target.value)} className={inputCls}>
                <option value="">General hostel area</option>
                {state.rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Priority">
              <select value={mPrio} onChange={(e) => setMPrio(e.target.value as MaintenancePriority)} className={inputCls}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </Field>
          </div>
          <Field label="Category">
            <input value={mCat} onChange={(e) => setMCat(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Description *">
            <textarea rows={3} value={mDesc} onChange={(e) => setMDesc(e.target.value)} className={inputCls} required />
          </Field>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={mWearTear} onChange={(e) => setMWearTear(e.target.checked)} />
            Normal wear and tear (not attributable to resident damage)
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setMaintModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create task</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
