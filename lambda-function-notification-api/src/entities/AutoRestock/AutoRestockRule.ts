// src/entities/AutoRestock/AutoRestockRule.ts
import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, UpdateDateColumn, Index, Check
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { ProductName } from '../Inventory/ProductName';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  export type RestockFreq = 'daily' | 'weekly' | 'monthly' | 'custom';
  
  @Entity({ name: 'auto_restock_rules' })
  @Index('idx_arr_family', ['familyId'])
  @Index('idx_arr_next', ['nextRestockAt'])
  @Index('uq_arr_family_product_active', ['familyId', 'productNameId'], {
    unique: true,
    where: `"deleted_at" IS NULL`
  })
  @Check(`"quantity" > 0`)
  @Check(`"every_days" > 0`)
  @Check(`"dom" IS NULL OR ("dom" BETWEEN 1 AND 31)`)
  @Check(`"dow_mask" IS NULL OR ("dow_mask" BETWEEN 1 AND 127)`)
  export class AutoRestockRule {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
  
    @Column({ name: 'family_id' })
    familyId!: number;
  
    @ManyToOne(() => ProductName, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'product_name_id' })
    productName!: ProductName;
  
    @Column({ name: 'product_name_id' })
    productNameId!: number;
  
    @Column({ type: 'numeric', transformer: NumericTransformer })
    quantity!: number;
  
    @Column({ type: 'varchar', length: 50 })
    unit!: string;
  
    @Column({ name: 'frequency_type', type: 'varchar', length: 16 })
    frequencyType!: RestockFreq;
  
    @Column({ name: 'every_days', type: 'int' })
    everyDays!: number;
  
    @Column({ name: 'dow_mask', type: 'int', nullable: true })
    daysOfWeekMask?: number | null;
  
    @Column({ name: 'dom', type: 'int', nullable: true })
    dayOfMonth?: number | null;
  
    @Column({ name: 'stocked_up', type: 'boolean', default: true })
    stockedUp!: boolean;
  
    @Column({ name: 'is_active', type: 'boolean', default: true })
    isActive!: boolean;
  
    @Column({ name: 'target_location', type: 'varchar', length: 100, default: 'AutoRestock' })
    targetLocation!: string;
  
    @Column({ name: 'target_expiry_date', type: 'date', default: () => `'2099-12-31'` })
    targetExpiryDate!: string;
  
    @Column({ name: 'expiry_days', type: 'int', nullable: true })
    expiryDays?: number | null;
  
    // 💸 NEW — store the product price per unit for this rule
    @Column({ name: 'unit_cost', type: 'numeric', nullable: true, transformer: NumericTransformer })
    unitCost?: number | null;
  
    // 💸 Optional currency for the unitCost (ISO code suggested; keep it short)
    @Column({ name: 'currency', type: 'varchar', length: 8, nullable: true })
    currency?: string | null;
  
    @Column({ name: 'last_restock_at', type: 'timestamptz', nullable: true })
    lastRestockAt?: Date | null;
  
    @Column({ name: 'next_restock_at', type: 'timestamptz', nullable: true })
    nextRestockAt?: Date | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @Index('idx_arr_deleted_at')
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  }
  