// src/entities/GroceryList/GroceryListItem.ts
import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, UpdateDateColumn, Index, Unique, Check
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { ProductName } from '../Inventory/ProductName';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'grocery_list_items' })
  @Index('idx_gli_family', ['familyId'])
  @Index('idx_gli_deleted_at', ['deletedAt'])
  @Index('idx_gli_added_to_cart', ['addedToCart'])
  @Index('idx_gli_purchased', ['purchased'])
  @Unique('uq_gli_family_product', ['familyId', 'productNameId'])
  @Check(`"quantity" >= 0`)
  export class GroceryListItem {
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
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  
    @Column({ name: 'added_to_cart', type: 'boolean', default: false })
    addedToCart!: boolean;

    @Column({ name: 'purchased', type: 'boolean', default: false })
  purchased!: boolean;
  }
  