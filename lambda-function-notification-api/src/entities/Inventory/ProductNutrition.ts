import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, UpdateDateColumn, Index, Check
  } from 'typeorm';
  import { ProductName } from './ProductName';
  import { Family } from '../Family/Family';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  
  @Entity({ name: 'product_nutrition' })
  @Index('idx_pntr_family', ['familyId'])
  @Index('idx_pntr_product', ['productNameId'])
  // One active nutrition row per product (soft-delete aware)
  @Index('uq_pntr_product_active', ['productNameId'], {
    unique: true,
    where: `"deleted_at" IS NULL`
  })
  @Check(`"calories" >= 0`)
  @Check(`"carbs"    >= 0`)
  @Check(`"fats"     >= 0`)
  @Check(`"protein"  >= 0`)
  @Check(`"sugar"    >= 0`)
  export class ProductNutrition {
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
  
    /**
     * Nutrition values are stored per “serving”, described below.
     * By default, you can treat serving as “per 100g” or any unit you choose to set.
     */
    @Column({ type: 'numeric', transformer: NumericTransformer })
    calories!: number;
  
    @Column({ type: 'numeric', transformer: NumericTransformer })
    carbs!: number;
  
    @Column({ type: 'numeric', transformer: NumericTransformer })
    fats!: number;
  
    @Column({ type: 'numeric', transformer: NumericTransformer })
    protein!: number;
  
    @Column({ type: 'numeric', transformer: NumericTransformer })
    sugar!: number;
  
    // Optional description of the serving these numbers refer to (e.g. "per 100 g", "per piece")
    @Column({ name: 'serving_desc', type: 'varchar', length: 64, nullable: true })
    servingDesc?: string | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @Index('idx_pntr_deleted_at')
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  }
  