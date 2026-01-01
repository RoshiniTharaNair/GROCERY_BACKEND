import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, UpdateDateColumn, Index, Check
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { ProductName } from '../Inventory/ProductName';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'cart_items' })
  @Index('idx_cart_family', ['familyId'])
  @Index('idx_cart_family_product', ['familyId', 'productNameId'])
  @Index('idx_cart_deleted_at', ['deletedAt'])
  @Check(`"quantity" >= 0`)
  export class CartItem {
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
  
    // Planned-to-buy quantity + unit
    @Column({ type: 'numeric', transformer: NumericTransformer })
    quantity!: number;
  
    @Column({ type: 'varchar', length: 50 })
    unit!: string;
  
    // Marked as bought?
    @Column({ type: 'boolean', name: 'bought', default: false })
    bought!: boolean;
  
    @Column({ name: 'bought_at', type: 'timestamp', nullable: true })
    boughtAt?: Date | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  }
  