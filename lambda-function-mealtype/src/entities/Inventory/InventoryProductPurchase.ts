import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, Index, Check
  } from 'typeorm';
  import { InventoryProduct } from './InventoryProduct';
  import { Product } from './Product';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'inventory_product_purchases' })
  @Index('idx_ipp_inventory', ['inventoryProductId'])
  @Index('idx_ipp_product', ['productId'])
  @Check(`"delta_base_quantity" >= 0`)
  @Check(`"delta_display_quantity" >= 0`)
  export class InventoryProductPurchase {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => InventoryProduct, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'inventory_product_id' })
    inventoryProduct!: InventoryProduct;
  
    @Column({ name: 'inventory_product_id' })
    inventoryProductId!: number;
  
    @ManyToOne(() => Product, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'product_id' })
    product!: Product;
  
    @Column({ name: 'product_id' })
    productId!: number;
  
    // how much of this purchase went into the batch (in base units)
    @Column({ name: 'delta_base_quantity', type: 'numeric', transformer: NumericTransformer })
    deltaBaseQuantity!: number;
  
    // same delta in the display units of the purchase payload
    @Column({ name: 'delta_display_quantity', type: 'numeric', transformer: NumericTransformer })
    deltaDisplayQuantity!: number;
  
    @Column({ name: 'display_unit', type: 'varchar', length: 50 })
    displayUnit!: string;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  }
  