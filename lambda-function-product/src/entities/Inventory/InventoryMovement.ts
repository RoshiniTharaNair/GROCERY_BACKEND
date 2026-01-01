import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, Index
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { InventoryProduct } from './InventoryProduct';
  import { Recipe } from '../Recipe';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  type MovementReason = 'RESTOCK' | 'ADJUSTMENT' | 'CONSUME' | 'WASTE' | 'DELETE' | 'MANUAL_PURCHASE' | 'OTHER';
  
  @Entity({ name: 'inventory_movements' })
  @Index('idx_movements_family_time', ['familyId', 'createdAt'])
  export class InventoryMovement {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
  
    @Column({ name: 'family_id' })
    familyId!: number;
  
    @ManyToOne(() => InventoryProduct, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'inventory_product_id' })
    inventoryProduct?: InventoryProduct | null;
  
    @Column({ name: 'inventory_product_id', nullable: true })
    inventoryProductId?: number | null;
  
    @ManyToOne(() => Recipe, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'recipe_id' })
    recipe?: Recipe | null;
  
    @Column({ name: 'recipe_id', nullable: true })
    recipeId?: number | null;
  
    /** Negative = consume, Positive = restock — always base units (ml/gram/unit) */
    @Column({ name: 'delta_base_quantity', type: 'numeric', transformer: NumericTransformer })
    deltaBaseQuantity!: number;
  
    @Column({ type: 'varchar', length: 20, default: 'RECIPE' })
    reason!: MovementReason;
  
    @Column({ type: 'text', nullable: true })
    note?: string | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  }
  