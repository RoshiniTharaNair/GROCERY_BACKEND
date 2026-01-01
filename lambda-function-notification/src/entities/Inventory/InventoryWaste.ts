import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, Index, CreateDateColumn
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { User } from '../User/User';
  import { ProductName } from './ProductName';
  import { InventoryProduct, BaseUnit } from './InventoryProduct';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'inventory_wastes' })
  @Index('idx_waste_family_batch', ['familyId', 'inventoryProductId'])
  export class InventoryWaste {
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

    @Column({ name: 'product_name_id', nullable: true })
    productNameId?: number | null;
  
    @Column({ name: 'wasted_base_quantity', type: 'numeric', transformer: NumericTransformer })
    wastedBaseQuantity!: number;
  
    @Column({ name: 'base_unit', type: 'varchar', length: 10 })
    baseUnit!: BaseUnit;
  
    @Column({ name: 'wasted_normalized_quantity', type: 'numeric', nullable: true, transformer: NumericTransformer })
    wastedNormalizedQuantity?: number | null;
  
    @Column({ name: 'normalized_unit', type: 'varchar', length: 50, nullable: true })
    normalizedUnit?: string | null;
  
    @Column({
      name: 'cost_of_waste',
      type: 'numeric',
      nullable: true,
      transformer: NumericTransformer,
    })
    costOfWaste?: number | null;
    
    @Column({ name: 'reason', type: 'text', nullable: true })
    reason?: string | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  }
  