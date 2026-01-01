// src/entities/MealPlan/MealPlanItem.ts
import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, Index, Check
} from 'typeorm';
import { Family } from '../Family/Family';
import { MealPlanDay } from './MealPlanDay';
import { MealPlanSlot } from './MealPlanSlot';
import { ProductName } from '../Inventory/ProductName';
import { Recipe } from '../Recipe';
import { User } from '../User/User';
import { NumericTransformer } from '../_utils/NumericTransformer';

export type MealPlanItemKind = 'recipe' | 'product';
export type MealPlanItemStatus = 'scheduled' | 'consumed' | 'skipped';

@Entity({ name: 'meal_plan_items' })
@Index('idx_mpi_family_day', ['familyId', 'planDate'])
@Index('idx_mpi_slot', ['slotId'])
@Check('chk_mpi_servings_pos_or_null', `"servings" IS NULL OR "servings" > 0`)
@Check('chk_mpi_kind_enum', `("kind" IN ('recipe','product'))`)
@Check('chk_mpi_status_enum', `("status" IN ('scheduled','consumed','skipped'))`)
@Check(
  'chk_mpi_exactly_one_fk',
  `(CASE WHEN recipe_id IS NOT NULL THEN 1 ELSE 0 END
    + CASE WHEN product_name_id IS NOT NULL THEN 1 ELSE 0 END) = 1`
)
export class MealPlanItem {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'family_id' })
  family!: Family;

  @Column({ name: 'family_id' })
  familyId!: number;

  @ManyToOne(() => MealPlanDay, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'meal_plan_day_id' })
  day!: MealPlanDay;

  @Column({ name: 'meal_plan_day_id' })
  dayId!: number;

  @ManyToOne(() => MealPlanSlot, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'meal_plan_slot_id' })
  slot!: MealPlanSlot;

  @Column({ name: 'meal_plan_slot_id' })
  slotId!: number;

  /** YYYY-MM-DD (naive date) */
  @Column({ name: 'plan_date', type: 'date' })
  planDate!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: MealPlanItemKind;

  @ManyToOne(() => Recipe, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'recipe_id' })
  recipe?: Recipe | null;

  @Column({ name: 'recipe_id', type: 'int', nullable: true })
  recipeId?: number | null;

  @ManyToOne(() => ProductName, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'product_name_id' })
  productName?: ProductName | null;

  @Column({ name: 'product_name_id', type: 'int', nullable: true })
  productNameId?: number | null;

  /** nullable when just scheduled */
  @Column({ name: 'servings', type: 'numeric', nullable: true, transformer: NumericTransformer })
  servings?: number | null;

  /** Optional planned quantity/unit for product-kind */
  @Column({ name: 'planned_qty', type: 'numeric', nullable: true, transformer: NumericTransformer })
  plannedQty?: number | null;

  @Column({ name: 'planned_unit', type: 'varchar', length: 32, nullable: true })
  plannedUnit?: string | null;

  @Column({ name: 'status', type: 'varchar', length: 16, default: 'scheduled' })
  status!: MealPlanItemStatus;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'consumed_by_user_id' })
  consumedBy?: User | null;

  @Column({ name: 'consumed_by_user_id', type: 'int', nullable: true })
  consumedByUserId?: number | null;

  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt?: Date | null;

  @Column({ name: 'notes', type: 'text', nullable: true })
  notes?: string | null;

  @Column({ name: 'nutrition_json', type: 'jsonb', nullable: true })
  nutritionJson?: any | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @Index('idx_mpi_deleted_at')
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
