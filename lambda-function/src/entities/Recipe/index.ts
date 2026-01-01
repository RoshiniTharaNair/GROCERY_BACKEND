import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    OneToMany,
    JoinColumn,
    Check,
    RelationId,
  } from 'typeorm';
  import { User } from '../User/User';
  import { Family } from '../Family/Family';
  import { RecipeIngredient } from '../RecipeIngredient';
  
  @Entity({ name: 'recipes' })
  @Check(`"view_count" >= 0`)
  @Check(`"serving_count" > 0`)                       // if provided, must be > 0
  @Check(`"preparation_time_minutes" >= 0`)          // if provided, must be >= 0
  @Check(`"cooking_skill_level" BETWEEN 0 AND 2`)    // 0=beginner,1=intermediate,2=advanced (nullable allowed)
  export class Recipe {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => User, (user) => user.id, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'user_id' })
    user: User | null = null;
  
    @RelationId((r: Recipe) => r.user)
    userId!: number | null;
  
    @ManyToOne(() => Family, (family) => family.id, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
  
    @RelationId((r: Recipe) => r.family)
    familyId!: number;
  
    @Column({ type: 'varchar', length: 255 })
    title!: string;
  
    @Column({ type: 'text' })
    instructions!: string;
  
    // @Column({ name: 'image_url', type: 'text', nullable: true })
    // imageUrl?: string;
  
    @Column({ name: 'image_urls', type: 'text', array: true, nullable: true })
    imageUrls?: string[];

    @Column({ name: 'view_count', type: 'int', default: 0 })
    viewCount!: number;
  
    @Column({ name: 'is_saved', type: 'boolean', default: false })
    isSaved!: boolean;
  
    // NEW FIELDS
    @Column({ name: 'serving_count', type: 'int', nullable: true })
    servingCount?: number;
  
    @Column({ name: 'cooking_skill_level', type: 'int', nullable: true })
    cookingSkillLevel?: number; // 0=beginner,1=intermediate,2=advanced
  
    @Column({ name: 'preparation_time_minutes', type: 'int', nullable: true })
    preparationTimeMinutes?: number; // total minutes
  
    @Column({ name: 'cuisine_type', type: 'varchar', length: 50, nullable: true })
    cuisineType?: string;
  
    @Column({ name: 'meal_plan_type', type: 'varchar', length: 50, nullable: true })
    mealPlanType?: string;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @OneToMany(() => RecipeIngredient, (ri) => ri.recipe, { cascade: false })
    ingredients!: RecipeIngredient[];
  }
  