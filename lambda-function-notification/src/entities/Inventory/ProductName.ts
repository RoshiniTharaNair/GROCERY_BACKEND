import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, Index, Check
} from 'typeorm';
import { Family } from '../Family/Family';
import { NumericTransformer } from '../_utils/NumericTransformer';

const numTransformer = {
  to: (v?: number | null) => v,
  from: (v?: string | null) => (v == null ? null : Number(v)),
};

export type UnitHints = {
  grams_per_tsp?: number;     // powders: g per tsp
  grams_per_tbsp?: number;    // powders: g per tbsp
  density_g_per_ml?: number;  // liquids: g per ml
  piece_weight_g?: number;    // produce: grams per piece
  tsp_ml?: number;            // optional: tsp volume override (default ~5ml)
  tbsp_ml?: number;           // optional: tbsp volume override (default ~15ml)
  normalized?: 'gram' | 'ml' | 'kcal' | 'serving';
};




@Entity({ name: 'product_names' })
@Index('uq_pn_family_canonical', ['familyId', 'canonicalName'], { unique: true })
@Check(`("low_stock_qty" IS NULL AND "low_stock_unit" IS NULL)
     OR ("low_stock_qty" IS NOT NULL AND "low_stock_unit" IS NOT NULL)`)
@Check(`"low_stock_qty" IS NULL OR "low_stock_qty" >= 0`)
@Check(`"waste_count" >= 0`)
@Check(`"wasted_qty_base" >= 0`)
export class ProductName {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'family_id' })
  family!: Family;

  @Column({ name: 'family_id' })
  familyId!: number;

  /** lowercase normalized e.g. "whole milk" */
  @Column({ name: 'canonical_name', type: 'varchar', length: 255 })
  canonicalName!: string;

  /** display label e.g. "Whole Milk" */
  @Column({ name: 'display_name', type: 'varchar', length: 255 })
  displayName!: string;

  @Column({ name: 'category', type: 'varchar', length: 50, nullable: true })
  category?: string | null;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl?: string | null;

  @Column({ name: 'default_unit', type: 'varchar', length: 50, nullable: true })
  defaultUnit?: string | null;

  @Column({ name: 'tags_json', type: 'jsonb', default: () => `'[]'::jsonb` })
  tagsJson!: string[];

@Column({ name: 'unit_hints', type: 'jsonb', default: () => `'{}'::jsonb` })
unitHints!: UnitHints;
  /**
* Low stock threshold for this product name.
* When set, alert if total available falls below (qty in given unit).
*/
  @Column({ name: 'low_stock_qty', type: 'numeric', precision: 12, scale: 3, nullable: true })
  lowStockQty?: string | null; // Postgres numeric maps to string in TypeORM (avoid precision loss)

  @Column({ name: 'low_stock_unit', type: 'varchar', length: 16, nullable: true })
  lowStockUnit?: string | null; // e.g., "g","kg","ml","l","piece","pack"

  @Column({ name: 'waste_count', type: 'int', default: 0 })
  wasteCount!: number; // # of WASTE events for this product name

  @Column({
    name: 'wasted_qty_base',
    type: 'numeric',
    precision: 14,
    scale: 3,
    default: 0,
    transformer: NumericTransformer,   // keeps JS <-> PG numeric sane
  })
  wastedQtyBase!: number; // sum of wasted quantity in base units

  @Column({ name: 'last_wasted_at', type: 'timestamptz', nullable: true })
  lastWastedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @Index('idx_pn_deleted_at')
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
