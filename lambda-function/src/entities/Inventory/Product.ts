import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, Index
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { User } from '../User/User';
  import { ProductName } from './ProductName';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'products' })
  @Index('idx_products_family', ['familyId'])
  export class Product {
    @PrimaryGeneratedColumn()
    id!: number;
  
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
  
    /** Catalog link */
    @ManyToOne(() => ProductName, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'product_name_id' })
    productName?: ProductName | null;
  
    @Column({ name: 'product_name_id', nullable: true })
    productNameId?: number | null;
  
    /** Raw label captured at intake (e.g., barcode text) */
    @Column({ name: 'product_name', type: 'varchar', length: 255 })
    productNameLabel!: string;
  
    /** Human-entered quantity and unit at intake (not canonical) */
    @Column({ type: 'numeric', transformer: NumericTransformer })
    quantity!: number;
  
    @Column({ type: 'varchar', length: 50 })
    unit!: string; // e.g., g, ml, unit, packet
  
    /** Where it was placed/stored (e.g., "Fridge", "Pantry") */
    @Column({ type: 'varchar', length: 100, default: 'Pantry' })
    location!: string;
  
    /** Expiry (mandatory for FEFO) */
    @Column({ name: 'expiry_date', type: 'date' })
    expiryDate!: string;

    @Column({ name: 'source', type: 'varchar', length: 50, nullable: true })
    source?: string | null;
  
    @Column({ name: 'image_url', type: 'text', nullable: true })
    imageUrl?: string | null;
  
    @Column({ name: 'is_recalled', type: 'boolean', default: false })
    isRecalled!: boolean;
  
    @Column({ name: 'recall_reason', type: 'text', nullable: true })
    recallReason?: string | null;
  
    @Column({ type: 'text', nullable: true })
    notes?: string | null;
  
    @CreateDateColumn({ name: 'scanned_on' })
    scannedOn!: Date;
  
    /** If this purchase was merged into a batch, keep the pointer (optional) */
    @Column({ name: 'merged_into_inventory_id', type: 'bigint', nullable: true })
    mergedIntoInventoryId?: number | null;
  
    /** Strategy: add_quantity | replace | new_batch */
    @Column({ name: 'merge_strategy', type: 'varchar', length: 50, nullable: true })
    mergeStrategy?: 'add_quantity' | 'replace' | 'new_batch' | null;
    
  }
  