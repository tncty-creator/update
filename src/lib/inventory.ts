import type {
  ConsumableItem,
  HostelState,
  InspectionItemRecord,
  InventoryInspection,
  RoomInventoryItem,
  RoomInventoryTemplate,
} from '../types';

export const DEFAULT_ROOM_INVENTORY_ITEMS: RoomInventoryItem[] = [
  { id: 'inv_bed', name: 'Bed frame', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_mattress', name: 'Mattress', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_desk', name: 'Student desk', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_chair', name: 'Study chair', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_wardrobe', name: 'Wardrobe / cupboard', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_curtains', name: 'Curtains & rails', expectedQty: 1, condition: 'Good', mandatory: false, active: true },
  { id: 'inv_light', name: 'Ceiling lighting & switch', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_sockets', name: 'Electrical sockets', expectedQty: 2, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_window', name: 'Windows, glass & latches', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
  { id: 'inv_door', name: 'Door, handle & lock', expectedQty: 1, condition: 'Good', mandatory: true, active: true },
];

export function buildDefaultRoomTemplate(updatedAt: string): RoomInventoryTemplate {
  return {
    id: 'tpl_default',
    roomId: 'default',
    name: 'Standard Hostel Room Template',
    items: DEFAULT_ROOM_INVENTORY_ITEMS.map((item) => ({ ...item })),
    updatedAt,
  };
}

export function getTemplateForRoom(
  state: Pick<HostelState, 'inventoryTemplates'>,
  roomId: string
): { templateId: string; templateName: string; items: RoomInventoryItem[] } {
  const list = state.inventoryTemplates || [];
  const specific = list.find((t) => t.roomId === roomId);
  const fallback = list.find((t) => t.roomId === 'default');
  const chosen = specific || fallback;
  if (!chosen) {
    return {
      templateId: 'tpl_default',
      templateName: 'Standard Hostel Room Template',
      items: DEFAULT_ROOM_INVENTORY_ITEMS.filter((i) => i.active),
    };
  }
  return {
    templateId: chosen.id,
    templateName: chosen.name,
    items: chosen.items.filter((i) => i.active),
  };
}

/**
 * Initializes resident checklist items with EVERY item strictly set to 'Unchecked'
 * so the system never pre-marks items as satisfactory.
 */
export function buildBlankInspectionItems(
  items: RoomInventoryItem[]
): InspectionItemRecord[] {
  return items.map((item) => ({
    itemId: item.id,
    itemName: item.name,
    expectedQty: item.expectedQty,
    expectedCondition: item.condition,
    declaration: 'Unchecked',
    comment: '',
    discrepancyFlagged: false,
  }));
}

export interface CheckOutComparisonRow {
  itemId: string;
  itemName: string;
  checkInDeclaration: string;
  checkOutDeclaration: string;
  checkInComment?: string;
  checkOutComment?: string;
  deltaStatus:
    | 'missing_at_checkout'
    | 'new_damage'
    | 'already_noted_at_checkin'
    | 'satisfactory';
}

export function compareCheckInAndCheckOut(
  checkIn: InventoryInspection | undefined,
  checkOut: InventoryInspection
): CheckOutComparisonRow[] {
  const inMap = new Map((checkIn?.items || []).map((i) => [i.itemId, i]));
  return checkOut.items.map((outItem) => {
    const inItem = inMap.get(outItem.itemId);
    const inDecl = inItem?.declaration || 'Not recorded';
    const outDecl = outItem.declaration;
    const preExistingIssue =
      inItem &&
      (inItem.declaration === 'Present but damaged' || inItem.declaration === 'Missing');

    let deltaStatus: CheckOutComparisonRow['deltaStatus'] = 'satisfactory';
    if (outDecl === 'Missing') {
      deltaStatus = preExistingIssue ? 'already_noted_at_checkin' : 'missing_at_checkout';
    } else if (outDecl === 'Present but damaged') {
      deltaStatus = preExistingIssue ? 'already_noted_at_checkin' : 'new_damage';
    }

    return {
      itemId: outItem.itemId,
      itemName: outItem.itemName,
      checkInDeclaration: inDecl,
      checkOutDeclaration: outDecl,
      checkInComment: inItem?.comment,
      checkOutComment: outItem.comment,
      deltaStatus,
    };
  });
}

export function isLowStock(item: ConsumableItem): boolean {
  return Number(item.currentStock) <= Number(item.reorderThreshold);
}

export function compressPhotoFile(file: File, maxDim = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src.slice(0, 60000));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.68);
        resolve(compressed);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
