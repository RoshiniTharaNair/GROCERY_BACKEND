import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
    Check,
    RelationId,
  } from 'typeorm';
  import { Recipe } from '../Recipe';
  
  @Entity({ name: 'recipe_ingredients' })
  @Check(`"quantity" > 0`)
  @Check(`"servings_base" > 0`)
  export class RecipeIngredient {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Recipe, (recipe) => recipe.ingredients, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'recipe_id' })
    recipe!: Recipe;
  
    @RelationId((ri: RecipeIngredient) => ri.recipe)
    recipeId!: number;
  
    @Column({ name: 'ingredient_name', type: 'varchar', length: 255 })
    ingredientName!: string;
  
    @Column({ type: 'numeric' })
    quantity!: number;
  
    @Column({ type: 'varchar', length: 50 })
    unit!: string;
  
    @Column({ name: 'servings_base', type: 'int' })
    servingsBase!: number;
  
    @Column({ name: 'is_matched', type: 'boolean', default: false })
    isMatched!: boolean;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  }
  