export interface MaterialItem {
  id: string;
  code: string;
  name: string;
  categoryCode: string;
  categoryName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  minThreshold: number;
  rackLocation?: string;
  updatedAt: string;
}

export type MovementType =
  | 'manual_edit'
  | 'stock_in'
  | 'stock_out'
  | 'excel_stocktake'
  | 'item_created';

export interface InventoryMovement {
  id: string;
  timestamp: string;
  type: MovementType;
  itemCode: string;
  itemName: string;
  unit: string;
  previousQty: number;
  newQty: number;
  previousPrice: number;
  newPrice: number;
  note: string;
  batchName?: string;
}

export interface ParsedExcelRow {
  code: string;
  name: string;
  unit: string;
  categoryCode?: string;
  categoryName?: string;
  quantity: number;
  unitPrice?: number;
}

export interface ExcelDiffRow {
  code: string;
  name: string;
  unit: string;
  categoryCode: string;
  categoryName: string;
  excelQty: number;
  excelPrice?: number;
  existingItem?: MaterialItem;
  status: 'changed' | 'unchanged' | 'new';
  qtyDelta: number;
  selected: boolean;
}

export type AppTab = 'inventory' | 'stocktake' | 'movements' | 'tools';
