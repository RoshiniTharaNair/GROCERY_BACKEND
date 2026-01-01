import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, Index, Check, Unique
} from 'typeorm';
import { Family } from '../Family/Family';
import { User } from '../User/User';
import { Product } from './Product';
import { ProductName } from './ProductName';
import { NumericTransformer } from '../_utils/NumericTransformer';

export type BaseUnit = 'ml' | 'gram' | 'unit';

export type UnitHints = {
  grams_per_tsp?: number;     // powders: g per tsp
  grams_per_tbsp?: number;    // powders: g per tbsp
  density_g_per_ml?: number;  // liquids: g per ml
  piece_weight_g?: number;    // produce: grams per piece
  tsp_ml?: number;            // optional: tsp volume override (default ~5ml)
  tbsp_ml?: number;           // optional: tbsp volume override (default ~15ml)
  normalized?: 'gram' | 'ml' | 'kcal' | 'serving';
};

@Entity({ name: 'inventory_products' })
@Unique('uq_inventory_batch', ['batchId'])
@Index('idx_inventory_family', ['familyId'])
@Index('idx_inventory_fefo', ['familyId', 'productNameId', 'isDepleted', 'expiryDate'])
@Check(`"base_unit" IN ('ml','gram','unit')`)
@Check(`"purchase_cost_total" IS NULL OR "purchase_cost_total" >= 0`)
export class InventoryProduct {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'batch_id', type: 'varchar', length: 50, unique: true })
  batchId!: string;

  @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'family_id' })
  family!: Family;

  @Column({ name: 'family_id' })
  familyId!: number;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'added_by_user_id' })
  addedByUser?: User | null;

  @Column({ name: 'added_by_user_id', nullable: true })
  addedByUserId?: number | null;

  /** Optional backlink to the purchase record that created this batch */
  @ManyToOne(() => Product, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'product_id' })
  product?: Product | null;

  @Column({ name: 'product_id', nullable: true })
  productId?: number | null;

  /** Catalog link (recommended for matching) */
  @ManyToOne(() => ProductName, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'product_name_id' })
  productName?: ProductName | null;

  @Column({ name: 'product_name_id', nullable: true })
  productNameId?: number | null;

  /** Display label kept for quick listing/search */
  @Column({ name: 'product_name', type: 'varchar', length: 255 })
  productNameLabel!: string;

  /** Human-facing quantity + unit (as entered) */
  @Column({ type: 'numeric', transformer: NumericTransformer })
  quantity!: number;

  @Column({ type: 'varchar', length: 50 })
  unit!: string; // e.g., "L", "ml", "kg", "g", "packet", "unit"

  /** Canonical stock in base units for math and FEFO deductions */
  @Column({ name: 'base_quantity', type: 'numeric', transformer: NumericTransformer })
  baseQuantity!: number;

  @Column({ name: 'base_unit', type: 'varchar', length: 10 })
  baseUnit!: BaseUnit;

  /** Optional normalized quantity (e.g., kcal, servings) */
  @Column({ name: 'normalized_quantity', type: 'numeric', nullable: true, transformer: NumericTransformer })
  normalizedQuantity?: number | null;

  @Column({ name: 'normalized_unit', type: 'varchar', length: 50, nullable: true })
  normalizedUnit?: string | null;

  @Column({ type: 'varchar', length: 100, default: 'Pantry' })
  location!: string;

  @Column({ name: 'expiry_date', type: 'date' })
  expiryDate?: string | Date;

  @Column({ name: 'purchase_cost_total', type: 'numeric', nullable: true, transformer: NumericTransformer })
  purchaseCostTotal?: number | null;

  /** Per-batch unit hints (overrides catalog hints when present) */
  @Column({ name: 'batch_unit_hints', type: 'jsonb', nullable: true })
  batchUnitHints?: UnitHints | null;

  /** Recall/notes/metadata */
  @Column({ name: 'is_recalled', type: 'boolean', default: false })
  isRecalled!: boolean;

  @Column({ name: 'recall_reason', type: 'text', nullable: true })
  recallReason?: string | null;

  @Column({ name: 'extended_notes', type: 'text', nullable: true })
  extendedNotes?: string | null;

  @Column({ name: 'ai_estimated_expiry', type: 'date', nullable: true })
  aiEstimatedExpiry?: string | null;

  /** Leftover metadata (optional) */
  @Column({ name: 'is_leftover', type: 'boolean', default: false })
  isLeftover!: boolean;

  @Column({ name: 'leftover_source', type: 'varchar', length: 100, nullable: true })
  leftoverSource?: string | null;

  @Column({ name: 'added_as_leftover_on', type: 'timestamp', nullable: true })
  addedAsLeftoverOn?: Date | null;

  /** Depletion & misc display fields */
  @Column({ name: 'is_depleted', type: 'boolean', default: false })
  isDepleted!: boolean;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl?: string | null;

  @Column({ name: 'source', type: 'varchar', length: 50, nullable: true })
  source?: string | null;

  /** Timestamps & soft-delete */
  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @Index('idx_inventory_deleted_at')
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
