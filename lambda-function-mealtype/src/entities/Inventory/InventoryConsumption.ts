import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, Index, CreateDateColumn
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { User } from '../User/User';
  import { ProductName } from './ProductName';
  import { InventoryProduct, BaseUnit } from './InventoryProduct';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'inventory_consumptions' })
  @Index('idx_consumption_family_batch', ['familyId', 'inventoryProductId'])
  export class InventoryConsumption {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
    @Column({ name: 'family_id' }) familyId!: number;
  
    @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'user_id' })
    user?: User | null;
    @Column({ name: 'user_id', nullable: true }) userId?: number | null;
  
    @ManyToOne(() => InventoryProduct, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'inventory_product_id' })
    inventoryProduct!: InventoryProduct;
    @Column({ name: 'inventory_product_id' }) inventoryProductId!: number;
  
    @ManyToOne(() => ProductName, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'product_name_id' })
    productName?: ProductName | null;
    @Column({ name: 'product_name_id', nullable: true }) productNameId?: number | null;
  
    @Column({ name: 'requested_quantity', type: 'numeric', transformer: NumericTransformer })
    requestedQuantity!: number;
  
    @Column({ name: 'requested_unit', type: 'varchar', length: 50 })
    requestedUnit!: string;
  
    @Column({ name: 'deducted_base_quantity', type: 'numeric', transformer: NumericTransformer })
    deductedBaseQuantity!: number;
  
    @Column({ name: 'base_unit', type: 'varchar', length: 10 })
    baseUnit!: BaseUnit;
  
    @Column({ name: 'deducted_normalized_quantity', type: 'numeric', nullable: true, transformer: NumericTransformer })
    deductedNormalizedQuantity?: number | null;
  
    @Column({ name: 'normalized_unit', type: 'varchar', length: 50, nullable: true })
    normalizedUnit?: string | null;
  
    @Column({ name: 'note', type: 'text', nullable: true })
    note?: string | null;

    @Column({
      name: 'cost_of_consumption',
      type: 'numeric',
      nullable: true,
      transformer: NumericTransformer,
    })
    costOfConsumption?: number | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  }
  