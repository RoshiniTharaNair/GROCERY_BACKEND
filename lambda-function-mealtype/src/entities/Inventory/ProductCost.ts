import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, UpdateDateColumn, Index, Check
  } from 'typeorm';
  import { Product } from './Product';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'product_costs' })
  @Index('idx_product_costs_product', ['productId'])
  @Check(`"cost_per_unit" >= 0`)
  export class ProductCost {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Product, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'product_id' })
    product!: Product;
  
    @Column({ name: 'product_id' })
    productId!: number;
  
    @Column({ name: 'product_name', type: 'varchar', length: 255 })
    productName!: string;
  
    @Column({ name: 'cost_per_unit', type: 'numeric', transformer: NumericTransformer })
    costPerUnit!: number;
  
    @Column({ type: 'varchar', length: 50 })
    unit!: string; // the unit cost applies to (e.g., g, ml, unit)
  
    @Column({ type: 'varchar', length: 10, default: 'USD' })
    currency!: string;
  
    @Column({ type: 'varchar', length: 50, nullable: true })
    source?: string | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  }
  