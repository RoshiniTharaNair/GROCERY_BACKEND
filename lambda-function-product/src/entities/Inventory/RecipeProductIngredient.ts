import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, Index
  } from 'typeorm';
  import { Recipe } from '../Recipe';
  import { ProductName } from './ProductName';
  import { InventoryProduct } from './InventoryProduct';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  import { Family } from '../Family/Family';

  @Entity({ name: 'recipe_product_ingredients' })
  @Index('idx_rpi_recipe', ['recipeId'])
  @Index('idx_rpi_family', ['familyId'])
  @Index('idx_rpi_meal_plan', ['mealPlanId'])
  export class RecipeProductIngredient {
    @PrimaryGeneratedColumn()
    id!: number;

    @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
  
    @Column({ name: 'family_id' })
    familyId!: number;
  
    @ManyToOne(() => Recipe, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'recipe_id' })
    recipe!: Recipe;
  
    @Column({ name: 'recipe_id' })
    recipeId!: number;
  
    /** Preferred catalog item (stronger than free text) */
    @ManyToOne(() => ProductName, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'product_name_id' })
    productName?: ProductName | null;
  
    @Column({ name: 'product_name_id', nullable: true })
    productNameId?: number | null;
  
    /** (Optional) Suggest a particular batch if known */
    @ManyToOne(() => InventoryProduct, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'inventory_product_id' })
    inventoryProduct?: InventoryProduct | null;
  
    @Column({ name: 'inventory_product_id', nullable: true })
    inventoryProductId?: number | null;
  
    /** Required quantity in human unit (e.g., 250 ml, 2 eggs, 100 g) */
    @Column({ name: 'required_quantity', type: 'numeric', transformer: NumericTransformer })
    requiredQuantity!: number;
  
    @Column({ type: 'varchar', length: 50 })
    unit!: string;

    @Column({ name: 'meal_plan_id', type: 'int', nullable: true })
    mealPlanId?: number | null;
  

      /**
   * Denormalized cost of this ingredient usage in the recipe.
   * Calculated from (required qty converted to the inventory batch base)
   * divided by that batch's available base qty, then multiplied by its purchaseCostTotal.
   * Nullable to allow backfilling and cases where cost cannot be computed.
   */
  @Column({
    name: 'cost_of_ingredient',
    type: 'numeric',
    nullable: true,
    transformer: NumericTransformer,
  })
  costOfIngredient?: number | null;

  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  }
  